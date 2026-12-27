BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(9);

-- Besöksbilder. En bild hör till besöket och syns i gruppen där den laddades
-- upp. I en grupp som besöket delats till syns den bara om den som laddade upp
-- bilden uttryckligen delat den dit. Där får klienten en egen ogenomskinlig
-- token per grupp i stället för lagringssökvägen, som avslöjar källgruppen.
-- Tokenen löses bara av servern.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Grannarna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Kollegorna', 'cecilia');
SELECT pg_temp.create_place('Pizzerian', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_visit('Lunch', 'Vännerna', 'Pizzerian', 'anna', ARRAY['anna', 'bertil']);
INSERT INTO public.visit_media (id, visit_id, group_id, storage_path, uploaded_by, mime_type, byte_size, width, height)
VALUES (pg_temp.uid('Annas bild'), pg_temp.uid('Lunch'), pg_temp.uid('Vännerna'),
        pg_temp.uid('Vännerna') || '/' || pg_temp.uid('Lunch') || '/anna.jpg',
        pg_temp.uid('anna'), 'image/jpeg', 1234, 800, 600);

CREATE FUNCTION pg_temp.photos(_group text)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT v -> 'photos' FROM jsonb_array_elements(public.get_group_app_state_v5o(pg_temp.uid(_group)) -> 'visits') AS v
  WHERE v ->> 'id' = pg_temp.uid('Lunch')::text
$$;

CREATE FUNCTION pg_temp.grant_sql(_group text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT format('SELECT public.grant_own_visit_photo_visibility_v2(%L, %L, %L)',
    (SELECT revision FROM public.visit_media WHERE id = pg_temp.uid('Annas bild')),
    pg_temp.uid('Lunch'), pg_temp.uid(_group))
$$;

SELECT pg_temp.act_as('anna');
SELECT is(
  jsonb_array_length(pg_temp.photos('Vännerna')),
  1,
  'bilden syns i gruppen där den laddades upp'
);

SELECT public.share_visit_to_group_v7(pg_temp.uid('Lunch'), pg_temp.uid('Grannarna'), false, false, ARRAY[]::uuid[]);
SELECT is(
  pg_temp.photos('Grannarna'),
  '[]'::jsonb,
  'bilden följer inte med när besöket delas'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  pg_temp.grant_sql('Grannarna'),
  'P0001',
  'Bilden har ändrats eller kan inte delas. Öppna besöket igen.',
  'en annan deltagare kan inte dela Annas bild'
);

SELECT pg_temp.act_as('anna');
SELECT lives_ok(pg_temp.grant_sql('Grannarna'), 'den som laddade upp bilden kan dela den');

SELECT pg_temp.act_as('bertil');
SELECT is(
  (SELECT jsonb_build_array(p ? 'deliveryToken', p ? 'storagePath', position(pg_temp.uid('Vännerna')::text IN p::text) > 0)
   FROM jsonb_array_elements(pg_temp.photos('Grannarna')) AS p),
  '[true, false, false]'::jsonb,
  'i den andra gruppen får klienten en token, inte lagringssökvägen eller källgruppen'
);

SELECT pg_temp.act_as('cecilia');
SELECT is(
  (SELECT count(*)::int FROM public.visit_media),
  0,
  'den som inte är medlem kan inte läsa bilden direkt'
);

-- När besöket tas bort från gruppen försvinner bildens synlighet där.
SELECT pg_temp.act_as('anna');
SELECT public.remove_shared_visit_from_group(pg_temp.uid('Lunch'), pg_temp.uid('Grannarna'));
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT count(*)::int FROM public.visit_media_group_visibility WHERE group_id = pg_temp.uid('Grannarna')),
  0,
  'bilden slutar synas när besöket tas bort från gruppen'
);

SELECT is(
  ARRAY(
    SELECT p.proname::text FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = 'resolve_visit_photo_delivery_v1'
      AND (has_function_privilege('authenticated', p.oid, 'EXECUTE')
           OR has_function_privilege('anon', p.oid, 'EXECUTE'))
  ),
  ARRAY[]::text[],
  'bara servern kan lösa en token till en bild'
);

SELECT is(
  pg_temp.client_table_privileges('public.visit_media_group_visibility'),
  ARRAY[]::text[],
  'klienten når inte bildernas gruppsynlighet direkt'
);

SELECT * FROM finish();
ROLLBACK;
