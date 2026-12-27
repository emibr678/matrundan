BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(12);

-- Ett manuellt tillagt ställe är ett kanoniskt matställe som andra grupper kan
-- återanvända i stället för att skapa en dubblett. Sökningen visar bara
-- ställets egna uppgifter och den egna gruppens relation till det, aldrig vilken
-- grupp som lade till det. När ställets externa källa senare kopplas löses
-- förvaltarnas ärende om att det saknar källa.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_group('Vännerna', 'anna');
SELECT pg_temp.create_group('Grannarna', 'cecilia');
SELECT pg_temp.create_group('Arkivet', 'cecilia');
SELECT pg_temp.create_place('Hörnkrogen', 'Vännerna');
UPDATE public.places
SET address = 'Storgatan 1', city = 'Teststad', lat = 59.33, lng = 18.06
WHERE id = pg_temp.uid('Hörnkrogen');
UPDATE public.group_places SET origin = 'manual', notes = 'Annas egen anteckning'
WHERE group_id = pg_temp.uid('Vännerna') AND place_id = pg_temp.uid('Hörnkrogen');
INSERT INTO public.place_improvement_candidates (id, group_id, place_id, reason, status, details)
VALUES
  (pg_temp.uid('Saknar källa'), pg_temp.uid('Vännerna'), pg_temp.uid('Hörnkrogen'), 'unmatched_verified_manual', 'open', '{}'),
  (pg_temp.uid('Webbplatsen'), NULL, pg_temp.uid('Hörnkrogen'), 'source_conflict', 'open', '{}');
UPDATE public.place_improvement_candidates SET field = 'website' WHERE id = pg_temp.uid('Webbplatsen');
UPDATE public.groups SET lifecycle_status = 'archived', archived_at = now(), archived_by = created_by
WHERE id = pg_temp.uid('Arkivet');

CREATE FUNCTION pg_temp.find_sql(_group text)
RETURNS text
LANGUAGE sql
AS $$
  SELECT format(
    'SELECT public.find_reusable_manual_place_candidates_v2(%L, %L, %L, %L, 59.3301, 18.0601)',
    pg_temp.uid(_group), 'Hörnkrogen', 'Storgatan 1', 'Teststad')
$$;

CREATE FUNCTION pg_temp.link_sql(_group text)
RETURNS text
LANGUAGE sql
AS $$
  SELECT format(
    'SELECT public.link_reusable_manual_place_v1(%L, %L, %L, %L, %L, 59.3301, 18.0601, ARRAY[%L])',
    pg_temp.uid(_group), pg_temp.uid('Hörnkrogen'), 'Hörnkrogen', 'Storgatan 1', 'Teststad', 'snabbt')
$$;

CREATE FUNCTION pg_temp.candidate_status(_id text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
AS $$ SELECT status FROM public.place_improvement_candidates WHERE id = pg_temp.uid(_id) $$;

-- Sökning efter ett ställe att återanvända
SELECT pg_temp.act_as('david');
SELECT throws_ok(
  pg_temp.find_sql('Grannarna'), 'P0001', 'Gruppen kunde inte verifieras',
  'den som inte är medlem kan inte söka i gruppens namn'
);

SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  pg_temp.find_sql('Arkivet'), 'P0001', 'Gruppen kunde inte verifieras',
  'en arkiverad grupp kan inte söka'
);

SELECT is(
  (SELECT jsonb_agg(c - 'version' - 'distanceKm' - 'cuisines' - 'area' - 'category')
   FROM jsonb_array_elements(public.find_reusable_manual_place_candidates_v2(
     pg_temp.uid('Grannarna'), 'Hörnkrogen', 'Storgatan 1', 'Teststad', 59.3301, 18.0601)) AS c),
  jsonb_build_array(jsonb_build_object(
    'placeId', pg_temp.uid('Hörnkrogen'), 'name', 'Hörnkrogen', 'address', 'Storgatan 1',
    'city', 'Teststad', 'lat', 59.33, 'lng', 18.06, 'groupStatus', 'not_linked',
    'matchKind', 'exact', 'canConfirmSource', true)),
  'en annan grupp hittar stället med bara dess egna uppgifter'
);

