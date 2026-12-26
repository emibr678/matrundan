BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(12);

-- Redigering av eget omdöme (update_own_review_v3). En första kommentar blir
-- synlig bara i gruppen där den skrivs. Synlighet som redan valts ändras inte
-- av senare redigeringar.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Grannarna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_place('Lunchstället', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_visit('Besöket', 'Vännerna', 'Lunchstället', 'anna', ARRAY['anna', 'bertil']);
INSERT INTO public.visit_group_links (visit_id, group_id, link_type, linked_by, source_group_id)
VALUES (pg_temp.uid('Besöket'), pg_temp.uid('Grannarna'), 'shared', pg_temp.uid('anna'), pg_temp.uid('Vännerna'));

-- Bertils omdöme utan kommentar syns med betyg i båda grupperna.
SELECT pg_temp.act_as('bertil');
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 4::smallint, 4::smallint, 4::smallint, NULL, NULL
);
SELECT pg_temp.act_as_admin();
CREATE TEMP TABLE review_under_test AS
SELECT id FROM public.reviews WHERE visit_id = pg_temp.uid('Besöket') AND user_id = pg_temp.uid('bertil');
GRANT SELECT ON review_under_test TO authenticated;
CREATE FUNCTION pg_temp.review() RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM review_under_test $$;
-- Gör kommentarsynligheten explicit avstängd i båda grupperna.
UPDATE public.review_group_visibility SET comment_visible = false WHERE review_id = pg_temp.review();

CREATE FUNCTION pg_temp.comment_visible(_group text)
RETURNS boolean
LANGUAGE sql
AS $$
  SELECT comment_visible FROM public.review_group_visibility
  WHERE review_id = pg_temp.review() AND group_id = pg_temp.uid(_group)
$$;

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(
    pg_temp.uid('Vännerna'), pg_temp.review(), NULL, 1::smallint, 1::smallint, 1::smallint, NULL, NULL
  )$$,
  'P0001',
  'Du kan bara redigera ditt eget omdöme',
  'ingen annan kan redigera omdömet'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(
    pg_temp.uid('Vännerna'), pg_temp.review(), 5::numeric, 4::smallint, 4::smallint, 4::smallint, NULL, NULL
  )$$,
  'P0001',
  'Helhetsbetyget härleds automatiskt för det här omdömet',
  'helhetsbetyget kan inte sättas manuellt'
);
SELECT public.update_own_review_v3(
  pg_temp.uid('Grannarna'), pg_temp.review(), NULL, 5::smallint, 4::smallint, 3::smallint, NULL, 'Första kommentaren'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT overall FROM public.reviews WHERE id = pg_temp.review()),
  4.00::numeric(4,2),
  'helhetsbetyget räknas om från de nya delbetygen'
);
SELECT ok(pg_temp.comment_visible('Grannarna'), 'första kommentaren blir synlig i gruppen där den skrevs');
SELECT ok(NOT pg_temp.comment_visible('Vännerna'), 'första kommentaren öppnas inte i andra grupper');

SELECT pg_temp.act_as('bertil');
SELECT public.update_own_review_v3(
  pg_temp.uid('Vännerna'), pg_temp.review(), NULL, 5::smallint, 4::smallint, 3::smallint, NULL, 'Ändrad kommentar'
);
SELECT pg_temp.act_as_admin();
SELECT ok(
  NOT pg_temp.comment_visible('Vännerna'),
  'en ändrad befintlig kommentar öppnar inte en avstängd grupp'
);
SELECT is(
  (SELECT comment FROM public.reviews WHERE id = pg_temp.review()),
  'Ändrad kommentar',
  'kommentaren uppdateras'
);

-- Ett omdöme med betyg finns kvar om besöket senare blir Något att dricka.
UPDATE public.visits SET meal_type = 'dryck' WHERE id = pg_temp.uid('Besöket');
SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(
    pg_temp.uid('Vännerna'), pg_temp.review(), NULL, 5::smallint, 5::smallint, 5::smallint, NULL, 'Med betyg'
  )$$,
  'P0001',
  'Lämna betyget separat från kommentaren',
  'Något att dricka tar inte emot betyg'
);
SELECT lives_ok(
  $$SELECT public.update_own_review_v3(
    pg_temp.uid('Vännerna'), pg_temp.review(), NULL, NULL, NULL, NULL, NULL, 'Bara kommentar'
  )$$,
  'kommentaren kan redigeras på Något att dricka'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT (taste, value, service, overall) FROM public.reviews WHERE id = pg_temp.review()),
  (5::smallint, 4::smallint, 3::smallint, 4.00::numeric(4,2)),
  'de historiska betygen ligger kvar'
);

-- Medlemskap krävs i gruppen där redigeringen sker.
DELETE FROM public.memberships WHERE group_id = pg_temp.uid('Grannarna') AND user_id = pg_temp.uid('bertil');
SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  $$SELECT public.update_own_review_v3(
    pg_temp.uid('Grannarna'), pg_temp.review(), NULL, NULL, NULL, NULL, NULL, 'Utifrån'
  )$$,
  'P0001',
  'Du är inte medlem i gruppen',
  'en tidigare medlem kan inte redigera från gruppen'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT comment FROM public.reviews WHERE id = pg_temp.review()),
  'Bara kommentar',
  'det avvisade försöket ändrar ingenting'
);

SELECT * FROM finish();
ROLLBACK;
