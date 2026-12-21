-- Beteendetester för uppföljningen av slutgranskningen av PR #560
-- (Issue #133, #557): fullständiga öppettider skyddas även vid nyare
-- kontrolldatum, och ett källkonfliktärende fastnar inte när källan byter
-- värde. Körs som en transaktion som rullas tillbaka.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(19);

INSERT INTO auth.users(id, email) VALUES
  ('57000000-0000-4000-8000-0000000000a1', 'fa1@example.invalid'),
  ('57000000-0000-4000-8000-0000000000ff', 'fm@example.invalid');
INSERT INTO public.profiles(id, display_name)
SELECT id, email FROM auth.users WHERE id::text LIKE '57000000-%' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.places(id, name, category, added_by, address, city, lat, lng) VALUES
  ('57200000-0000-4000-8000-000000000001', 'Daterad', 'restaurang',
   '57000000-0000-4000-8000-0000000000a1', 'Gatan 1', 'Stad', 59.3, 18.0),
  ('57200000-0000-4000-8000-000000000002', 'Odaterad', 'restaurang',
   '57000000-0000-4000-8000-0000000000a1', 'Gatan 2', 'Stad', 59.3, 18.0),
  ('57200000-0000-4000-8000-000000000003', 'Konflikt', 'restaurang',
   '57000000-0000-4000-8000-0000000000a1', 'Gatan 3', 'Stad', 59.3, 18.0);
INSERT INTO public.place_sources(place_id, provider, provider_place_id, status) VALUES
  ('57200000-0000-4000-8000-000000000001', 'geoapify', 'geo-57-1', 'active'),
  ('57200000-0000-4000-8000-000000000002', 'geoapify', 'geo-57-2', 'active'),
  ('57200000-0000-4000-8000-000000000003', 'geoapify', 'geo-57-3', 'active');
INSERT INTO public.place_maintainers(user_id) VALUES ('57000000-0000-4000-8000-0000000000ff');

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
CREATE FUNCTION pg_temp.merge_hours(_place uuid, _provider text, _hours jsonb, _check date)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.merge_place_external_info_snapshot_v1(
    _place, _provider, NULL, false, _hours, false, _check, NULL, NULL, NULL, NULL,
    NULL, NULL, NULL, NULL, NULL, clock_timestamp());
$$;
CREATE FUNCTION pg_temp.merge_website(_place uuid, _provider text, _website text)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.merge_place_external_info_snapshot_v1(
    _place, _provider, _website, false, NULL, false, NULL, NULL, NULL, NULL, NULL,
    NULL, NULL, NULL, NULL, NULL, clock_timestamp());
$$;
CREATE TEMP TABLE results(key text PRIMARY KEY, value jsonb);
GRANT ALL ON results TO authenticated;

-- ---------------------------------------------------------------------------
-- 1. Sju kända dagar med kontrolldatum, följt av tre delvis tolkade dagar
--    med nyare kontrolldatum: de fullständiga tiderna och deras datum står kvar.
-- ---------------------------------------------------------------------------
SELECT lives_ok($$SELECT pg_temp.merge_hours('57200000-0000-4000-8000-000000000001', 'geo-57-1',
  pg_temp.hours('11–22'), '2026-01-10')$$, 'fullständiga tider med kontrolldatum sparas');
INSERT INTO results SELECT 'dated', to_jsonb(s) FROM public.place_external_info_snapshots s
WHERE place_id = '57200000-0000-4000-8000-000000000001';
SELECT is((pg_temp.merge_hours('57200000-0000-4000-8000-000000000001', 'geo-57-1',
  pg_temp.hours('10–14', 3, true), '2026-06-01'))->'improved', '[]'::jsonb,
  'delvis tolkade tider med nyare datum räknas inte som förbättring');
SELECT ok((SELECT opening_hours = pg_temp.hours('11–22') FROM public.place_external_info_snapshots
  WHERE place_id = '57200000-0000-4000-8000-000000000001'),
  'delvis tolkade tider med nyare datum ersätter inte fullständiga');
SELECT is((SELECT opening_hours_check_date FROM public.place_external_info_snapshots
  WHERE place_id = '57200000-0000-4000-8000-000000000001'), '2026-01-10'::date,
  'kontrolldatumet står kvar för de behållna tiderna');
SELECT is((SELECT opening_hours_verified_at FROM public.place_external_info_snapshots
  WHERE place_id = '57200000-0000-4000-8000-000000000001'),
  (SELECT (value->>'opening_hours_verified_at')::timestamptz FROM results WHERE key = 'dated'),
  'gamla tider märks inte som nybekräftade');

-- Ett nytt helt tolkat schema med nyare datum slår igenom, även med färre dagar.
SELECT is((pg_temp.merge_hours('57200000-0000-4000-8000-000000000001', 'geo-57-1',
  pg_temp.hours('11–14', 5, false), '2026-07-01'))->'improved', '["opening_hours"]'::jsonb,
  'ett nytt helt tolkat schema räknas som förbättring');
SELECT ok((SELECT opening_hours = pg_temp.hours('11–14', 5, false)
  AND opening_hours_check_date = '2026-07-01' FROM public.place_external_info_snapshots
  WHERE place_id = '57200000-0000-4000-8000-000000000001'),
  'ett nytt helt tolkat schema ersätter det gamla med sitt kontrolldatum');
-- Ett helt tolkat schema med uttryckligen äldre datum ersätter inte.
SELECT lives_ok($$SELECT pg_temp.merge_hours('57200000-0000-4000-8000-000000000001', 'geo-57-1',
  pg_temp.hours('09–23'), '2026-03-01')$$, 'ett schema med äldre kontrolldatum tas emot');
SELECT ok((SELECT opening_hours = pg_temp.hours('11–14', 5, false) FROM public.place_external_info_snapshots
  WHERE place_id = '57200000-0000-4000-8000-000000000001'),
  'ett schema med äldre kontrolldatum ersätter inte ett nyare');

-- ---------------------------------------------------------------------------
-- 2. Fullständiga tider utan datum, följt av delvis tolkade tider med första
--    kända datum: de fullständiga tiderna står kvar, utan påhittat datum.
-- ---------------------------------------------------------------------------
SELECT lives_ok($$SELECT pg_temp.merge_hours('57200000-0000-4000-8000-000000000002', 'geo-57-2',
  pg_temp.hours('11–22'), NULL)$$, 'fullständiga tider utan kontrolldatum sparas');
SELECT lives_ok($$SELECT pg_temp.merge_hours('57200000-0000-4000-8000-000000000002', 'geo-57-2',
  pg_temp.hours('10–14', 3, true), '2026-06-01')$$, 'delvis tolkade tider med första datum tas emot');
SELECT ok((SELECT opening_hours = pg_temp.hours('11–22') AND opening_hours_check_date IS NULL
  FROM public.place_external_info_snapshots WHERE place_id = '57200000-0000-4000-8000-000000000002'),
  'första kända datum ersätter inte fullständiga tider och lånas inte ut till dem');
-- Lika fullständiga delvis tolkade tider godtas fortfarande.
SELECT lives_ok($$SELECT pg_temp.merge_hours('57200000-0000-4000-8000-000000000002', 'geo-57-2',
  pg_temp.hours('12–20', 7, false), '2026-06-02')$$, 'ett lika fullständigt schema tas emot');
SELECT ok((SELECT opening_hours = pg_temp.hours('12–20') FROM public.place_external_info_snapshots
  WHERE place_id = '57200000-0000-4000-8000-000000000002'),
  'ett lika fullständigt schema ersätter det gamla');

-- ---------------------------------------------------------------------------
-- 3. Gruppen föreslår A, källan visar B och ingen aktiv gemensam uppgift finns.
--    Källan byter till C: A/B avvisas, A/C går att avgöra efter omladdning.
-- ---------------------------------------------------------------------------
SELECT pg_temp.merge_website('57200000-0000-4000-8000-000000000003', 'geo-57-3', 'https://b.example');
SELECT ok(public.upsert_place_quality_candidate_v1('57200000-0000-4000-8000-000000000003',
  'source_conflict', 'website', jsonb_build_object(
    'matrundan', jsonb_build_object('website', 'https://a.example', 'enteredAt', now()),
    'source', jsonb_build_object('website', 'https://b.example', 'verifiedAt', now()))) IS NOT NULL,
  'ett källkonfliktärende A/B finns utan aktiv gemensam uppgift');
-- Ärendet visades före källbytet.
UPDATE public.place_improvement_candidates SET updated_at = now() - interval '1 minute'
WHERE place_id = '57200000-0000-4000-8000-000000000003' AND reason = 'source_conflict';
INSERT INTO results SELECT 'shown', jsonb_build_object('id', id, 'updatedAt', updated_at)
FROM public.place_improvement_candidates
WHERE place_id = '57200000-0000-4000-8000-000000000003' AND reason = 'source_conflict';

SELECT pg_temp.merge_website('57200000-0000-4000-8000-000000000003', 'geo-57-3', 'https://c.example');
SELECT is((SELECT public.normalize_place_website(details->'source'->>'website')
  FROM public.place_improvement_candidates
  WHERE place_id = '57200000-0000-4000-8000-000000000003' AND reason = 'source_conflict'
    AND status = 'open'),
  public.normalize_place_website('https://c.example'),
  'ärendet jämförs nu med källans nya värde C');

INSERT INTO results SELECT 'reloaded', jsonb_build_object('updatedAt', updated_at)
FROM public.place_improvement_candidates
WHERE id = (SELECT (value->>'id')::uuid FROM results WHERE key = 'shown');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '57000000-0000-4000-8000-0000000000ff';
SELECT throws_like($$SELECT public.decide_place_fact_conflict_v2(
  (SELECT (value->>'id')::uuid FROM results WHERE key = 'shown'), 'use_source',
  (SELECT (value->>'updatedAt')::timestamptz FROM results WHERE key = 'shown'))$$,
  '%Läs om%', 'ett beslut på den gamla jämförelsen A/B avvisas');
SELECT is(public.decide_place_fact_conflict_v2(
  (SELECT (value->>'id')::uuid FROM results WHERE key = 'shown'), 'use_source',
  (SELECT (value->>'updatedAt')::timestamptz FROM results WHERE key = 'reloaded')),
  'resolved', 'efter omladdning går A/C att avgöra');
RESET ROLE;

-- Ett nytt ärende A/C stängs automatiskt när källan visar A.
SELECT public.upsert_place_quality_candidate_v1('57200000-0000-4000-8000-000000000003',
  'source_conflict', 'website', jsonb_build_object(
    'matrundan', jsonb_build_object('website', 'https://a2.example'),
    'source', jsonb_build_object('website', 'https://c.example')));
SELECT pg_temp.merge_website('57200000-0000-4000-8000-000000000003', 'geo-57-3', 'https://a2.example');
SELECT is((SELECT status FROM public.place_improvement_candidates
  WHERE place_id = '57200000-0000-4000-8000-000000000003' AND reason = 'source_conflict'
  ORDER BY created_at DESC, id LIMIT 1), 'resolved',
  'ärendet stängs när källan visar gruppens värde');

SELECT * FROM finish();
ROLLBACK;
