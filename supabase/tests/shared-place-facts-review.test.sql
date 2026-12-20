-- Beteendetester för gemensamma platsuppgifter efter granskningen av PR #560
-- (Issue #133, #557, #558): uttrycklig delningskälla, fältvis sparning,
-- samtidighet, skydd vid omkontroll, stabila fingeravtryck och neutral
-- rapporttext. Körs som en transaktion som rullas tillbaka.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(36);

INSERT INTO auth.users(id, email) VALUES
  ('56000000-0000-4000-8000-0000000000a1', 'a1@example.invalid'),
  ('56000000-0000-4000-8000-0000000000a2', 'a2@example.invalid'),
  ('56000000-0000-4000-8000-0000000000b1', 'b1@example.invalid'),
  ('56000000-0000-4000-8000-0000000000ff', 'm@example.invalid');
INSERT INTO public.profiles(id, display_name)
SELECT id, email FROM auth.users WHERE id::text LIKE '56000000-%' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.groups(id, name, created_by) VALUES
  ('56100000-0000-4000-8000-00000000000a', 'Grupp A', '56000000-0000-4000-8000-0000000000a1'),
  ('56100000-0000-4000-8000-00000000000b', 'Grupp B', '56000000-0000-4000-8000-0000000000b1');
INSERT INTO public.memberships(group_id, user_id, role) VALUES
  ('56100000-0000-4000-8000-00000000000a', '56000000-0000-4000-8000-0000000000a1', 'owner'),
  ('56100000-0000-4000-8000-00000000000a', '56000000-0000-4000-8000-0000000000a2', 'member'),
  ('56100000-0000-4000-8000-00000000000b', '56000000-0000-4000-8000-0000000000b1', 'owner')
ON CONFLICT DO NOTHING;
INSERT INTO public.places(id, name, category, added_by, address, city, lat, lng) VALUES
  ('56200000-0000-4000-8000-000000000001', 'Krogen', 'restaurang',
   '56000000-0000-4000-8000-0000000000a1', 'Gatan 1', 'Stad', 59.3, 18.0);
INSERT INTO public.group_places(group_id, place_id, added_by) VALUES
  ('56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001', '56000000-0000-4000-8000-0000000000a1'),
  ('56100000-0000-4000-8000-00000000000b', '56200000-0000-4000-8000-000000000001', '56000000-0000-4000-8000-0000000000b1');
INSERT INTO public.place_sources(place_id, provider, provider_place_id, status) VALUES
  ('56200000-0000-4000-8000-000000000001', 'geoapify', 'geo-56', 'active');
INSERT INTO public.place_maintainers(user_id) VALUES ('56000000-0000-4000-8000-0000000000ff');

CREATE FUNCTION pg_temp.hours(_value text, _known integer DEFAULT 7, _partial boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'days', (
      SELECT jsonb_agg(jsonb_build_object(
        'code', code, 'label', code,
        'intervals', CASE WHEN ord <= _known THEN jsonb_build_array(_value) ELSE '[]'::jsonb END,
        'closed', false, 'known', ord <= _known
      ) ORDER BY ord)
      FROM unnest(ARRAY['Mo','Tu','We','Th','Fr','Sa','Su']) WITH ORDINALITY AS d(code, ord)
    ),
    'partiallyParsed', _partial
  );
$$;
CREATE FUNCTION pg_temp.version(_group uuid) RETURNS timestamptz LANGUAGE sql SECURITY DEFINER AS $$
  SELECT practical_info_updated_at FROM public.group_places
  WHERE group_id = _group AND place_id = '56200000-0000-4000-8000-000000000001';
$$;
GRANT EXECUTE ON FUNCTION pg_temp.hours(text, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION pg_temp.version(uuid) TO authenticated;
CREATE TEMP TABLE results(key text PRIMARY KEY, value jsonb);
GRANT ALL ON results TO authenticated;

-- ---------------------------------------------------------------------------
-- P1.1: Ingen implicit källa. Gruppens privata webbplats används aldrig.
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000a1';
INSERT INTO results VALUES ('private_site', public.update_group_place_practical_info_v3(
  '56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001',
  ARRAY['website'], 'https://privat.example', NULL, NULL, NULL, '{}', NULL, NULL));
INSERT INTO results VALUES ('hours_no_source', public.update_group_place_practical_info_v3(
  '56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001',
  ARRAY['opening_hours', 'source'], NULL, pg_temp.hours('11–22'), NULL, NULL,
  ARRAY['opening_hours'], NULL, pg_temp.version('56100000-0000-4000-8000-00000000000a')));
RESET ROLE;

SELECT is((SELECT value->>'openingHours' FROM results WHERE key = 'hours_no_source'),
  'local_insufficient', 'delning av tider utan uttrycklig källa sparas lokalt');
SELECT is((SELECT count(*)::integer FROM public.place_shared_facts
  WHERE place_id = '56200000-0000-4000-8000-000000000001'), 0,
  'gruppens privata webbplats blir aldrig delningskälla');
SELECT is((SELECT website_override FROM public.group_places
  WHERE group_id = '56100000-0000-4000-8000-00000000000a'
    AND place_id = '56200000-0000-4000-8000-000000000001'), 'https://privat.example',
  'webbplatsen ligger kvar när bara tiderna sparas');
SELECT ok((SELECT opening_hours_override IS NOT NULL FROM public.group_places
  WHERE group_id = '56100000-0000-4000-8000-00000000000a'
    AND place_id = '56200000-0000-4000-8000-000000000001'), 'tiderna sparades för gruppen');

-- Med uttrycklig källa delas tiderna, och källan är exakt den angivna.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000a1';
INSERT INTO results VALUES ('hours_shared', public.update_group_place_practical_info_v3(
  '56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001',
  ARRAY['opening_hours', 'source'], NULL, pg_temp.hours('12–23'), 'https://krogen.example/tider', NULL,
  ARRAY['opening_hours'], 'https://krogen.example/tider',
  pg_temp.version('56100000-0000-4000-8000-00000000000a')));
RESET ROLE;
SELECT is((SELECT value->>'openingHours' FROM results WHERE key = 'hours_shared'), 'shared',
  'tider med uttrycklig källa delas');
SELECT is((SELECT public_source_url FROM public.place_shared_facts
  WHERE place_id = '56200000-0000-4000-8000-000000000001' AND field = 'opening_hours'
    AND superseded_at IS NULL), 'https://krogen.example/tider',
  'den delade uppgiften bär exakt den angivna källan');

-- ---------------------------------------------------------------------------
-- P1.2: Bara ändrade fält skrivs; tid per fält.
-- ---------------------------------------------------------------------------
UPDATE public.group_places
SET opening_hours_override = pg_temp.hours('09–10'),
    opening_hours_override_updated_at = '2026-01-01T00:00:00Z'
WHERE group_id = '56100000-0000-4000-8000-00000000000a'
  AND place_id = '56200000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000a2';
INSERT INTO results VALUES ('website_only', public.update_group_place_practical_info_v3(
  '56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001',
  ARRAY['website'], 'https://ny.example', pg_temp.hours('00–01'), NULL, NULL, '{}', NULL,
  pg_temp.version('56100000-0000-4000-8000-00000000000a')));
RESET ROLE;
SELECT ok((SELECT opening_hours_override = pg_temp.hours('09–10') FROM public.group_places
  WHERE group_id = '56100000-0000-4000-8000-00000000000a'
    AND place_id = '56200000-0000-4000-8000-000000000001'),
  'ett fält som inte skickas skrivs inte, även om formuläret hade ett annat värde');
SELECT is((SELECT opening_hours_override_updated_at FROM public.group_places
  WHERE group_id = '56100000-0000-4000-8000-00000000000a'
    AND place_id = '56200000-0000-4000-8000-000000000001'), '2026-01-01T00:00:00Z'::timestamptz,
  'en ändrad webbplats gör inte gamla öppettider nya');
SELECT ok((SELECT website_override_updated_at > now() - interval '1 minute' FROM public.group_places
  WHERE group_id = '56100000-0000-4000-8000-00000000000a'
    AND place_id = '56200000-0000-4000-8000-000000000001'), 'webbplatsen får egen ändringstid');

-- Ett inaktuellt formulär avvisas.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000a1';
SELECT throws_like(
  $$SELECT public.update_group_place_practical_info_v3(
    '56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001',
    ARRAY['website'], 'https://gammal.example', NULL, NULL, NULL, '{}', NULL,
    '2020-01-01T00:00:00Z')$$,
  '%just ändrats av någon annan%', 'ett äldre formulär kan inte skriva över en nyare ändring');
-- En icke-medlem kan inte skriva.
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000b1';
SELECT throws_like(
  $$SELECT public.update_group_place_practical_info_v3(
    '56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001',
    ARRAY['website'], 'https://b.example', NULL, NULL, NULL, '{}', NULL, NULL)$$,
  '%inte aktiv medlem%', 'en annan grupps medlem kan inte skriva');
-- En delning av ett fält som inte skrivs avvisas.
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000a1';
SELECT throws_like(
  $$SELECT public.update_group_place_practical_info_v3(
    '56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001',
    ARRAY['website'], 'https://x.example', NULL, NULL, NULL, ARRAY['opening_hours'], NULL,
    pg_temp.version('56100000-0000-4000-8000-00000000000a'))$$,
  '%Okänt fält att dela%', 'bara ett fält som sparas kan delas');

-- Grupp B ser den delade uppgiften men ingen grupp, medlem eller källa.
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000b1';
INSERT INTO results VALUES ('b_read', public.get_group_place_practical_info_v2(
  '56100000-0000-4000-8000-00000000000b', '56200000-0000-4000-8000-000000000001'));
RESET ROLE;
SELECT ok((SELECT value #> '{sharedFacts,openingHours,value}' IS NOT NULL FROM results WHERE key = 'b_read'),
  'grupp B ser de delade tiderna');
SELECT ok((SELECT value::text !~ '(56000000-0000-4000-8000-0000000000a|56100000-0000-4000-8000-00000000000a|krogen\.example|privat\.example)'
  FROM results WHERE key = 'b_read'), 'grupp B ser ingen grupp, medlem, källa eller privat webbplats');
SELECT ok((SELECT value ? 'openingHoursUpdatedAt' AND value ? 'websiteUpdatedAt' FROM results WHERE key = 'b_read'),
  'läsningen redovisar tid per fält');

-- ---------------------------------------------------------------------------
-- P1.3: Självrättning kräver känd författare. Beslut binds till version.
-- ---------------------------------------------------------------------------
UPDATE public.place_shared_facts SET created_by = NULL
WHERE place_id = '56200000-0000-4000-8000-000000000001' AND field = 'opening_hours' AND superseded_at IS NULL;
SELECT is(public.share_place_fact_from_group_v1(
  NULL, '56200000-0000-4000-8000-000000000001', 'opening_hours', NULL, pg_temp.hours('13–14'),
  'https://krogen.example/nya'), 'local_conflict',
  'en uppgift utan känd författare ersätts inte av en okänd aktör');
SELECT is((SELECT count(*)::integer FROM public.place_shared_facts
  WHERE place_id = '56200000-0000-4000-8000-000000000001' AND field = 'opening_hours' AND superseded_at IS NULL), 1,
  'den befintliga uppgiften ligger kvar');

SELECT is((SELECT count(*)::integer FROM public.place_improvement_candidates
  WHERE place_id = '56200000-0000-4000-8000-000000000001' AND reason = 'shared_fact_conflict' AND status = 'open'), 1,
  'konflikten blev ett ärende');

INSERT INTO results SELECT 'conflict', to_jsonb(c) FROM public.place_improvement_candidates c
WHERE reason = 'shared_fact_conflict' AND place_id = '56200000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000ff';
SELECT throws_like(
  $$SELECT public.decide_place_fact_conflict_v1(
    (SELECT (value->>'id')::uuid FROM results WHERE key = 'conflict'), 'keep_current')$$,
  '%Uppdatera sidan%', 'den versionslösa beslutsvägen är stängd');
SELECT throws_like(
  $$SELECT public.decide_place_fact_conflict_v2(
    (SELECT (value->>'id')::uuid FROM results WHERE key = 'conflict'),
    'keep_current', '2020-01-01T00:00:00Z')$$,
  '%ändrats sedan du öppnade%', 'ett beslut på en gammal version avvisas');
RESET ROLE;
-- Den gemensamma uppgiften ändras efter att ärendet visades: beslutet avvisas.
UPDATE public.place_shared_facts SET opening_hours = pg_temp.hours('08–09')
WHERE place_id = '56200000-0000-4000-8000-000000000001' AND field = 'opening_hours' AND superseded_at IS NULL;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000ff';
SELECT throws_like(
  $$SELECT public.decide_place_fact_conflict_v2(
    (SELECT (value->>'id')::uuid FROM results WHERE key = 'conflict'), 'use_matrundan',
    (SELECT COALESCE(value->>'updated_at', value->>'created_at')::timestamptz FROM results WHERE key = 'conflict'))$$,
  '%gemensamma uppgiften har ändrats%', 'ett beslut mot en ändrad jämförelse avvisas');
RESET ROLE;
UPDATE public.place_shared_facts SET opening_hours = pg_temp.hours('12–23')
WHERE place_id = '56200000-0000-4000-8000-000000000001' AND field = 'opening_hours' AND superseded_at IS NULL;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000ff';
SELECT is(public.decide_place_fact_conflict_v2(
  (SELECT (value->>'id')::uuid FROM results WHERE key = 'conflict'), 'keep_current',
  (SELECT COALESCE(value->>'updated_at', value->>'created_at')::timestamptz FROM results WHERE key = 'conflict')),
  'resolved', 'ett beslut på aktuell version genomförs');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- P1.4: Äldre eller sämre källsvar ersätter inte bättre data.
-- ---------------------------------------------------------------------------
SELECT lives_ok($$SELECT public.merge_place_external_info_snapshot_v1(
  '56200000-0000-4000-8000-000000000001', 'geo-56', 'https://kalla.example', false,
  pg_temp.hours('11–22'), false, NULL, 'Europe/Stockholm', NULL, NULL, NULL, NULL, NULL, NULL, NULL,
  NULL, now() - interval '1 minute')$$, 'första källsvaret sparas');
SELECT is((public.merge_place_external_info_snapshot_v1(
  '56200000-0000-4000-8000-000000000001', 'geo-56', 'https://gammal-kalla.example', false,
  pg_temp.hours('07–08'), false, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
  NULL, now() - interval '10 minutes'))->>'stale', 'true', 'ett äldre svar returneras som inaktuellt');
SELECT is((SELECT website FROM public.place_external_info_snapshots
  WHERE place_id = '56200000-0000-4000-8000-000000000001'), 'https://kalla.example',
  'ett äldre svar ersätter inte ett nyare');
SELECT lives_ok($$SELECT public.merge_place_external_info_snapshot_v1(
  '56200000-0000-4000-8000-000000000001', 'geo-56', NULL, false,
  pg_temp.hours('11–22', 3, true), false, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
  NULL, now())$$, 'ett sämre tolkat svar tas emot');
SELECT ok((SELECT opening_hours = pg_temp.hours('11–22') FROM public.place_external_info_snapshots
  WHERE place_id = '56200000-0000-4000-8000-000000000001'),
  'ett sämre tolkat schema ersätter inte ett bättre');
SELECT ok((SELECT website = 'https://kalla.example' AND website_missing_since IS NULL
  FROM public.place_external_info_snapshots WHERE place_id = '56200000-0000-4000-8000-000000000001'),
  'ett okänt fält markeras inte som borttaget');

-- ---------------------------------------------------------------------------
-- P1.5: Stabila fingeravtryck och automatiskt avslut.
-- ---------------------------------------------------------------------------
SELECT is(public.place_quality_details_fingerprint_v1(
    '{"matrundan":{"website":"https://a.example/","enteredAt":"2026-01-01"}}'::jsonb),
  public.place_quality_details_fingerprint_v1(
    '{"matrundan":{"website":"https://A.example/","enteredAt":"2026-06-01"}}'::jsonb),
  'tidsstämplar och skiftläge i länkar påverkar inte fingeravtrycket');

-- A delar en webbplats som skiljer sig från källan: källkonflikt.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000a1';
SELECT is((public.update_group_place_practical_info_v3(
  '56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001',
  ARRAY['website'], 'https://rattad.example', NULL, NULL, NULL, ARRAY['website'], NULL,
  pg_temp.version('56100000-0000-4000-8000-00000000000a')))->>'website', 'local_conflict',
  'en webbplats som skiljer sig från källan blir ett ärende');
RESET ROLE;
-- Avfärdat ärende kommer inte tillbaka för samma värden med nya tider.
UPDATE public.place_improvement_candidates SET status = 'dismissed'
WHERE place_id = '56200000-0000-4000-8000-000000000001' AND reason = 'source_conflict' AND field = 'website';
SELECT is(public.upsert_place_quality_candidate_v1('56200000-0000-4000-8000-000000000001',
  'source_conflict', 'website', (SELECT jsonb_set(jsonb_set(details,
    '{matrundan,enteredAt}', to_jsonb(now() + interval '1 day')),
    '{source,verifiedAt}', to_jsonb(now() + interval '1 day'))
    FROM public.place_improvement_candidates
    WHERE place_id = '56200000-0000-4000-8000-000000000001' AND reason = 'source_conflict' AND field = 'website')),
  NULL, 'samma uppgifter med nya tidsstämplar återskapar inte ett avfärdat ärende');
UPDATE public.place_improvement_candidates SET status = 'open'
WHERE place_id = '56200000-0000-4000-8000-000000000001' AND reason = 'source_conflict' AND field = 'website';
-- Källan visar nu det föreslagna värdet: ärendet stängs.
SELECT lives_ok($$SELECT public.merge_place_external_info_snapshot_v1(
  '56200000-0000-4000-8000-000000000001', 'geo-56', 'https://rattad.example', false,
  NULL, false, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, now())$$,
  'källan börjar visa den föreslagna webbplatsen');
SELECT is((SELECT status FROM public.place_improvement_candidates
  WHERE place_id = '56200000-0000-4000-8000-000000000001' AND reason = 'source_conflict' AND field = 'website'),
  'resolved', 'konflikten avslutas när källan visar samma uppgift');

-- ---------------------------------------------------------------------------
-- P1.6: Rapporttext stannar i gruppen.
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000a1';
INSERT INTO results VALUES ('report', public.create_place_data_report_v2(
  '56100000-0000-4000-8000-00000000000a', '56200000-0000-4000-8000-000000000001',
  'wrong_website', 'Privat text om vår grupp'));
SET LOCAL request.jwt.claim.sub = '56000000-0000-4000-8000-0000000000ff';
INSERT INTO results VALUES ('queue', public.list_place_maintenance_work_items_v2('todo', 200, 0));
RESET ROLE;
SELECT is((SELECT description_shared_at FROM public.place_data_reports
  WHERE id = (SELECT (value->>'id')::uuid FROM results WHERE key = 'report')), NULL,
  'en ny rapport delar inte sin text');
SELECT ok((SELECT value::text NOT LIKE '%Privat text%' FROM results WHERE key = 'queue'),
  'platsunderhållet ser inte rapportens text');
SELECT ok((SELECT value::text !~ '(56100000-0000-4000-8000-00000000000[ab]|56000000-0000-4000-8000-0000000000(a1|a2|b1))'
  FROM results WHERE key = 'queue'), 'platsunderhållet ser ingen grupp eller rapportör');

SELECT * FROM finish();
ROLLBACK;
