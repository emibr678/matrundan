BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(20);

-- Reaktioner på omdömen (Issue #101) är privata för gruppen. Samma kommentar
-- kan vara synlig i flera grupper, men varje grupp ser bara sina egna
-- reaktioner. Det går bara att reagera där kommentaren är synlig.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'cecilia']);
SELECT pg_temp.create_group('Grannarna', 'anna', ARRAY['bertil', 'david']);
SELECT pg_temp.create_group('Släkten', 'anna', ARRAY['david']);
SELECT pg_temp.create_group('Kollegorna', 'david');
SELECT pg_temp.create_place('Lunchstället', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_visit('Besöket', 'Vännerna', 'Lunchstället', 'anna', ARRAY['anna', 'bertil']);
INSERT INTO public.visit_group_links (visit_id, group_id, link_type, linked_by, source_group_id)
SELECT pg_temp.uid('Besöket'), pg_temp.uid(target), 'shared', pg_temp.uid('anna'), pg_temp.uid('Vännerna')
FROM unnest(ARRAY['Grannarna', 'Släkten']) AS target;

-- Bertils kommentar blir synlig i Vännerna och dold i Grannarna, där han
-- också är medlem. Släkten får synlig kommentar för fallet med arkiverad grupp.
SELECT pg_temp.act_as('bertil');
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 4::smallint, 4::smallint, 4::smallint, NULL, 'Riktigt gott'
);
SELECT pg_temp.act_as_admin();
CREATE TEMP TABLE review_under_test AS
SELECT id FROM public.reviews WHERE visit_id = pg_temp.uid('Besöket') AND user_id = pg_temp.uid('bertil');
GRANT SELECT ON review_under_test TO authenticated;
CREATE FUNCTION pg_temp.review() RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM review_under_test $$;
INSERT INTO public.review_group_visibility (review_id, group_id, rating_visible, comment_visible)
VALUES (pg_temp.review(), pg_temp.uid('Släkten'), true, true);

CREATE FUNCTION pg_temp.reaction_rows()
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_array(group_row.name, profile.display_name, reaction.reaction)
                            ORDER BY group_row.name, profile.display_name), '[]')
  FROM public.review_group_reactions reaction
  JOIN public.groups group_row ON group_row.id = reaction.group_id
  JOIN public.profiles profile ON profile.id = reaction.user_id
  WHERE reaction.review_id = pg_temp.review()
$$;

CREATE FUNCTION pg_temp.reactions_in(_group text)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'reviews', jsonb_path_query_array(state, '$[*].reviewId'),
    'mine', jsonb_path_query_array(state, '$[*].myReaction'),
    'reactions', jsonb_path_query_array(state, '$[*].reactions[*].reaction'),
    'counts', jsonb_path_query_array(state, '$[*].reactions[*].count'),
    'reactors', jsonb_path_query_array(state, '$[*].reactions[*].reactors[*].name')
  )
  FROM (SELECT public.get_visit_review_reactions_v1(pg_temp.uid(_group), pg_temp.uid('Besöket')) AS state) AS read_model
$$;

CREATE TEMP TABLE notifications_before AS SELECT count(*) AS total FROM public.notification_outbox;

-- Dold kommentar: ingen reaktion och inget att läsa.
SELECT pg_temp.act_as('david');
SELECT throws_ok(
  $$SELECT public.set_own_review_reaction_v1(pg_temp.uid('Grannarna'), pg_temp.uid('Besöket'), pg_temp.review(), 'heart')$$,
  'P0001',
  'Omdömet kan inte reageras på i den här gruppen',
  'det går inte att reagera där kommentaren är dold'
);
SELECT is(
  public.get_visit_review_reactions_v1(pg_temp.uid('Grannarna'), pg_temp.uid('Besöket')),
  '[]'::jsonb,
  'en grupp där kommentaren är dold ser inget omdöme att reagera på'
);

-- Samma kommentar synlig i två grupper: reaktionerna hålls isär.
SELECT pg_temp.act_as_admin();
UPDATE public.review_group_visibility SET comment_visible = true
WHERE review_id = pg_temp.review() AND group_id = pg_temp.uid('Grannarna');

SELECT pg_temp.act_as('anna');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), 'heart');
SELECT is(
  pg_temp.reactions_in('Grannarna'),
  jsonb_build_object('reviews', jsonb_build_array(pg_temp.review()), 'mine', '[null]'::jsonb,
                     'reactions', '[]'::jsonb, 'counts', '[]'::jsonb, 'reactors', '[]'::jsonb),
  'en reaktion i en grupp syns inte i en annan grupp där samma kommentar syns'
);

SELECT pg_temp.act_as('david');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Grannarna'), pg_temp.uid('Besöket'), pg_temp.review(), 'laugh');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Grannarna'), pg_temp.uid('Besöket'), pg_temp.review(), 'drool');
SELECT is(
  pg_temp.reactions_in('Grannarna'),
  jsonb_build_object('reviews', jsonb_build_array(pg_temp.review()), 'mine', '["drool"]'::jsonb,
                     'reactions', '["drool"]'::jsonb, 'counts', '[1]'::jsonb, 'reactors', '["david"]'::jsonb),
  'en ändrad reaktion ersätter den förra i gruppen'
);

