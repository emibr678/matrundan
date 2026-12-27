BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(19);

-- Profil och kontoradering. Användaren väljer kontobild, genererad avatar
-- eller emoji. Vid kontoradering måste varje grupp med andra medlemmar få en
-- ny ägare och en grupp där användaren är ensam raderas bara efter uttrycklig
-- bekräftelse. Personligt innehåll tas bort, men betyg ligger kvar i gruppens
-- historik. Besöksfoton ligger i en privat bucket som bara tar emot små JPEG.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('erik');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Grannarna', 'cecilia', ARRAY['anna']);
SELECT pg_temp.create_group('Ensamgruppen', 'anna');
-- Erik har lämnat Vännerna.
INSERT INTO public.memberships (group_id, user_id, role, status, left_at)
VALUES (pg_temp.uid('Vännerna'), pg_temp.uid('erik'), 'member', 'left', now());
SELECT pg_temp.create_place('Lunchstället', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_visit('Besöket', 'Vännerna', 'Lunchstället', 'anna', ARRAY['anna', 'bertil']);
SELECT pg_temp.create_place('Ensamstället', 'Ensamgruppen');
SELECT pg_temp.create_visit('Ensambesöket', 'Ensamgruppen', 'Ensamstället', 'anna', ARRAY['anna']);
-- Ensamgruppen har ett eget besök men inga ställen kvar i sin lista; se det
-- kända felet längst ned.
DELETE FROM public.group_places WHERE group_id = pg_temp.uid('Ensamgruppen');
UPDATE auth.users
SET raw_user_meta_data = raw_user_meta_data || '{"avatar_url": "https://bilder.example.invalid/anna.jpg"}'
WHERE id = pg_temp.uid('anna');

-- Profil
SELECT pg_temp.act_as('anna');
SELECT public.update_profile_v2('Anna', 'generated', NULL, 'frukt-seed-1');
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT jsonb_build_array(avatar_kind, avatar_seed, avatar_url) FROM public.profiles WHERE id = pg_temp.uid('anna')),
  '["generated", "frukt-seed-1", "multiavatar:v1:frukt-seed-1"]'::jsonb,
  'en genererad avatar sparas som ett lokalt token utan extern adress'
);

SELECT pg_temp.act_as('anna');
SELECT public.update_profile_v2('Anna', 'account', NULL, NULL);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT jsonb_build_array(avatar_kind, avatar_seed, avatar_url) FROM public.profiles WHERE id = pg_temp.uid('anna')),
  '["account", "frukt-seed-1", "https://bilder.example.invalid/anna.jpg"]'::jsonb,
  'kontobilden hämtas från inloggningskontot och den genererade avatarens seed sparas för senare'
);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.update_profile_v2('Anna', 'generated', NULL, 'ogiltig seed!')$$,
  'P0001',
  'Ogiltig avatar-seed',
  'en seed med otillåtna tecken avvisas'
);

SELECT throws_ok(
  $$SELECT public.update_profile_v2('Anna', 'emoji', '  ', NULL)$$,
  'P0001',
  'Välj en emoji',
  'emojiavatar kräver en emoji'
);

-- Anna har ett omdöme med kommentar, en favorit och en guidningskvittens.
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 4::smallint, 3::smallint, 5::smallint, NULL, 'Mycket gott'
);
SELECT pg_temp.act_as_admin();
INSERT INTO public.favorites (user_id, place_id, group_id)
VALUES (pg_temp.uid('anna'), pg_temp.uid('Lunchstället'), pg_temp.uid('Vännerna'));
INSERT INTO public.user_guidance_state (user_id, guidance_key, guidance_version)
VALUES (pg_temp.uid('anna'), 'core-intro', 1);
INSERT INTO public.invitations (group_id, invited_user_id, role, invited_by, expires_at)
VALUES (pg_temp.uid('Vännerna'), pg_temp.uid('cecilia'), 'member', pg_temp.uid('anna'), now() + interval '7 days');

-- Kontoradering
SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.prepare_own_account_deletion('{}'::jsonb, true)$$,
  'P0001',
  'Välj en ny ägare för gruppen Vännerna',
  'en grupp med andra medlemmar kräver en ny ägare'
);

SELECT throws_ok(
  format('SELECT public.prepare_own_account_deletion(%L::jsonb, true)',
         jsonb_build_object(pg_temp.uid('Vännerna'), pg_temp.uid('erik'))),
  'P0001',
  'Välj en ny ägare för gruppen Vännerna',
  'en tidigare medlem kan inte bli ny ägare'
);

SELECT throws_ok(
  format('SELECT public.prepare_own_account_deletion(%L::jsonb, false)',
         jsonb_build_object(pg_temp.uid('Vännerna'), pg_temp.uid('bertil'))),
  'P0001',
  'Bekräfta att grupper där du är ensam medlem får raderas',
  'en grupp där användaren är ensam raderas inte utan bekräftelse'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT count(*)::int FROM public.groups WHERE id = pg_temp.uid('Ensamgruppen'))
    + (SELECT count(*)::int FROM public.memberships WHERE user_id = pg_temp.uid('anna') AND status = 'active'),
  4,
  'ett nekat försök ändrar ingenting'
);

