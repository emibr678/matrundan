BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(19);

-- Redigering av eget omdöme (update_own_review_v3). En första kommentar blir
-- synlig bara i gruppen där den skrivs och bara om betyget redan syns där.
-- Synlighet som redan valts ändras inte av senare redigeringar. Varje nekat
-- fall har övriga förutsättningar uppfyllda och lämnar omdömet oförändrat.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'cecilia', 'david']);
SELECT pg_temp.create_group('Grannarna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Släkten', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Kollegorna', 'bertil');
SELECT pg_temp.create_place('Lunchstället', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_visit('Besöket', 'Vännerna', 'Lunchstället', 'anna', ARRAY['anna', 'bertil', 'cecilia', 'david']);
INSERT INTO public.visit_group_links (visit_id, group_id, link_type, linked_by, source_group_id)
SELECT pg_temp.uid('Besöket'), pg_temp.uid(target), 'shared', pg_temp.uid('anna'), pg_temp.uid('Vännerna')
FROM unnest(ARRAY['Grannarna', 'Släkten']) AS target;

SELECT pg_temp.act_as('anna');
SELECT public.save_own_review_for_visit_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 3::smallint, 3::smallint, 3::smallint, NULL, NULL);
SELECT pg_temp.act_as('bertil');
SELECT public.save_own_review_for_visit_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 4::smallint, 4::smallint, 4::smallint, NULL, NULL);
SELECT pg_temp.act_as('cecilia');
SELECT public.save_own_review_for_visit_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 4::smallint, 4::smallint, 4::smallint, NULL, 'Min kommentar');
SELECT public.set_own_visit_participation_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), false);
SELECT pg_temp.act_as('david');
SELECT public.save_own_review_for_visit_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 4::smallint, 4::smallint, 4::smallint, NULL, NULL);
SELECT pg_temp.act_as_admin();

CREATE TEMP TABLE reviews_under_test AS
SELECT profile.display_name AS author, review.id
FROM public.reviews review JOIN public.profiles profile ON profile.id = review.user_id
WHERE review.visit_id = pg_temp.uid('Besöket');
GRANT SELECT ON reviews_under_test TO authenticated;
CREATE FUNCTION pg_temp.review(_author text) RETURNS uuid LANGUAGE sql
AS $$ SELECT id FROM reviews_under_test WHERE author = _author $$;

-- Omdöme och synlighet per grupp, för att jämföra före och efter.
CREATE FUNCTION pg_temp.review_state(_author text)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'review', (SELECT jsonb_build_array(taste, value, service, atmosphere, overall, review_model, comment)
               FROM public.reviews WHERE id = pg_temp.review(_author)),
    'visibility', (SELECT COALESCE(jsonb_object_agg(group_row.name, jsonb_build_array(visibility.rating_visible, visibility.comment_visible)), '{}')
                   FROM public.review_group_visibility visibility
                   JOIN public.groups group_row ON group_row.id = visibility.group_id
                   WHERE visibility.review_id = pg_temp.review(_author))
  )
$$;

CREATE FUNCTION pg_temp.comment_visible(_author text, _group text)
RETURNS boolean
LANGUAGE sql
AS $$
  SELECT comment_visible FROM public.review_group_visibility
  WHERE review_id = pg_temp.review(_author) AND group_id = pg_temp.uid(_group)
$$;

-- Bertils kommentar är uttryckligen avstängd i alla grupper. Annas betyg och
-- kommentar är dolda i Grannarna. Davids kommentar är blank och dold i Vännerna.
UPDATE public.review_group_visibility SET comment_visible = false WHERE review_id = pg_temp.review('bertil');
UPDATE public.review_group_visibility SET rating_visible = false, comment_visible = false
WHERE review_id = pg_temp.review('anna') AND group_id = pg_temp.uid('Grannarna');
UPDATE public.reviews SET comment = '   ' WHERE id = pg_temp.review('david');
UPDATE public.review_group_visibility SET comment_visible = false
WHERE review_id = pg_temp.review('david') AND group_id = pg_temp.uid('Vännerna');
UPDATE public.groups SET lifecycle_status = 'archived', archived_at = now(), archived_by = pg_temp.uid('anna')
WHERE id = pg_temp.uid('Släkten');

CREATE TEMP TABLE state_before AS
SELECT author, pg_temp.review_state(author) AS snapshot FROM reviews_under_test;
CREATE FUNCTION pg_temp.unchanged(_author text) RETURNS boolean LANGUAGE sql
AS $$ SELECT pg_temp.review_state(_author) = (SELECT snapshot FROM state_before WHERE author = _author) $$;