SELECT pg_temp.act_as('cecilia');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), 'laugh');
SELECT is(
  pg_temp.reactions_in('Vännerna'),
  jsonb_build_object('reviews', jsonb_build_array(pg_temp.review()), 'mine', '["laugh"]'::jsonb,
                     'reactions', '["heart", "laugh"]'::jsonb, 'counts', '[1, 1]'::jsonb,
                     'reactors', '["anna", "cecilia"]'::jsonb),
  'gruppen ser bara sina egna medlemmars reaktioner'
);

SELECT pg_temp.act_as('anna');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Grannarna'), pg_temp.uid('Besöket'), pg_temp.review(), 'celebrate');
SELECT is(
  (pg_temp.reactions_in('Vännerna'))->'mine',
  '["heart"]'::jsonb,
  'samma person kan ha olika reaktioner i olika grupper'
);
SELECT throws_ok(
  $$SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), 'tumme')$$,
  'P0001',
  'Ogiltig reaktion',
  'bara de fyra reaktionerna accepteras'
);

-- Nekade skrivningar lämnar reaktionerna oförändrade.
SELECT pg_temp.act_as_admin();
CREATE TEMP TABLE rows_before AS SELECT pg_temp.reaction_rows() AS snapshot;
GRANT SELECT ON rows_before TO authenticated;

SELECT pg_temp.act_as('david');
SELECT throws_ok(
  $$SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), 'heart')$$,
  'P0001',
  'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem kan inte reagera på en synlig kommentar'
);
SELECT throws_ok(
  $$SELECT public.get_visit_review_reactions_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'))$$,
  'P0001',
  'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem kan inte läsa gruppens reaktioner'
);
SELECT throws_ok(
  $$SELECT public.set_own_review_reaction_v1(pg_temp.uid('Kollegorna'), pg_temp.uid('Besöket'), pg_temp.review(), 'heart')$$,
  'P0001',
  'Besöket är inte synligt i gruppen',
  'medlemskap räcker inte för att reagera via en grupp utan besöket'
);
SELECT throws_ok(
  $$SELECT public.get_visit_review_reactions_v1(pg_temp.uid('Kollegorna'), pg_temp.uid('Besöket'))$$,
  'P0001',
  'Besöket är inte synligt i gruppen',
  'medlemskap räcker inte för att läsa via en grupp utan besöket'
);
SELECT pg_temp.act_as_admin();
SELECT is(pg_temp.reaction_rows(), (SELECT snapshot FROM rows_before), 'de nekade försöken ändrade inga reaktioner');

-- Arkiverad grupp: först en reaktion som motprov, sedan nekad ändring.
SELECT pg_temp.act_as('david');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Släkten'), pg_temp.uid('Besöket'), pg_temp.review(), 'heart');
SELECT pg_temp.act_as_admin();
UPDATE public.groups
SET lifecycle_status = 'archived', archived_at = now(), archived_by = pg_temp.uid('anna')
WHERE id = pg_temp.uid('Släkten');
UPDATE rows_before SET snapshot = pg_temp.reaction_rows();
SELECT pg_temp.act_as('david');
SELECT throws_ok(
  $$SELECT public.set_own_review_reaction_v1(pg_temp.uid('Släkten'), pg_temp.uid('Besöket'), pg_temp.review(), 'drool')$$,
  'P0001',
  'Gruppen är arkiverad och kan bara läsas',
  'en arkiverad grupp tar inte emot reaktioner'
);
SELECT pg_temp.act_as_admin();
SELECT is(pg_temp.reaction_rows(), (SELECT snapshot FROM rows_before), 'reaktionen i den arkiverade gruppen är oförändrad');

-- Reaktionstabellen nås bara via RPC.
SELECT is(
  pg_temp.client_table_privileges('public.review_group_reactions'),
  ARRAY[]::text[],
  'klientrollerna saknar rättigheter på reaktionstabellen'
);
SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  $$SELECT * FROM public.review_group_reactions$$,
  '42501',
  NULL,
  'en inloggad användare kan inte läsa reaktionstabellen direkt'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT total FROM notifications_before),
  (SELECT count(*) FROM public.notification_outbox),
  'reaktioner skapar inga notiser'
);

-- När kommentaren inte längre visas i en grupp försvinner bara den gruppens reaktioner.
DELETE FROM public.review_group_visibility
WHERE review_id = pg_temp.review() AND group_id = pg_temp.uid('Grannarna');
SELECT is(
  pg_temp.reaction_rows(),
  '[["Släkten", "david", "heart"], ["Vännerna", "anna", "heart"], ["Vännerna", "cecilia", "laugh"]]'::jsonb,
  'borttagen synlighet i en grupp tar bort just den gruppens reaktioner'
);

-- Kontoradering tar bort personens reaktioner.
SELECT pg_temp.act_as('cecilia');
SELECT public.set_own_review_reaction_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), pg_temp.review(), NULL);
SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.reaction_rows(),
  '[["Släkten", "david", "heart"], ["Vännerna", "anna", "heart"]]'::jsonb,
  'en reaktion kan tas bort'
);
UPDATE public.profiles SET deleted_at = now() WHERE id = pg_temp.uid('david');
SELECT is(
  pg_temp.reaction_rows(),
  '[["Vännerna", "anna", "heart"]]'::jsonb,
  'en raderad användares reaktioner tas bort och övrigas ligger kvar'
);

SELECT * FROM finish();
ROLLBACK;