SELECT pg_temp.act_as('anna');
SELECT public.prepare_own_account_deletion(
  jsonb_build_object(pg_temp.uid('Vännerna'), pg_temp.uid('bertil')),
  true
);
SELECT pg_temp.act_as_admin();

SELECT is(
  (SELECT jsonb_object_agg(profile.display_name, membership.role || ':' || membership.status)
   FROM public.memberships membership
   JOIN public.profiles profile ON profile.id = membership.user_id
   WHERE membership.group_id = pg_temp.uid('Vännerna')),
  '{"Tidigare medlem": "member:left", "bertil": "owner:active", "erik": "member:left"}'::jsonb,
  'den valda medlemmen blir ägare och den raderade användaren lämnar gruppen'
);

SELECT is(
  (SELECT role || ':' || status FROM public.memberships
   WHERE group_id = pg_temp.uid('Grannarna') AND user_id = pg_temp.uid('anna')),
  'member:left',
  'användaren lämnar också grupper där hon inte var ägare'
);

SELECT is(
  (SELECT count(*)::int FROM public.groups WHERE id = pg_temp.uid('Ensamgruppen'))
    + (SELECT count(*)::int FROM public.visits WHERE id = pg_temp.uid('Ensambesöket')),
  0,
  'den bekräftade ensamgruppen och dess besök raderas'
);

SELECT is(
  (SELECT jsonb_build_array(taste, value, service, comment) FROM public.reviews
   WHERE visit_id = pg_temp.uid('Besöket') AND user_id = pg_temp.uid('anna')),
  '[4, 3, 5, null]'::jsonb,
  'betygen ligger kvar i gruppens historik men kommentaren tas bort'
);

SELECT is(
  (SELECT count(*)::int FROM public.favorites WHERE user_id = pg_temp.uid('anna'))
    + (SELECT count(*)::int FROM public.user_guidance_state WHERE user_id = pg_temp.uid('anna')),
  0,
  'favoriter och guidningskvittenser tas bort'
);

SELECT ok(
  (SELECT revoked_at IS NOT NULL FROM public.invitations
   WHERE group_id = pg_temp.uid('Vännerna') AND invited_by = pg_temp.uid('anna')),
  'användarens väntande inbjudningar återkallas'
);

SELECT is(
  (SELECT jsonb_build_array(display_name, avatar_kind, avatar_seed, avatar_url, avatar_emoji, deleted_at IS NOT NULL)
   FROM public.profiles WHERE id = pg_temp.uid('anna')),
  '["Tidigare medlem", "account", null, null, null, true]'::jsonb,
  'profilen anonymiseras och avatarens seed och bild tas bort'
);

-- En profil som mjukraderas direkt får också guidning och avatar rensade.
SELECT pg_temp.act_as('cecilia');
SELECT public.update_profile_v2('Cecilia', 'generated', NULL, 'cecilia-seed-1');
SELECT pg_temp.act_as_admin();
INSERT INTO public.user_guidance_state (user_id, guidance_key, guidance_version)
VALUES (pg_temp.uid('cecilia'), 'core-intro', 1);
UPDATE public.profiles SET deleted_at = now() WHERE id = pg_temp.uid('cecilia');
SELECT is(
  (SELECT jsonb_build_array(p.avatar_seed, p.avatar_url,
     (SELECT count(*) FROM public.user_guidance_state g WHERE g.user_id = p.id))
   FROM public.profiles p WHERE p.id = pg_temp.uid('cecilia')),
  '[null, null, 0]'::jsonb,
  'en mjukraderad profil får avatar och guidning rensade'
);

SELECT is(
  (SELECT jsonb_build_array(public, file_size_limit, allowed_mime_types)
   FROM storage.buckets WHERE id = 'visit-photos'),
  '[false, 1500000, ["image/jpeg"]]'::jsonb,
  'besöksfoton ligger i en privat bucket som bara tar emot JPEG upp till 1,5 MB'
);

-- Känt fel, se Issue #595: när användaren är ensam i en grupp som har ställen
-- stoppar arkivskyddet på group_places raderingen av gruppen, så hela
-- kontoraderingen misslyckas. Kontrollen ska bli grön när felet är rättat.
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_group('Davids lista', 'david');
SELECT pg_temp.create_place('Davids ställe', 'Davids lista');
SELECT pg_temp.act_as('david');
SELECT todo_start('kontoradering stoppas av arkivskyddet när ensamgruppen har ställen');
SELECT lives_ok(
  $$SELECT public.prepare_own_account_deletion('{}'::jsonb, true)$$,
  'en bekräftad ensamgrupp med ställen kan raderas'
);
SELECT todo_end();
SELECT pg_temp.act_as_admin();

SELECT is(
  pg_temp.client_table_privileges('public.account_deletion_jobs'),
  ARRAY[]::text[],
  'klienten når inte kontoraderingens jobbtabell'
);

SELECT * FROM finish();
ROLLBACK;
