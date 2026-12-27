BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(34);

-- Registrering av besök: tillfälle, Hämtmat och Något att dricka, frivilliga
-- betyg, gäster, dubblettkontroll vid registrering och delning samt
-- uppgradering av historiska omdömen.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Grannarna', 'anna', ARRAY['cecilia', 'bertil']);
SELECT pg_temp.create_place('Pizzerian', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_place('Bistron', 'Vännerna', ARRAY['middag']);
INSERT INTO public.group_places (group_id, place_id, added_by, occasions)
VALUES
  (pg_temp.uid('Grannarna'), pg_temp.uid('Pizzerian'), pg_temp.uid('anna'), ARRAY['snabbt']),
  (pg_temp.uid('Grannarna'), pg_temp.uid('Bistron'), pg_temp.uid('anna'), ARRAY['middag']);

CREATE FUNCTION pg_temp.register_sql(_meal text, _extra text DEFAULT '')
RETURNS text
LANGUAGE sql
AS $$
  SELECT format(
    'SELECT public.create_visit_with_review_v6(%L, %L, DATE %L, %L, ARRAY[%L]::uuid[]%s)',
    pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), '2026-09-20', _meal, pg_temp.uid('anna'), _extra)
$$;

CREATE FUNCTION pg_temp.remember(_key text, _id uuid)
RETURNS uuid
LANGUAGE sql
AS $$ SELECT set_config('test.' || _key, _id::text, true)::uuid $$;

CREATE FUNCTION pg_temp.remembered(_key text)
RETURNS uuid
LANGUAGE sql
AS $$ SELECT current_setting('test.' || _key)::uuid $$;

CREATE FUNCTION pg_temp.review_row(_visit uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'isTakeaway', v.is_takeaway, 'model', r.review_model, 'overall', r.overall,
    'comment', r.comment, 'ratingVisible', rgv.rating_visible, 'commentVisible', rgv.comment_visible)
  FROM public.visits v
  JOIN public.reviews r ON r.visit_id = v.id
  LEFT JOIN public.review_group_visibility rgv ON rgv.review_id = r.id AND rgv.group_id = pg_temp.uid('Vännerna')
  WHERE v.id = _visit
$$;

CREATE FUNCTION pg_temp.app_visit(_group text, _visit uuid)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT v FROM jsonb_array_elements(public.get_group_app_state_v5o(pg_temp.uid(_group)) -> 'visits') AS v
  WHERE v ->> 'id' = _visit::text
$$;

-- Tillfälle och betyg
SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  pg_temp.register_sql('kväll'), 'P0001', 'Ogiltigt tillfälle',
  'det gamla tillfället Kväll kan inte väljas för nya besök'
);
SELECT throws_ok(
  pg_temp.register_sql('dryck', ', _taste => 4::smallint, _value => 4::smallint, _service => 4::smallint'),
  'P0001', 'Något att dricka ska inte ha stjärnbetyg',
  'Något att dricka tar inte emot betyg'
);
SELECT throws_ok(
  pg_temp.register_sql('lunch', ', _guest_names => ARRAY(SELECT ''Gäst '' || n FROM generate_series(1, 11) AS n)'),
  'P0001', 'Högst 10 gäster kan läggas till på ett besök',
  'ett besök kan ha högst tio gäster'
);
SELECT throws_ok(
  pg_temp.register_sql('lunch', format(', _guest_names => ARRAY[%L]', repeat('x', 61))),
  'P0001', 'Gästnamn får vara högst 60 tecken',
  'ett gästnamn får vara högst 60 tecken'
);

SELECT pg_temp.remember('drink', public.create_visit_with_review_v6(
  pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), DATE '2026-09-20', 'dryck', ARRAY[pg_temp.uid('anna')],
  _is_takeaway => true, _comment => 'Gott kaffe'));
SELECT is(
  pg_temp.review_row(pg_temp.remembered('drink')),
  '{"isTakeaway": false, "model": null, "overall": null, "comment": "Gott kaffe", "ratingVisible": false, "commentVisible": true}'::jsonb,
  'Något att dricka sparas utan Hämtmat och betyg men med kommentar'
);

SELECT pg_temp.remember('lunch', public.create_visit_with_review_v6(
  pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), DATE '2026-09-20', 'lunch',
  ARRAY[pg_temp.uid('anna'), pg_temp.uid('bertil')],
  _comment => 'Bara ett minne', _guest_names => ARRAY['  Moster   Kim ', '']));