-- Nekade redigeringar.
SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(pg_temp.uid('Vännerna'), pg_temp.review('bertil'), NULL, 1::smallint, 1::smallint, 1::smallint, NULL, 'Inte min')$$,
  'P0001', 'Du kan bara redigera ditt eget omdöme',
  'ingen annan kan redigera omdömet'
);
SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(pg_temp.uid('Vännerna'), pg_temp.review('bertil'), 5::numeric, 4::smallint, 4::smallint, 4::smallint, NULL, NULL)$$,
  'P0001', 'Helhetsbetyget härleds automatiskt för det här omdömet',
  'helhetsbetyget kan inte sättas manuellt'
);
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(pg_temp.uid('Kollegorna'), pg_temp.review('bertil'), NULL, 1::smallint, 1::smallint, 1::smallint, NULL, 'Via fel grupp')$$,
  'P0001', 'Besöket är inte synligt i gruppen',
  'författaren kan inte redigera via en egen grupp som saknar besöket'
);
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(pg_temp.uid('Släkten'), pg_temp.review('bertil'), NULL, 1::smallint, 1::smallint, 1::smallint, NULL, NULL)$$,
  'P0001', 'Gruppen är arkiverad och kan bara läsas',
  'författaren kan inte ändra betyg via en arkiverad grupp'
);
SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(pg_temp.uid('Vännerna'), pg_temp.review('cecilia'), NULL, 1::smallint, 1::smallint, 1::smallint, NULL, 'Efter korrigering')$$,
  'P0001', 'Endast faktiska deltagare kan ha ett omdöme eller en kommentar',
  'den som korrigerat bort sitt deltagande kan inte redigera omdömet'
);
SELECT pg_temp.act_as_admin();
SELECT ok(pg_temp.unchanged('bertil') AND pg_temp.unchanged('cecilia'), 'de nekade försöken ändrade varken omdöme eller synlighet');

-- Nya delbetyg ger nytt härlett helhetsbetyg.
SELECT pg_temp.act_as('bertil');
SELECT public.update_own_review_v3(pg_temp.uid('Grannarna'), pg_temp.review('bertil'), NULL, 5::smallint, 4::smallint, 2::smallint, NULL, 'Första kommentaren');
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT (taste, value, service, overall) FROM public.reviews WHERE id = pg_temp.review('bertil')),
  (5::smallint, 4::smallint, 2::smallint, 3.67::numeric(4,2)),
  'delbetygen sparas och helhetsbetyget räknas om'
);

-- Första kommentaren.
SELECT ok(pg_temp.comment_visible('bertil', 'Grannarna'), 'första kommentaren blir synlig i gruppen där den skrevs');
SELECT ok(NOT pg_temp.comment_visible('bertil', 'Vännerna'), 'första kommentaren öppnas inte i andra grupper');

SELECT pg_temp.act_as('anna');
SELECT public.update_own_review_v3(pg_temp.uid('Grannarna'), pg_temp.review('anna'), NULL, 3::smallint, 3::smallint, 3::smallint, NULL, 'Annas första kommentar');
SELECT pg_temp.act_as_admin();
SELECT ok(
  NOT pg_temp.comment_visible('anna', 'Grannarna'),
  'en första kommentar öppnas inte där betyget är dolt'
);

SELECT pg_temp.act_as('david');
SELECT public.update_own_review_v3(pg_temp.uid('Vännerna'), pg_temp.review('david'), NULL, 4::smallint, 4::smallint, 4::smallint, NULL, 'Riktig kommentar');
SELECT pg_temp.act_as_admin();
SELECT ok(
  pg_temp.comment_visible('david', 'Vännerna'),
  'en blank tidigare kommentar räknas inte som kommentar'
);

-- Senare redigering av en befintlig kommentar.
SELECT pg_temp.act_as('bertil');
SELECT public.update_own_review_v3(pg_temp.uid('Vännerna'), pg_temp.review('bertil'), NULL, 5::smallint, 4::smallint, 2::smallint, NULL, 'Ändrad kommentar');
SELECT pg_temp.act_as_admin();
SELECT ok(
  NOT pg_temp.comment_visible('bertil', 'Vännerna'),
  'en ändrad befintlig kommentar öppnar inte en avstängd grupp'
);
SELECT is(
  (SELECT comment FROM public.reviews WHERE id = pg_temp.review('bertil')),
  'Ändrad kommentar',
  'kommentaren uppdateras'
);

-- Ett omdöme med betyg finns kvar om besöket senare blir Något att dricka.
UPDATE public.visits SET meal_type = 'dryck' WHERE id = pg_temp.uid('Besöket');
UPDATE state_before SET snapshot = pg_temp.review_state(author);
SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(pg_temp.uid('Vännerna'), pg_temp.review('bertil'), NULL, 5::smallint, 5::smallint, 5::smallint, NULL, 'Med betyg')$$,
  'P0001', 'Lämna betyget separat från kommentaren',
  'Något att dricka tar inte emot betyg'
);
SELECT lives_ok(
  $$SELECT public.update_own_review_v3(pg_temp.uid('Vännerna'), pg_temp.review('bertil'), NULL, NULL, NULL, NULL, NULL, 'Bara kommentar')$$,
  'kommentaren kan redigeras på Något att dricka'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.review_state('bertil'),
  jsonb_set((SELECT snapshot FROM state_before WHERE author = 'bertil'), '{review,6}', '"Bara kommentar"'),
  'betyg, modell och synlighet ligger kvar och bara kommentaren ändras'
);

-- Medlemskap krävs i gruppen där redigeringen sker.
DELETE FROM public.memberships WHERE group_id = pg_temp.uid('Grannarna') AND user_id = pg_temp.uid('bertil');
UPDATE state_before SET snapshot = pg_temp.review_state(author);
SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(pg_temp.uid('Grannarna'), pg_temp.review('bertil'), NULL, NULL, NULL, NULL, NULL, 'Utifrån')$$,
  'P0001', 'Du är inte medlem i gruppen',
  'en tidigare medlem kan inte redigera från gruppen'
);
SELECT pg_temp.act_as_admin();
SELECT ok(pg_temp.unchanged('bertil'), 'det avvisade försöket ändrar ingenting');
SELECT is(
  (SELECT review_model FROM public.reviews WHERE id = pg_temp.review('bertil')),
  'food_v1_quick',
  'modellen är densamma genom alla redigeringar'
);

SELECT * FROM finish();
ROLLBACK;
