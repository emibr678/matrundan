BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(26);

-- Bara faktiska deltagare får omdömen och progression. Registreraren är alltid
-- deltagare, och var och en kan bara korrigera sitt eget deltagande.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'cecilia']);
SELECT pg_temp.create_group('Grannarna', 'david');
SELECT pg_temp.create_group('Kollegorna', 'bertil');
SELECT pg_temp.create_place('Middagsstället', 'Vännerna', ARRAY['middag']);

CREATE FUNCTION pg_temp.participants(_visit uuid)
RETURNS uuid[]
LANGUAGE sql
AS $$
  SELECT COALESCE(array_agg(user_id ORDER BY user_id), '{}')
  FROM public.visit_participants
  WHERE visit_id = _visit
$$;

CREATE FUNCTION pg_temp.review_added()
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('recipient', profile.display_name, 'url', outbox.url)
                            ORDER BY profile.display_name), '[]')
  FROM public.notification_outbox outbox
  JOIN public.profiles profile ON profile.id = outbox.user_id
  WHERE outbox.notification_type = 'review_added'
$$;

-- Bertils omdöme, deltagande och korrigeringar, för att jämföra före och efter.
CREATE FUNCTION pg_temp.bertil_state(_visit uuid)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'review', (SELECT to_jsonb(review) - 'updated_at' FROM public.reviews review
               WHERE visit_id = _visit AND user_id = pg_temp.uid('bertil')),
    'participant', EXISTS (SELECT 1 FROM public.visit_participants
                           WHERE visit_id = _visit AND user_id = pg_temp.uid('bertil')),
    'corrections', (SELECT count(*) FROM public.visit_participation_self_corrections
                    WHERE visit_id = _visit AND user_id = pg_temp.uid('bertil'))
  )
$$;

-- Besöket som den inloggade ser det i gruppens läsmodell.
CREATE FUNCTION pg_temp.visit_as_seen(_visit uuid)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'status', visit->'currentUserParticipationStatus',
    'reviews', (SELECT COALESCE(jsonb_agg(jsonb_build_array(profile.display_name, review->'reviewModel', review->'atmosphere')
                                          ORDER BY profile.display_name), '[]')
                FROM jsonb_array_elements(visit->'reviews') AS review
                JOIN public.profiles profile ON profile.id = (review->>'userId')::uuid)
  )
  FROM jsonb_array_elements(public.get_group_app_state_v5o(pg_temp.uid('Vännerna'))->'visits') AS visit
  WHERE visit->>'id' = _visit::text
$$;

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.create_visit_with_review_v6(
    _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Middagsstället'),
    _visited_on => DATE '2026-09-20', _meal_type => 'middag', _participant_ids => ARRAY[pg_temp.uid('bertil')]
  )$$,
  'P0001',
  'Den som registrerar besöket måste vara deltagare',
  'registreraren måste vara med bland deltagarna'
);
SELECT public.create_visit_with_review_v6(
  _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Middagsstället'),
  _visited_on => DATE '2026-09-20', _meal_type => 'middag',
  _participant_ids => ARRAY[pg_temp.uid('anna'), pg_temp.uid('bertil'), pg_temp.uid('david')],
  _taste => 4::smallint, _value => 4::smallint, _service => 4::smallint, _atmosphere => 3::smallint
);
SELECT pg_temp.act_as_admin();

CREATE TEMP TABLE visit_under_test AS
SELECT id FROM public.visits WHERE place_id = pg_temp.uid('Middagsstället');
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
    pg_temp.uid('Vännerna'), pg_temp.visit(), 4::smallint, 4::smallint, 4::smallint, 4::smallint, NULL
  )$$,
  'P0001',
  'Endast faktiska deltagare kan lämna ett omdöme eller en kommentar',
  'en medlem som inte var med kan inte lämna omdöme'
);

-- Ett första senare omdöme meddelar övriga medlemmar en gång, inte författaren.
SELECT pg_temp.act_as_admin();
DELETE FROM public.notification_outbox;
SELECT pg_temp.act_as('bertil');
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.visit(), 3::smallint, 4::smallint, 5::smallint, 4::smallint, 'Gott'
);
SELECT pg_temp.act_as_admin();
CREATE TEMP TABLE bertil_review AS
SELECT id, review_model FROM public.reviews WHERE visit_id = pg_temp.visit() AND user_id = pg_temp.uid('bertil');
SELECT is(
  pg_temp.review_added(),
  (SELECT jsonb_agg(jsonb_build_object(
     'recipient', recipient,
     'url', format('/besok?group=%s&visit=%s&review=%s', pg_temp.uid('Vännerna'), pg_temp.visit(), (SELECT id FROM bertil_review))
   ) ORDER BY recipient)
   FROM unnest(ARRAY['anna', 'cecilia']) AS recipient),
  'övriga aktiva medlemmar får en notis som leder till omdömet i gruppen'
);