SELECT is(
  pg_temp.review_row(pg_temp.remembered('lunch')),
  '{"isTakeaway": false, "model": null, "overall": null, "comment": "Bara ett minne", "ratingVisible": false, "commentVisible": true}'::jsonb,
  'en kommentar utan betyg räknas inte som betyg'
);

SELECT is(
  (SELECT jsonb_agg(g -> 'name') FROM jsonb_array_elements(
     pg_temp.app_visit('Vännerna', pg_temp.remembered('lunch')) -> 'participants') AS g
   WHERE g ->> 'status' = 'guest'),
  '["Moster Kim"]'::jsonb,
  'gästen visas med städat namn i besökets egen grupp'
);

-- Senare betyg kompletterar samma omdöme och behåller kommentaren.
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.remembered('lunch'), 4::smallint, 3::smallint, 5::smallint);
SELECT is(
  pg_temp.review_row(pg_temp.remembered('lunch')) - 'isTakeaway',
  '{"model": "food_v1_quick", "overall": 4.00, "comment": "Bara ett minne", "ratingVisible": true, "commentVisible": true}'::jsonb,
  'betyg i efterhand kompletterar samma omdöme och behåller kommentaren'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT count(*)::int FROM public.reviews WHERE visit_id = pg_temp.remembered('lunch') AND user_id = pg_temp.uid('anna')),
  1,
  'inget nytt omdöme skapas'
);

-- Dubblettkontroll vid registrering
SELECT pg_temp.act_as('david');
SELECT throws_ok(
  format('SELECT public.find_registration_visit_duplicate_v2(%L, %L, DATE %L, %L)',
         pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), '2026-09-20', 'lunch'),
  'P0001', 'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem kan inte söka dubbletter'
);

SELECT pg_temp.act_as('bertil');
SELECT is(
  public.find_registration_visit_duplicate_v2(
    pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), DATE '2026-09-20', 'lunch'),
  jsonb_build_object('visitId', pg_temp.remembered('lunch'), 'visitedOn', '2026-09-20',
    'mealType', 'lunch', 'alreadyVisibleInTargetGroup', true),
  'en deltagare får veta att besöket redan finns, utan grupp eller kommentar'
);
SELECT is(
  public.find_registration_visit_duplicate_v2(
    pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), DATE '2026-09-20', 'lunch', true),
  NULL,
  'Hämtmat samma dag är inte samma besök som På plats'
);
SELECT is(
  public.find_registration_visit_duplicate_v2(
    pg_temp.uid('Grannarna'), pg_temp.uid('Pizzerian'), DATE '2026-09-20', 'lunch') ->> 'alreadyVisibleInTargetGroup',
  'false',
  'besöket hittas från en annan gemensam grupp och markeras som ännu inte delat dit'
);

SELECT pg_temp.act_as('anna');
SELECT is(
  public.find_registration_visit_duplicate_v2(
    pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), DATE '2026-09-20', 'dryck', true) ->> 'visitId',
  pg_temp.remembered('drink')::text,
  'Hämtmat gör ingen skillnad för Något att dricka'
);

SELECT pg_temp.act_as('cecilia');
SELECT is(
  public.find_registration_visit_duplicate_v2(
    pg_temp.uid('Grannarna'), pg_temp.uid('Pizzerian'), DATE '2026-09-20', 'lunch'),
  NULL,
  'den som inte var med hittar inte besöket'
);

-- Dubblettkontroll vid delning. Bertil har registrerat samma lunch i Grannarna.
SELECT pg_temp.act_as('bertil');
SELECT pg_temp.remember('copy', public.create_visit_with_review_v6(
  pg_temp.uid('Grannarna'), pg_temp.uid('Pizzerian'), DATE '2026-09-20', 'lunch', ARRAY[pg_temp.uid('bertil')]));

SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  format('SELECT public.find_share_visit_duplicate_v2(%L, %L)', pg_temp.remembered('lunch'), pg_temp.uid('Grannarna')),
  'P0001', 'Du deltog inte i besöket',
  'den som inte var med kan inte pröva att dela besöket'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  format('SELECT public.find_share_visit_duplicate_v2(%L, %L)', pg_temp.remembered('lunch'), pg_temp.uid('Arkivet')),
  'P0001', 'Målgruppen är arkiverad och kan bara läsas',
  'en målgrupp som inte är aktiv avvisas'
);
SELECT is(
  public.find_share_visit_duplicate_v2(pg_temp.remembered('lunch'), pg_temp.uid('Grannarna')),
  jsonb_build_object('visitId', pg_temp.remembered('copy'), 'visitedOn', '2026-09-20',
    'mealType', 'lunch', 'alreadyVisibleInTargetGroup', true),
  'delningen hittar samma lunch som redan finns i målgruppen'
);
SELECT throws_ok(
  format('SELECT public.share_visit_to_group_v7(%L, %L, false, false, ARRAY[]::uuid[])',
         pg_temp.remembered('lunch'), pg_temp.uid('Grannarna')),
  'P0001', 'Det finns redan ett liknande besök i målgruppen. Bekräfta om det var ett annat besök.',
  'besöket delas inte när samma besök redan finns i målgruppen'
);
SELECT pg_temp.act_as_admin();
UPDATE public.group_places SET collection_status = 'archived', archived_at = now(), archived_by = pg_temp.uid('anna')
WHERE group_id = pg_temp.uid('Grannarna') AND place_id = pg_temp.uid('Pizzerian');
SELECT pg_temp.act_as('bertil');
SELECT lives_ok(
  format('SELECT public.share_visit_to_group_v7(%L, %L, false, true, ARRAY[]::uuid[])',
         pg_temp.remembered('lunch'), pg_temp.uid('Grannarna')),
  'besöket kan delas när personen uttryckligen bekräftat att det är ett annat besök'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT collection_status FROM public.group_places
   WHERE group_id = pg_temp.uid('Grannarna') AND place_id = pg_temp.uid('Pizzerian')),
  'active',
  'ett arkiverat ställe blir aktivt igen i gruppen när ett besök delas dit'
);
SELECT pg_temp.act_as('bertil');

SELECT is(
  (SELECT jsonb_build_array(
     jsonb_path_query_array(v -> 'participants', '$[*] ? (@.status == "guest")'),
     v -> 'externalParticipantCount')
   FROM (SELECT pg_temp.app_visit('Grannarna', pg_temp.remembered('lunch')) AS v) AS x),
  '[[], 1]'::jsonb,
  'gästens namn visas inte i en grupp besöket delats till'
);

-- Historiska omdömen. Ett gammalt helhetsbetyg kan ändras inom 1–5 men får
-- inte delbetyg. Ett omdöme med tre delbetyg kan uppgraderas med atmosfär
-- när stället nu klassas så att atmosfär ingår.
SELECT pg_temp.act_as_admin();
SELECT pg_temp.create_visit('Gammal middag', 'Vännerna', 'Bistron', 'anna', ARRAY['anna', 'bertil'], 'middag');
SELECT pg_temp.create_visit('Gammal fika', 'Vännerna', 'Pizzerian', 'anna', ARRAY['anna'], 'fika');
INSERT INTO public.reviews (id, visit_id, user_id, overall, taste, value, service, review_model)
VALUES
  (pg_temp.uid('3D-omdöme'), pg_temp.uid('Gammal middag'), pg_temp.uid('anna'), NULL, 4, 4, 4, 'food_v0_3d'),
  (pg_temp.uid('Bertils 3D'), pg_temp.uid('Gammal middag'), pg_temp.uid('bertil'), NULL, 3, 3, 3, 'food_v0_3d'),
  (pg_temp.uid('Helhetsbetyg'), pg_temp.uid('Gammal fika'), pg_temp.uid('anna'), 4, NULL, NULL, NULL, 'food_v0_overall');
INSERT INTO public.review_group_visibility (review_id, group_id, rating_visible, comment_visible)
VALUES
  (pg_temp.uid('3D-omdöme'), pg_temp.uid('Vännerna'), true, false),
  (pg_temp.uid('3D-omdöme'), pg_temp.uid('Grannarna'), true, false),
  (pg_temp.uid('Helhetsbetyg'), pg_temp.uid('Vännerna'), true, false);

