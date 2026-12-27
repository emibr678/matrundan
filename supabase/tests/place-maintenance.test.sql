BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(20);

-- Platsunderhåll är en global arbetskö för förvaltare, skild från
-- grupprollerna. Kön visar förbättringsärenden och rapporterade fel med
-- ställets kanoniska uppgifter, aldrig vilken grupp eller person som
-- rapporterade och aldrig rapporttext som inte uttryckligen delats.
-- Ett ärende kan markeras för OpenStreetMap, avfärdas med en strukturerad
-- orsak eller lösas, och varje handling loggas.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('mia');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_place('Pizzerian', 'Vännerna');
SELECT pg_temp.create_place('Kaféet', 'Vännerna');
UPDATE public.places SET website = 'https://pizzerian.example.com' WHERE id = pg_temp.uid('Pizzerian');
UPDATE public.group_places SET website_override = 'https://gruppens-egen.example.com'
WHERE group_id = pg_temp.uid('Vännerna') AND place_id = pg_temp.uid('Pizzerian');
INSERT INTO public.place_maintainers (user_id) VALUES (pg_temp.uid('mia'));

-- Ett rapporterat fel med privat text, ett med uttryckligen delad text och
-- två förbättringsärenden.
INSERT INTO public.place_data_reports (id, group_id, place_id, category, description, status,
  reported_name, reported_address, reported_city, reported_sources, created_by, description_shared_at)
VALUES
  (pg_temp.uid('Privat rapport'), pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), 'wrong_website',
   'Bertils privata anteckning om stället', 'open', 'Pizzerian', '', '', '[]', pg_temp.uid('bertil'), NULL),
  (pg_temp.uid('Delad rapport'), pg_temp.uid('Vännerna'), pg_temp.uid('Kaféet'), 'wrong_name',
   'Skylten säger Kaféet Ljus', 'open', 'Kaféet', '', '', '[]', pg_temp.uid('anna'), now());
INSERT INTO public.place_improvement_candidates (id, group_id, place_id, reason, status, details)
VALUES
  (pg_temp.uid('Källan saknas'), NULL, pg_temp.uid('Pizzerian'), 'source_unavailable', 'open', '{}'),
  (pg_temp.uid('Manuellt ställe'), pg_temp.uid('Vännerna'), pg_temp.uid('Kaféet'), 'unmatched_verified_manual', 'open', '{}');

CREATE FUNCTION pg_temp.item(_id text)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT item FROM jsonb_array_elements(public.list_place_maintenance_work_items_v2('todo') -> 'items') AS item
  WHERE item ->> 'workItemId' = pg_temp.uid(_id)::text
$$;

