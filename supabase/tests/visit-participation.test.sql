BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(14);

-- Bara faktiska deltagare får omdömen och progression. Registreraren är alltid
-- deltagare, och var och en kan bara korrigera sitt eget deltagande.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'cecilia']);
SELECT pg_temp.create_group('Grannarna', 'david');
SELECT pg_temp.create_place('Lunchstället', 'Vännerna', ARRAY['snabbt']);

CREATE FUNCTION pg_temp.participants(_visit uuid)
RETURNS uuid[]
LANGUAGE sql
AS $$
  SELECT COALESCE(array_agg(user_id ORDER BY user_id), '{}')
  FROM public.visit_participants
  WHERE visit_id = _visit
$$;

CREATE FUNCTION pg_temp.review_added_recipients()
RETURNS uuid[]
LANGUAGE sql
AS $$
  SELECT COALESCE(array_agg(user_id ORDER BY user_id), '{}')
  FROM public.notification_outbox
  WHERE notification_type = 'review_added'
$$;

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.create_visit_with_review_v6(
    _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Lunchstället'),
    _visited_on => DATE '2026-09-20', _meal_type => 'lunch', _participant_ids => ARRAY[pg_temp.uid('bertil')]
  )$$,
  'P0001',
  'Den som registrerar besöket måste vara deltagare',
  'registreraren måste vara med bland deltagarna'
);
SELECT public.create_visit_with_review_v6(
  _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Lunchstället'),
  _visited_on => DATE '2026-09-20', _meal_type => 'lunch',
  _participant_ids => ARRAY[pg_temp.uid('anna'), pg_temp.uid('bertil'), pg_temp.uid('david')],
  _taste => 4::smallint, _value => 4::smallint, _service => 4::smallint
);
SELECT pg_temp.act_as_admin();

CREATE TEMP TABLE visit_under_test AS
SELECT id FROM public.visits WHERE place_id = pg_temp.uid('Lunchstället');
GRANT SELECT ON visit_under_test TO authenticated;
CREATE FUNCTION pg_temp.visit() RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM visit_under_test $$;

SELECT is(
  pg_temp.participants(pg_temp.visit()),
  (SELECT array_agg(id ORDER BY id) FROM unnest(ARRAY[pg_temp.uid('anna'), pg_temp.uid('bertil')]) AS id),
  'bara gruppens medlemmar blir deltagare'
);

-- Omdömen kräver faktiskt deltagande.
SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  $$SELECT public.save_own_review_for_visit_v2(
    pg_temp.uid('Vännerna'), pg_temp.visit(), 4::smallint, 4::smallint, 4::smallint, NULL, NULL
  )$$,
  'P0001',
  'Endast faktiska deltagare kan lämna ett omdöme eller en kommentar',
  'en medlem som inte var med kan inte lämna omdöme'
);

-- Ett första senare omdöme meddelar övriga medlemmar en gång, inte författaren.
SELECT pg_temp.act_as('bertil');
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.visit(), 3::smallint, 4::smallint, 5::smallint, NULL, 'Gott'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.review_added_recipients(),
  (SELECT array_agg(id ORDER BY id) FROM unnest(ARRAY[pg_temp.uid('anna'), pg_temp.uid('cecilia')]) AS id),
  'övriga aktiva medlemmar får en notis om det nya omdömet'
);
SELECT pg_temp.act_as('bertil');
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.visit(), 5::smallint, 4::smallint, 5::smallint, NULL, NULL
);
SELECT pg_temp.act_as_admin();
SELECT is(
  cardinality(pg_temp.review_added_recipients()),
  2,
  'en senare ändring av betyget ger ingen ny notis'
);

-- Självkorrigering av deltagande.
SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.set_own_visit_participation_v1(pg_temp.uid('Vännerna'), pg_temp.visit(), false)$$,
  'P0001',
  'Den som registrerade besöket måste vara deltagare',
  'registreraren kan inte korrigera bort sig själv'
);
SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  $$SELECT public.set_own_visit_participation_v1(pg_temp.uid('Vännerna'), pg_temp.visit(), true)$$,
  'P0001',
  'Deltagandet kan bara återställas efter en egen korrigering',
  'en medlem kan inte lägga till sig själv som deltagare'
);
SELECT throws_ok(
  $$SELECT * FROM public.visit_participation_self_corrections$$,
  '42501',
  NULL,
  'korrigeringarna kan inte läsas direkt av klienten'
);

SELECT pg_temp.act_as('bertil');
SELECT lives_ok(
  $$SELECT public.set_own_visit_participation_v1(pg_temp.uid('Vännerna'), pg_temp.visit(), false)$$,
  'en deltagare kan korrigera bort sig själv'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.participants(pg_temp.visit()),
  ARRAY[pg_temp.uid('anna')],
  'korrigeringen tar bort deltagandet'
);
SELECT ok(
  EXISTS (SELECT 1 FROM public.reviews WHERE visit_id = pg_temp.visit() AND user_id = pg_temp.uid('bertil')),
  'omdömet sparas så att det kommer tillbaka om deltagandet återställs'
);
SELECT pg_temp.act_as('cecilia');
SELECT is(
  jsonb_path_query_array(
    public.get_group_app_state_v5o(pg_temp.uid('Vännerna')),
    '$.visits[*].reviews[*].userId'
  ),
  jsonb_build_array(pg_temp.uid('anna')),
  'gruppen ser inte omdömet från någon som inte var med'
);

SELECT pg_temp.act_as('bertil');
SELECT lives_ok(
  $$SELECT public.set_own_visit_participation_v1(pg_temp.uid('Vännerna'), pg_temp.visit(), true)$$,
  'den som själv korrigerat kan återställa sitt deltagande'
);
SELECT pg_temp.act_as('cecilia');
SELECT is(
  jsonb_array_length(jsonb_path_query_array(
    public.get_group_app_state_v5o(pg_temp.uid('Vännerna')),
    '$.visits[*].reviews[*].userId'
  )),
  2,
  'omdömet syns igen när deltagandet återställs'
);

SELECT * FROM finish();
ROLLBACK;