SELECT ok(
  position(pg_temp.uid('Vännerna')::text IN
    public.find_reusable_manual_place_candidates_v2(
      pg_temp.uid('Grannarna'), 'Hörnkrogen', 'Storgatan 1', 'Teststad', 59.3301, 18.0601)::text) = 0
  AND position('Annas egen anteckning' IN
    public.find_reusable_manual_place_candidates_v2(
      pg_temp.uid('Grannarna'), 'Hörnkrogen', 'Storgatan 1', 'Teststad', 59.3301, 18.0601)::text) = 0,
  'sökningen visar inte vilken grupp som lade till stället eller dess anteckningar'
);

-- Återanvändning
SELECT pg_temp.act_as('david');
SELECT throws_ok(
  pg_temp.link_sql('Grannarna'), 'P0001', 'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem kan inte lägga till stället i gruppen'
);

SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  format('SELECT public.link_reusable_manual_place_v1(%L, %L, %L, %L, %L, 59.40, 18.20)',
         pg_temp.uid('Grannarna'), pg_temp.uid('Hörnkrogen'), 'Hörnkrogen', 'Storgatan 1', 'Teststad'),
  'P0001', 'Matstället matchar inte längre tillräckligt säkert. Sök efter kandidater igen',
  'ett ställe som inte längre matchar kan inte återanvändas'
);

SELECT is(
  public.link_reusable_manual_place_v1(
    pg_temp.uid('Grannarna'), pg_temp.uid('Hörnkrogen'), 'Hörnkrogen', 'Storgatan 1', 'Teststad',
    59.3301, 18.0601, ARRAY['snabbt']),
  jsonb_build_object('placeId', pg_temp.uid('Hörnkrogen'), 'status', 'linked'),
  'en annan grupp kan återanvända samma kanoniska ställe'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT jsonb_build_array(origin, source_group_id, notes, occasions)
   FROM public.group_places
   WHERE group_id = pg_temp.uid('Grannarna') AND place_id = pg_temp.uid('Hörnkrogen')),
  '["manual", null, null, ["snabbt"]]'::jsonb,
  'återanvändningen kopierar varken källgrupp eller anteckningar'
);
SELECT is(
  (SELECT count(*)::int FROM public.places WHERE name = 'Hörnkrogen'),
  1,
  'ingen dubblett skapas'
);

SELECT pg_temp.act_as('cecilia');
SELECT is(
  public.link_reusable_manual_place_v1(
    pg_temp.uid('Grannarna'), pg_temp.uid('Hörnkrogen'), 'Hörnkrogen', 'Storgatan 1', 'Teststad',
    59.3301, 18.0601, ARRAY['snabbt']) ->> 'status',
  'existing',
  'ett ställe som redan finns i listan läggs inte till igen'
);

-- En aktiv extern källa löser bara ärendet om att stället saknar källa.
SELECT pg_temp.act_as_admin();
INSERT INTO public.place_sources (place_id, provider, provider_place_id)
VALUES (pg_temp.uid('Hörnkrogen'), 'geoapify', 'geo-hornkrogen');
SELECT is(
  pg_temp.candidate_status('Saknar källa') || ':' || pg_temp.candidate_status('Webbplatsen'),
  'resolved:open',
  'en kopplad källa löser ärendet om saknad källa men inte andra ärenden'
);

SELECT is(
  (SELECT jsonb_build_array(action, actor_id, metadata)
   FROM public.place_improvement_candidate_events WHERE candidate_id = pg_temp.uid('Saknar källa')),
  '["resolved_active_source", null, {"provider": "geoapify", "providerPlaceId": "geo-hornkrogen"}]'::jsonb,
  'lösningen loggas med källan'
);

SELECT * FROM finish();
ROLLBACK;