CREATE FUNCTION pg_temp.status_of(_id text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT status FROM public.place_improvement_candidates WHERE id = pg_temp.uid(_id)
  UNION ALL
  SELECT status FROM public.place_data_reports WHERE id = pg_temp.uid(_id)
$$;

-- Gruppens ägare är inte förvaltare.
SELECT pg_temp.act_as('anna');
SELECT is(public.get_place_maintenance_access_v1(), false, 'en gruppägare har inte tillgång till Platsunderhåll');
SELECT throws_ok(
  $$SELECT public.list_place_maintenance_work_items_v2('todo')$$,
  'P0001', 'Du har inte behörighet till Platsunderhåll',
  'en gruppägare kan inte läsa underhållskön'
);
SELECT throws_ok(
  format('SELECT public.mark_place_maintenance_work_item_needs_osm_v1(%L, %L)', 'improvement_candidate', pg_temp.uid('Källan saknas')),
  'P0001', 'Du har inte behörighet till Platsunderhåll',
  'en gruppägare kan inte hantera ärenden'
);
SELECT throws_ok(
  format('SELECT public.dismiss_place_maintenance_work_item_v1(%L, %L, %L)', 'improvement_candidate', pg_temp.uid('Källan saknas'), 'not_relevant'),
  'P0001', 'Du har inte behörighet till Platsunderhåll',
  'en gruppägare kan inte avfärda ärenden'
);
SELECT throws_ok(
  format('SELECT public.resolve_place_maintenance_work_item_v2(%L, %L)', 'improvement_candidate', pg_temp.uid('Källan saknas')),
  'P0001', 'Du har inte behörighet till Platsunderhåll',
  'en gruppägare kan inte lösa ärenden'
);

-- Förvaltarens kö
SELECT pg_temp.act_as('mia');
SELECT is(public.get_place_maintenance_access_v1(), true, 'en förvaltare har tillgång till Platsunderhåll');
SELECT is(
  (public.list_place_maintenance_work_items_v2('todo') ->> 'total')::int,
  4,
  'kön visar både rapporterade fel och förbättringsärenden'
);

SELECT is(
  pg_temp.item('Privat rapport') -> 'reportDescription',
  'null'::jsonb,
  'en rapporttext som inte delats visas inte'
);
SELECT is(
  pg_temp.item('Delad rapport') ->> 'reportDescription',
  'Skylten säger Kaféet Ljus',
  'en uttryckligen delad rapporttext visas'
);
SELECT is(
  pg_temp.item('Privat rapport') ->> 'website',
  'https://pizzerian.example.com',
  'kön visar ställets kanoniska webbplats, inte gruppens egen'
);
SELECT ok(
  position(pg_temp.uid('Vännerna')::text IN public.list_place_maintenance_work_items_v2('todo')::text) = 0
  AND position(pg_temp.uid('bertil')::text IN public.list_place_maintenance_work_items_v2('todo')::text) = 0
  AND position('Vännerna' IN public.list_place_maintenance_work_items_v2('todo')::text) = 0
  AND position('bertil' IN public.list_place_maintenance_work_items_v2('todo')::text) = 0,
  'kön visar inte vilken grupp eller person som rapporterade'
);
SELECT is(
  public.get_place_improvement_candidate_for_maintenance_v1(pg_temp.uid('Källan saknas')) ->> 'name',
  'Pizzerian',
  'förvaltaren kan öppna ett förbättringsärende'
);

-- Handlingar
SELECT public.mark_place_maintenance_work_item_needs_osm_v1('reported_error', pg_temp.uid('Privat rapport'));
SELECT is(pg_temp.status_of('Privat rapport'), 'ready_for_osm', 'ett rapporterat fel kan markeras för OpenStreetMap');

SELECT throws_ok(
  format('SELECT public.dismiss_place_maintenance_work_item_v1(%L, %L, NULL)', 'improvement_candidate', pg_temp.uid('Källan saknas')),
  'P0001', 'Ogiltig avfärdandeorsak',
  'ett ärende kan inte avfärdas utan orsak'
);
SELECT throws_ok(
  format('SELECT public.dismiss_place_maintenance_work_item_v1(%L, %L, %L)', 'improvement_candidate', pg_temp.uid('Källan saknas'), 'tråkigt'),
  'P0001', 'Ogiltig avfärdandeorsak',
  'bara strukturerade orsaker godtas'
);
SELECT throws_ok(
  format('SELECT public.resolve_place_maintenance_work_item_v2(%L, %L)', 'improvement_candidate', pg_temp.uid('Manuellt ställe')),
  'P0001', 'Ärendet löses genom att koppla en extern källa eller avstå',
  'ett manuellt ställe utan källa kan inte bara markeras som klart'
);

SELECT public.dismiss_place_maintenance_work_item_v1('improvement_candidate', pg_temp.uid('Källan saknas'), 'insufficient_evidence');
SELECT is(
  (SELECT item ->> 'dismissalReason'
   FROM jsonb_array_elements(public.list_place_maintenance_work_items_v2('history') -> 'items') AS item
   WHERE item ->> 'workItemId' = pg_temp.uid('Källan saknas')::text),
  'insufficient_evidence',
  'ett avfärdat ärende hamnar i historiken med sin orsak'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT jsonb_agg(jsonb_build_array(action, actor_id = pg_temp.uid('mia'), metadata) ORDER BY action)
   FROM public.place_maintenance_events),
  jsonb_build_array(
    jsonb_build_array('dismissed', true, '{"reason": "insufficient_evidence"}'::jsonb),
    jsonb_build_array('marked_needs_osm', true, '{}'::jsonb)
  ),
  'varje handling loggas med förvaltaren och utan rapporttext'
);

SELECT is(
  ARRAY(
    SELECT p.proname::text FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = 'link_verified_maintenance_source_v1'
      AND (has_function_privilege('authenticated', p.oid, 'EXECUTE')
           OR has_function_privilege('anon', p.oid, 'EXECUTE'))
  ),
  ARRAY[]::text[],
  'en verifierad källa kopplas bara via servern'
);

SELECT is(
  pg_temp.client_table_privileges('public.place_maintainers')
    || pg_temp.client_table_privileges('public.place_improvement_candidates')
    || pg_temp.client_table_privileges('public.place_improvement_candidate_events')
    || pg_temp.client_table_privileges('public.place_maintenance_events'),
  ARRAY[]::text[],
  'klienten når inte underhållets tabeller direkt'
);

SELECT * FROM finish();
ROLLBACK;
