BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(10);

-- Reaktioner på omdömen (Issue #101) är privata för gruppen. Det går bara att
-- reagera på kommentarer som är synliga i gruppen.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'cecilia']);
SELECT pg_temp.create_group('Grannarna', 'anna', ARRAY['david']);
SELECT pg_temp.create_group('Kollegorna', 'david');
SELECT pg_temp.create_place('Lunchstället', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_visit('Besöket', 'Vännerna', 'Lunchstället', 'anna', ARRAY['anna', 'bertil']);
INSERT INTO public.visit_group_links (visit_id, group_id, link_type, linked_by, source_group_id)
VALUES (pg_temp.uid('Besöket'), pg_temp.uid('Grannarna'), 'shared', pg_temp.uid('anna'), pg_temp.uid('Vännerna'));

-- Bertils kommentar syns i Vännerna men inte i Grannarna.
SELECT pg_temp.act_as('bertil');
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 4::smallint, 4::smallint, 4::smallint, NULL, 'Riktigt gott'
);
SELECT pg_temp.act_as_admin();
INSERT INTO public.review_group_visibility (review_id, group_id, rating_visible, comment_visible)
SELECT id, pg_temp.uid('Grannarna'), true, false
FROM public.reviews WHERE visit_id = pg_temp.uid('Besöket') AND user_id = pg_temp.uid('bertil')
ON CONFLICT (review_id, group_id) DO UPDATE SET comment_visible = false;
CREATE TEMP TABLE review_under_test AS
SELECT id FROM public.reviews WHERE visit_id = pg_temp.uid('Besöket') AND user_id = pg_temp.uid('bertil');
GRANT SELECT ON review_under_test TO authenticated;
CREATE FUNCTION pg_temp.review() RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM review_under_test $$;

CREATE FUNCTION pg_temp.reaction_count()
RETURNS bigint
LANGUAGE sql
AS $$ SELECT count(*) FROM public.review_group_reactions WHERE review_id = pg_temp.review() $$;

SELECT pg_temp.act_as('cecilia');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), 'heart');
SELECT is(
  public.get_visit_review_reactions_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'))->0->>'myReaction',
  'heart',
  'en medlem kan reagera på en synlig kommentar'
);
SELECT throws_ok(
  $$SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), 'tumme')$$,
  'P0001',
  'Ogiltig reaktion',
  'bara de fyra reaktionerna accepteras'
);
SELECT throws_ok(
  $$SELECT * FROM public.review_group_reactions$$,
  '42501',
  NULL,
  'reaktionstabellen kan inte läsas direkt av klienten'
);

SELECT pg_temp.act_as('david');
SELECT throws_ok(
  $$SELECT public.set_own_review_reaction_v1(pg_temp.uid('Grannarna'), pg_temp.uid('Besöket'), pg_temp.review(), 'heart')$$,
  'P0001',
  'Omdömet kan inte reageras på i den här gruppen',
  'det går inte att reagera där kommentaren inte syns'
);
SELECT is(
  public.get_visit_review_reactions_v1(pg_temp.uid('Grannarna'), pg_temp.uid('Besöket')),
  '[]'::jsonb,
  'en annan grupp ser varken kommentaren eller reaktionerna'
);
SELECT throws_ok(
  $$SELECT public.get_visit_review_reactions_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'))$$,
  'P0001',
  'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem kan inte läsa gruppens reaktioner'
);
SELECT throws_ok(
  $$SELECT public.get_visit_review_reactions_v1(pg_temp.uid('Kollegorna'), pg_temp.uid('Besöket'))$$,
  'P0001',
  'Besöket är inte synligt i gruppen',
  'medlemskap räcker inte för ett besök som inte är kopplat till gruppen'
);

SELECT pg_temp.act_as('cecilia');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), NULL);
SELECT pg_temp.act_as_admin();
SELECT is(pg_temp.reaction_count(), 0::bigint, 'en reaktion kan tas bort');

SELECT pg_temp.act_as('cecilia');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), 'celebrate');
SELECT pg_temp.act_as('anna');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), 'drool');
SELECT pg_temp.act_as_admin();
SELECT is(pg_temp.reaction_count(), 2::bigint, 'flera medlemmar kan reagera');

-- Kontoradering tar bort personens reaktioner.
UPDATE public.profiles SET deleted_at = now() WHERE id = pg_temp.uid('cecilia');
SELECT is(
  (SELECT array_agg(user_id) FROM public.review_group_reactions WHERE review_id = pg_temp.review()),
  ARRAY[pg_temp.uid('anna')],
  'den raderade användarens reaktion tas bort och övrigas ligger kvar'
);

SELECT * FROM finish();
ROLLBACK;