SELECT pg_temp.act_as('anna');
SELECT lives_ok(
  format('SELECT public.update_own_review_v3(%L, %L, 2)', pg_temp.uid('Vännerna'), pg_temp.uid('Helhetsbetyg')),
  'ett historiskt helhetsbetyg kan ändras'
);
SELECT throws_ok(
  format('SELECT public.update_own_review_v3(%L, %L, 4, 4::smallint, 4::smallint, 4::smallint)',
         pg_temp.uid('Vännerna'), pg_temp.uid('Helhetsbetyg')),
  'P0001', 'Historiskt helhetsbetyg saknar detaljbetyg',
  'ett historiskt helhetsbetyg får inga delbetyg'
);
SELECT throws_ok(
  format('SELECT public.upgrade_own_review_model_v1(%L, %L, 4::smallint, 4::smallint, 4::smallint, 4::smallint)',
         pg_temp.uid('Vännerna'), pg_temp.uid('Helhetsbetyg')),
  'P0001', 'Omdömet kan inte kompletteras från den här betygsmodellen',
  'ett historiskt helhetsbetyg kan inte uppgraderas'
);

SELECT throws_ok(
  format('SELECT public.upgrade_own_review_model_v1(%L, %L, 4::smallint, 4::smallint, 4::smallint, 4::smallint)',
         pg_temp.uid('Vännerna'), pg_temp.uid('Bertils 3D')),
  'P0001', 'Du kan bara komplettera ditt eget omdöme',
  'ingen annan kan uppgradera omdömet'
);

SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  format('SELECT public.upgrade_own_review_model_v1(%L, %L, 4::smallint, 4::smallint, 4::smallint, 4::smallint)',
         pg_temp.uid('Grannarna'), pg_temp.uid('3D-omdöme')),
  'P0001', 'Du kan bara komplettera ditt eget omdöme',
  'en medlem i en grupp där omdömet syns kan inte uppgradera det'
);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  format('SELECT public.upgrade_own_review_model_v1(%L, %L, 4::smallint, 4::smallint, 4::smallint, NULL::smallint)',
         pg_temp.uid('Vännerna'), pg_temp.uid('3D-omdöme')),
  'P0001', 'Atmosfär måste vara 1–5',
  'uppgraderingen kräver atmosfär'
);
SELECT public.upgrade_own_review_model_v1(
  pg_temp.uid('Vännerna'), pg_temp.uid('3D-omdöme'), 4::smallint, 4::smallint, 4::smallint, 2::smallint, 'Mysig belysning');
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT jsonb_build_array(review_model, overall, atmosphere, comment) FROM public.reviews WHERE id = pg_temp.uid('3D-omdöme')),
  '["food_v1_atmosphere", 3.50, 2, "Mysig belysning"]'::jsonb,
  'uppgraderingen byter modell och räknar om helhetsbetyget'
);
SELECT is(
  (SELECT jsonb_object_agg(g.name, rgv.comment_visible)
   FROM public.review_group_visibility rgv JOIN public.groups g ON g.id = rgv.group_id
   WHERE rgv.review_id = pg_temp.uid('3D-omdöme')),
  '{"Vännerna": true, "Grannarna": false}'::jsonb,
  'en första kommentar blir synlig bara i gruppen där den skrevs'
);
SELECT throws_ok(
  format('UPDATE public.reviews SET review_model = %L WHERE id = %L', 'food_v0_3d', pg_temp.uid('3D-omdöme')),
  'P0001', 'Reviewmodellen är historiskt låst',
  'en uppgraderad modell kan inte bytas tillbaka'
);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  format('SELECT public.upgrade_own_review_model_v1(%L, %L, 4::smallint, 4::smallint, 4::smallint, 4::smallint)',
         pg_temp.uid('Grannarna'), pg_temp.uid('Helhetsbetyg')),
  'P0001', 'Besöket är inte synligt i gruppen',
  'ett omdöme kan inte uppgraderas via en grupp där besöket inte finns'
);

SELECT pg_temp.act_as_admin();
UPDATE public.groups SET lifecycle_status = 'archived', archived_at = now(), archived_by = created_by
WHERE id = pg_temp.uid('Grannarna');
SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  format('SELECT public.upgrade_own_review_model_v1(%L, %L, 4::smallint, 4::smallint, 4::smallint, 4::smallint)',
         pg_temp.uid('Grannarna'), pg_temp.uid('Bertils 3D')),
  'P0001', 'Gruppen är arkiverad och kan bara läsas',
  'ett omdöme kan inte uppgraderas via en arkiverad grupp'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.client_table_privileges('public.visit_guests'),
  ARRAY[]::text[],
  'klienten når inte gästerna direkt'
);

SELECT * FROM finish();
ROLLBACK;
