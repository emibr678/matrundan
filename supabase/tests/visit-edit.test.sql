BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(8);

-- Besöksredigering (Issue #309) korrigerar samma besök. Den respekterar
-- deltagares egna korrigeringar, behåller omdömen och ändrar gäster bara via
-- stabila id:n. Regler för vem som får redigera prövas i
-- registrar-edit-shared-visit.test.sql.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'cecilia']);
SELECT pg_temp.create_place('Lunchstället', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_visit('Besöket', 'Vännerna', 'Lunchstället', 'anna', ARRAY['anna', 'bertil', 'cecilia']);
INSERT INTO public.visit_guests (id, visit_id, display_name, sort_order) VALUES
  (pg_temp.uid('Gäst 1'), pg_temp.uid('Besöket'), 'Gäst ett', 1),
  (pg_temp.uid('Gäst 2'), pg_temp.uid('Besöket'), 'Gäst två', 2);

SELECT pg_temp.act_as('cecilia');
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 4::smallint, 4::smallint, 4::smallint, NULL, 'Gott'
);
SELECT pg_temp.act_as('bertil');
SELECT public.set_own_visit_participation_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), false);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.update_visit_v1(
    pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), DATE '2026-09-20', 'lunch',
    ARRAY[pg_temp.uid('anna'), pg_temp.uid('bertil')]
  )$$,
  'P0001',
  'En vald deltagare har själv markerat att hen inte var med',
  'registreraren kan inte lägga tillbaka någon som själv korrigerat bort sig'
);

-- Cecilia tas bort som deltagare; första gästen byter namn och den andra lämnas utanför listan.
SELECT public.update_visit_v1(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), DATE '2026-09-21', 'middag',
  ARRAY[pg_temp.uid('anna')],
  _guests => jsonb_build_array(jsonb_build_object('id', pg_temp.uid('Gäst 1'), 'name', 'Gäst ett ändrad'))
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT (visited_on, meal_type) FROM public.visits WHERE id = pg_temp.uid('Besöket')),
  (DATE '2026-09-21', 'middag'::text),
  'samma besök korrigeras'
);
SELECT is(
  (SELECT array_agg(user_id) FROM public.visit_participants WHERE visit_id = pg_temp.uid('Besöket')),
  ARRAY[pg_temp.uid('anna')],
  'deltagarlistan ersätts'
);
SELECT ok(
  EXISTS (SELECT 1 FROM public.reviews WHERE visit_id = pg_temp.uid('Besöket') AND user_id = pg_temp.uid('cecilia')),
  'omdömet från en borttagen deltagare raderas inte'
);
SELECT is(
  (SELECT display_name FROM public.visit_guests WHERE id = pg_temp.uid('Gäst 1')),
  'Gäst ett ändrad',
  'en gäst byter namn med behållet id'
);
SELECT ok(
  EXISTS (SELECT 1 FROM public.visit_guests WHERE id = pg_temp.uid('Gäst 2')),
  'en gäst som inte skickas med tas inte bort'
);

SELECT pg_temp.act_as('anna');
SELECT public.update_visit_v1(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), DATE '2026-09-21', 'middag',
  ARRAY[pg_temp.uid('anna')],
  _guests => jsonb_build_array(jsonb_build_object('id', pg_temp.uid('Gäst 1'), 'name', 'Gäst ett ändrad')),
  _removed_guest_ids => ARRAY[pg_temp.uid('Gäst 2')]
);
SELECT pg_temp.act_as_admin();
SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.visit_guests WHERE id = pg_temp.uid('Gäst 2')),
  'en gäst tas bort bara när den anges uttryckligen'
);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.update_visit_v1(
    pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), DATE '2026-09-21', 'middag',
    ARRAY[pg_temp.uid('anna')],
    _guests => jsonb_build_array(jsonb_build_object('id', pg_temp.uid('Gäst 1'), 'name', 'Gäst ett')),
    _removed_guest_ids => ARRAY[pg_temp.uid('Gäst 1')]
  )$$,
  'P0001',
  'Samma gäst kan inte både behållas och tas bort',
  'en gäst kan inte både behållas och tas bort'
);

SELECT * FROM finish();
ROLLBACK;