-- Köposterna töms så att en ny köning inte döljs av samma dedupe-nyckel.
DELETE FROM public.notification_outbox;
SELECT pg_temp.act_as('bertil');
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.visit(), 5::smallint, 2::smallint, 5::smallint, 2::smallint, NULL
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT to_jsonb(review) - 'created_at' - 'updated_at' - 'visit_id' - 'user_id'
   FROM public.reviews review WHERE visit_id = pg_temp.visit() AND user_id = pg_temp.uid('bertil')),
  jsonb_build_object(
    'id', (SELECT id FROM bertil_review), 'review_model', (SELECT review_model FROM bertil_review),
    'taste', 5, 'value', 2, 'service', 5, 'atmosphere', 2, 'overall', 3.50, 'comment', 'Gott'
  ),
  'samma omdöme får nya betyg och behåller kommentaren'
);
SELECT is(pg_temp.review_added(), '[]'::jsonb, 'en senare ändring av betyget ger ingen ny notis');

-- En egen grupp utan besöket ger varken rätt att lämna omdöme eller korrigera.
CREATE TEMP TABLE bertil_before AS SELECT pg_temp.bertil_state(pg_temp.visit()) AS snapshot;
SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  $$SELECT public.save_own_review_for_visit_v2(
    pg_temp.uid('Kollegorna'), pg_temp.visit(), 1::smallint, 1::smallint, 1::smallint, 1::smallint, 'Via fel grupp'
  )$$,
  'P0001',
  'Besöket är inte synligt i gruppen',
  'en deltagare kan inte lämna omdöme via en egen grupp som saknar besöket'
);
SELECT throws_ok(
  $$SELECT public.set_own_visit_participation_v1(pg_temp.uid('Kollegorna'), pg_temp.visit(), false)$$,
  'P0001',
  'Besöket är inte synligt i gruppen',
  'en deltagare kan inte korrigera via en egen grupp som saknar besöket'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.bertil_state(pg_temp.visit()),
  (SELECT snapshot FROM bertil_before),
  'de nekade försöken ändrade varken omdöme, deltagande eller korrigeringar'
);

-- Läsmodellen före korrigering.
SELECT pg_temp.act_as('bertil');
SELECT is(
  pg_temp.visit_as_seen(pg_temp.visit()),
  '{"status": "participant", "reviews": [["anna", "food_v1_atmosphere", 3], ["bertil", "food_v1_atmosphere", 2]]}'::jsonb,
  'deltagaren ser sig som deltagare och båda omdömena med atmosfär'
);
SELECT pg_temp.act_as('cecilia');
SELECT is(
  pg_temp.visit_as_seen(pg_temp.visit())->'status',
  '"none"'::jsonb,
  'en medlem som inte var med ser att hen inte deltog'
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
SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.client_table_privileges('public.visit_participation_self_corrections'),
  ARRAY[]::text[],
  'klientrollerna saknar rättigheter på korrigeringstabellen'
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
SELECT is(
  (SELECT array_agg(status) FROM public.visit_participation_self_corrections
   WHERE visit_id = pg_temp.visit() AND user_id = pg_temp.uid('bertil')),
  ARRAY['declined'],
  'korrigeringen sparas för personen och besöket'
);
SELECT ok(
  (SELECT review.id = saved.id AND review.review_model = saved.review_model
   FROM public.reviews review, bertil_review saved
   WHERE review.visit_id = pg_temp.visit() AND review.user_id = pg_temp.uid('bertil')),
  'omdömet sparas så att det kommer tillbaka om deltagandet återställs'
);
SELECT pg_temp.act_as('bertil');
SELECT is(
  pg_temp.visit_as_seen(pg_temp.visit()),
  '{"status": "declined", "reviews": [["anna", "food_v1_atmosphere", 3]]}'::jsonb,
  'den som korrigerat bort sig ser sin korrigering och inte sitt eget omdöme'
);
SELECT pg_temp.act_as('cecilia');
SELECT is(
  pg_temp.visit_as_seen(pg_temp.visit())->'reviews',
  '[["anna", "food_v1_atmosphere", 3]]'::jsonb,
  'gruppen ser inte omdömet från någon som inte var med'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  $$SELECT public.save_own_review_for_visit_v2(
    pg_temp.uid('Vännerna'), pg_temp.visit(), 1::smallint, 1::smallint, 1::smallint, 1::smallint, NULL
  )$$,
  'P0001',
  'Endast faktiska deltagare kan lämna ett omdöme eller en kommentar',
  'den som korrigerat bort sig kan inte ändra omdömet'
);
SELECT lives_ok(
  $$SELECT public.set_own_visit_participation_v1(pg_temp.uid('Vännerna'), pg_temp.visit(), true)$$,
  'den som själv korrigerat kan återställa sitt deltagande'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT array_agg(status) FROM public.visit_participation_self_corrections WHERE visit_id = pg_temp.visit()),
  ARRAY['restored'],
  'återställningen markeras på samma korrigering'
);
SELECT pg_temp.act_as('bertil');
SELECT is(
  pg_temp.visit_as_seen(pg_temp.visit()),
  '{"status": "participant", "reviews": [["anna", "food_v1_atmosphere", 3], ["bertil", "food_v1_atmosphere", 2]]}'::jsonb,
  'efter återställningen är personen deltagare och omdömet syns igen'
);
SELECT pg_temp.act_as('cecilia');
SELECT is(
  pg_temp.visit_as_seen(pg_temp.visit())->'reviews',
  '[["anna", "food_v1_atmosphere", 3], ["bertil", "food_v1_atmosphere", 2]]'::jsonb,
  'gruppen ser omdömet igen när deltagandet återställs'
);

SELECT * FROM finish();
ROLLBACK;
