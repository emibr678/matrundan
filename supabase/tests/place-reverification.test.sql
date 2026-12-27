BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(14);

-- Återverifieringen hämtar om källuppgifter för ställen som grupper använder.
-- Den körs bara av servern. En körning reserverar ställen i små omgångar inom
-- sin budget och ett dagligt tak, och bara den körning som håller en giltig
-- reservation får skriva resultatet. Ett misslyckat försök ändrar inga
-- uppgifter. Gemensamma uppgifter och återverifieringens tillstånd följer med
-- när dubblettställen slås ihop.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_group('Vännerna', 'anna');
SELECT pg_temp.create_place('Ställe 1', 'Vännerna');
SELECT pg_temp.create_place('Ställe 2', 'Vännerna');
SELECT pg_temp.create_place('Ställe 3', 'Vännerna');
INSERT INTO public.place_sources (place_id, provider, provider_place_id, status)
SELECT pg_temp.uid(name), 'geoapify', 'geo-' || right(name, 1), 'active'
FROM unnest(ARRAY['Ställe 1', 'Ställe 2', 'Ställe 3']) AS name;

-- Körningen som testas och dess reserverade ställen.
SELECT set_config('test.run', public.start_place_reverification_run_v1('test', 2)::text, true);
CREATE FUNCTION pg_temp.run() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('test.run')::uuid $$;

SELECT is(
  jsonb_array_length(public.claim_place_reverification_batch_v1(pg_temp.run(), 10)),
  2,
  'en körning reserverar inte fler ställen än sin budget'
);

SELECT is(
  public.claim_place_reverification_batch_v1(pg_temp.run(), 10),
  '[]'::jsonb,
  'en körning som har förbrukat sin budget får inga fler ställen'
);

CREATE TEMP TABLE claimed AS
SELECT place_id FROM public.place_reverification_state WHERE claim_run_id = pg_temp.run() ORDER BY place_id;
CREATE FUNCTION pg_temp.claimed_place(_n int) RETURNS uuid LANGUAGE sql AS $$
  SELECT place_id FROM claimed ORDER BY place_id OFFSET _n - 1 LIMIT 1
$$;
CREATE FUNCTION pg_temp.source_of(_place uuid) RETURNS text LANGUAGE sql AS $$
  SELECT provider_place_id FROM public.place_sources WHERE place_id = _place
$$;

-- En annan körning kan inte slutföra ett ställe som den första har reserverat.
SELECT set_config('test.other_run', public.start_place_reverification_run_v1('test', 5)::text, true);
SELECT is(
  public.complete_place_reverification_v1(
    current_setting('test.other_run')::uuid, pg_temp.claimed_place(1), pg_temp.source_of(pg_temp.claimed_place(1)), 'ok', 'https://annan.example.com', _fetched_at => now()
  ),
  '{"status": "stale"}'::jsonb,
  'bara körningen som håller reservationen kan slutföra stället'
);

SELECT is(
  (SELECT count(*)::int FROM public.place_external_info_snapshots WHERE place_id = pg_temp.claimed_place(1)),
  0,
  'ett avvisat resultat sparar inga uppgifter'
);

SELECT is(
  jsonb_array_length(public.claim_place_reverification_batch_v1(current_setting('test.other_run')::uuid, 10)),
  1,
  'en annan körning får bara ställen som inte redan är reserverade'
);

-- Ett misslyckat försök släpper reservationen men ändrar inga uppgifter.
SELECT is(
  public.complete_place_reverification_v1(
    pg_temp.run(), pg_temp.claimed_place(1), pg_temp.source_of(pg_temp.claimed_place(1)), 'failed', 'https://fel.example.com', _fetched_at => now()
  ) ->> 'status',
  'done',
  'körningen kan rapportera ett misslyckat försök'
);

SELECT is(
  (SELECT jsonb_build_array(claim_run_id, consecutive_failures,
     (SELECT count(*) FROM public.place_external_info_snapshots s WHERE s.place_id = st.place_id))
   FROM public.place_reverification_state st WHERE st.place_id = pg_temp.claimed_place(1)),
  '[null, 1, 0]'::jsonb,
  'ett misslyckat försök släpper reservationen, räknas och ändrar inga uppgifter'
);

-- En reservation som har gått ut kan inte längre användas.
UPDATE public.place_reverification_state
SET claimed_until = now() - interval '1 minute'
WHERE place_id = pg_temp.claimed_place(2);
SELECT is(
  public.complete_place_reverification_v1(
    pg_temp.run(), pg_temp.claimed_place(2), pg_temp.source_of(pg_temp.claimed_place(2)), 'ok', 'https://sen.example.com', _fetched_at => now()
  ),
  '{"status": "stale"}'::jsonb,
  'en utgången reservation kan inte slutföras'
);

SELECT is(
  public.finish_place_reverification_run_v1(current_setting('test.other_run')::uuid) ->> 'status',
  'finished',
  'körningen kan avslutas'
);

SELECT is(
  (SELECT count(*)::int FROM public.place_reverification_state
   WHERE claim_run_id = current_setting('test.other_run')::uuid),
  0,
  'en avslutad körning släpper sina reservationer'
);

-- Det dagliga taket gäller över alla körningar.
UPDATE public.place_reverification_runs
SET claimed = public.place_reverification_daily_cap_v1()
WHERE id = current_setting('test.other_run')::uuid;
SELECT set_config('test.capped_run', public.start_place_reverification_run_v1('test', 50)::text, true);
SELECT is(
  public.claim_place_reverification_batch_v1(current_setting('test.capped_run')::uuid, 10),
  '[]'::jsonb,
  'inga ställen reserveras när dagens tak är nått'
);

SELECT is(
  ARRAY(
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = ANY(ARRAY[
        'plan_place_reverification_v1', 'start_place_reverification_run_v1',
        'claim_place_reverification_batch_v1', 'complete_place_reverification_v1',
        'finish_place_reverification_run_v1', 'save_place_external_info_snapshot_v3',
        'merge_place_external_info_snapshot_v1', 'share_place_fact_from_group_v1',
        'upsert_place_quality_candidate_v1', 'place_current_facts_v1'
      ])
      AND (has_function_privilege('authenticated', p.oid, 'EXECUTE')
           OR has_function_privilege('anon', p.oid, 'EXECUTE'))
  ),
  ARRAY[]::text[],
  'återverifiering, snapshots och delning av gemensamma uppgifter körs bara av servern'
);

SELECT is(
  pg_temp.client_table_privileges('public.place_reverification_state')
    || pg_temp.client_table_privileges('public.place_reverification_runs'),
  ARRAY[]::text[],
  'klienten når inte återverifieringens tabeller'
);

SELECT is(
  (SELECT array_agg(c.relname || ':' || t.tgname ORDER BY c.relname, t.tgname)
   FROM pg_trigger t
   JOIN pg_class c ON c.oid = t.tgrelid
   WHERE c.relname IN ('place_shared_facts', 'place_reverification_state')
     AND t.tgname IN ('z_place_merge_fence', 'place_merge_current')
     AND t.tgenabled <> 'D'),
  ARRAY[
    'place_reverification_state:place_merge_current',
    'place_reverification_state:z_place_merge_fence',
    'place_shared_facts:place_merge_current',
    'place_shared_facts:z_place_merge_fence'
  ],
  'gemensamma uppgifter och återverifieringens tillstånd skyddas när dubbletter slås ihop'
);

SELECT * FROM finish();
ROLLBACK;
