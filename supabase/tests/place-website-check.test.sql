-- Länkkontrollen (Issue #590): vem som får prova, hur ofta, och att en länk som
-- inte fungerar stannar i gruppen.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT plan(17);

INSERT INTO auth.users(id, email) VALUES
  ('5a000000-0000-4000-8000-0000000000a1', 'a1-link@example.test'),
  ('5a000000-0000-4000-8000-0000000000b1', 'b1-link@example.test');
INSERT INTO public.profiles(id, display_name) VALUES
  ('5a000000-0000-4000-8000-0000000000a1', 'A1'),
  ('5a000000-0000-4000-8000-0000000000b1', 'B1')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.groups(id, name, created_by) VALUES
  ('5a100000-0000-4000-8000-00000000000a', 'Grupp A', '5a000000-0000-4000-8000-0000000000a1'),
  ('5a100000-0000-4000-8000-00000000000b', 'Grupp B', '5a000000-0000-4000-8000-0000000000b1');
INSERT INTO public.memberships(group_id, user_id, role) VALUES
  ('5a100000-0000-4000-8000-00000000000a', '5a000000-0000-4000-8000-0000000000a1', 'owner'),
  ('5a100000-0000-4000-8000-00000000000b', '5a000000-0000-4000-8000-0000000000b1', 'owner')
ON CONFLICT DO NOTHING;
INSERT INTO public.places(id, name, category, added_by, address, city, lat, lng) VALUES
  ('5a200000-0000-4000-8000-000000000001', 'Ställe', 'restaurang',
   '5a000000-0000-4000-8000-0000000000a1', 'Gatan 1', 'Stad', 59.3, 18.0);
INSERT INTO public.group_places(group_id, place_id, added_by)
SELECT g.id, '5a200000-0000-4000-8000-000000000001', g.created_by
FROM public.groups g WHERE g.id::text LIKE '5a100000-%';

CREATE FUNCTION pg_temp.act(_user text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', '5a000000-0000-4000-8000-0000000000' || _user, true),
         set_config('request.jwt.claims', json_build_object(
           'sub', '5a000000-0000-4000-8000-0000000000' || _user, 'role', 'authenticated')::text, true);
  SELECT NULL::void;
$$;
CREATE FUNCTION pg_temp.g(_group text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$SELECT ('5a100000-0000-4000-8000-00000000000' || _group)::uuid$$;
CREATE FUNCTION pg_temp.p() RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$SELECT '5a200000-0000-4000-8000-000000000001'::uuid$$;
CREATE FUNCTION pg_temp.begin_check(_user text, _group text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE _r boolean;
BEGIN
  PERFORM pg_temp.act(_user); SET LOCAL ROLE authenticated;
  _r := public.begin_place_website_check_v1(('5a100000-0000-4000-8000-00000000000' || _group)::uuid,
    '5a200000-0000-4000-8000-000000000001');
  RESET ROLE; RETURN _r;
END $$;
CREATE FUNCTION pg_temp.save(_user text, _group text, _website text, _broken boolean) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE _r jsonb; _v timestamptz;
BEGIN
  SELECT practical_info_updated_at INTO _v FROM public.group_places
  WHERE group_id = pg_temp.g(_group) AND place_id = pg_temp.p();
  PERFORM pg_temp.act(_user); SET LOCAL ROLE authenticated;
  _r := public.update_group_place_practical_info_v5(('5a100000-0000-4000-8000-00000000000' || _group)::uuid,
    '5a200000-0000-4000-8000-000000000001', ARRAY['website'], _website, NULL, _v, _broken);
  RESET ROLE; RETURN _r->>'website';
END $$;
CREATE FUNCTION pg_temp.site(_user text, _group text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _r jsonb;
BEGIN
  PERFORM pg_temp.act(_user); SET LOCAL ROLE authenticated;
  _r := public.get_group_place_practical_info_v3(('5a100000-0000-4000-8000-00000000000' || _group)::uuid,
    '5a200000-0000-4000-8000-000000000001');
  RESET ROLE; RETURN COALESCE(_r->>'websiteOverride', _r->'sharedFacts'->'website'->>'value');
END $$;

-- En länk som inte fungerar stannar i gruppen.
SELECT is(pg_temp.save('a1', 'a', 'https://felstavad.example/', true), 'local', 'en trasig länk sparas bara i gruppen');
SELECT ok(pg_temp.site('a1', 'a') LIKE 'https://felstavad.example%', 'gruppen ser den');
SELECT is(pg_temp.site('b1', 'b'), NULL, 'andra grupper ser den inte');
SELECT is((SELECT count(*)::integer FROM public.place_shared_facts WHERE place_id = pg_temp.p()), 0,
  'och ingen fråga ställs om den');
SELECT is(pg_temp.save('a1', 'a', 'https://ratt.example/', false), 'shared', 'en rättad länk blir gemensam');
SELECT ok(pg_temp.site('b1', 'b') LIKE 'https://ratt.example%', 'då ser andra grupper den');
SELECT is(pg_temp.save('a1', 'a', 'https://utankontroll.example/', NULL), 'shared', 'utan svar från kontrollen sparas som vanligt');
SELECT is(pg_temp.save('b1', 'b', 'https://trasig.example/', true), 'local', 'en trasig ändring stannar också');
SELECT ok(pg_temp.site('a1', 'a') LIKE 'https://utankontroll.example%', 'och skriver inte över det andra ser');
SELECT is(pg_temp.save('b1', 'b', NULL, true), 'cleared', 'att tömma fältet påverkas inte av kontrollen');

-- Vem som får prova och hur ofta.
SELECT pg_temp.act('b1');
SELECT throws_ok($$SELECT public.begin_place_website_check_v1(pg_temp.g('a'), pg_temp.p())$$,
  'Du är inte aktiv medlem i gruppen', 'utomstående får inte prova länkar');
SELECT is((SELECT bool_and(pg_temp.begin_check('a1', 'a')) FROM generate_series(1, 20)), true, 'tjugo försök i timmen går bra');
SELECT is(pg_temp.begin_check('a1', 'a'), false, 'det tjugoförsta stoppas');
SELECT is(pg_temp.begin_check('b1', 'b'), true, 'gränsen gäller per person');
UPDATE private.website_check_attempts SET attempted_at = now() - interval '61 minutes';
SELECT is(pg_temp.begin_check('a1', 'a'), true, 'efter en timme går det igen');
SELECT is((SELECT count(*)::integer FROM private.website_check_attempts), 1, 'gamla försök rensas');
SELECT ok(NOT has_function_privilege('anon', 'public.begin_place_website_check_v1(uuid,uuid)', 'EXECUTE'),
  'utloggade kan inte prova länkar');

SELECT * FROM finish();
ROLLBACK;
