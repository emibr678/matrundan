-- Testdata för kontraktstestet av läsmodellerna (read-model.test.ts). Körs mot
-- en migreringsbyggd engångsdatabas i en transaktion som rullas tillbaka.
-- Datan ska få varje fält i svaren att förekomma med ett värde minst en gång,
-- så att fältets typ prövas och inte bara att nyckeln finns. Testet anger
-- läsmodellens aktuella och föregående version som current_rpc och previous_rpc,
-- samma namn som appen anropar.
\set ON_ERROR_STOP on
-- Bara det sista svaret ska skrivas ut.
\o /dev/null
BEGIN;
\ir ../../supabase/tests/helpers/fixtures.psql

-- Öppettider i det format appen sparar.
CREATE FUNCTION pg_temp.hours(_interval text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('days', jsonb_agg(jsonb_build_object('code', code, 'label', code,
    'intervals', jsonb_build_array(_interval), 'closed', false, 'known', true) ORDER BY ord),
    'partiallyParsed', false)
  FROM unnest(ARRAY['Mo','Tu','We','Th','Fr','Sa','Su']) WITH ORDINALITY AS d(code, ord);
$$;

-- Anna är med i Vännerna och Grannarna. Bertil har en emoji som avatar och
-- Anna en bild från kontot.
SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('david');
UPDATE public.profiles SET avatar_url = 'https://example.invalid/anna.jpg', avatar_kind = 'account'
WHERE id = pg_temp.uid('anna');
UPDATE public.profiles SET avatar_emoji = '🐻', avatar_kind = 'emoji'
WHERE id = pg_temp.uid('bertil');

SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'david']);
SELECT pg_temp.create_group('Grannarna', 'bertil', ARRAY['anna']);
UPDATE public.groups
SET emoji = '🍕', description = 'Vi som äter ihop', home_location_label = 'Södermalm',
    home_lat = 59.31, home_lng = 18.07, home_location_provider = 'geoapify',
    home_location_place_id = 'geo-sodermalm', default_search_radius_km = 2
WHERE id = pg_temp.uid('Vännerna');
INSERT INTO public.group_search_areas
  (group_id, label, lat, lng, provider, provider_place_id, search_mode, result_type)
VALUES (pg_temp.uid('Vännerna'), 'Jobbet', 59.33, 18.06, 'geoapify', 'geo-jobbet', 'boundary', 'district');

-- Pizzerian har allt ifyllt; Bistron är arkiverad.
SELECT pg_temp.create_place('Pizzerian', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_place('Bistron', 'Vännerna');
UPDATE public.places
SET cuisines = ARRAY['italienskt'], area = 'Södermalm', lat = 59.31, lng = 18.07,
    photo_url = 'https://example.invalid/pizzerian.jpg', website = 'https://pizzerian.example'
WHERE id = pg_temp.uid('Pizzerian');
UPDATE public.group_places
SET notes = 'Bra deg', category_override = 'café', cuisines_override = ARRAY['napolitanskt'],
    website_override = 'https://pizzerian.example/meny', symbol_override = '🍕',
    opening_hours_override = pg_temp.hours('11–22'),
    practical_info_source_url = 'https://pizzerian.example/kontakt',
    practical_info_source_note = 'Från skylten', practical_info_updated_by = pg_temp.uid('anna'),
    practical_info_updated_at = now(), website_override_updated_at = now(),
    opening_hours_override_updated_at = now(), declined_location_key = 'geo-gammal'
WHERE group_id = pg_temp.uid('Vännerna') AND place_id = pg_temp.uid('Pizzerian');
UPDATE public.group_places
SET collection_status = 'archived', archived_at = now(), archived_by = pg_temp.uid('anna')
WHERE place_id = pg_temp.uid('Bistron');
INSERT INTO public.place_sources
  (place_id, provider, provider_place_id, status, first_seen_at, last_seen_at, valid_from, valid_to)
VALUES (pg_temp.uid('Pizzerian'), 'geoapify', 'geo-pizzerian', 'active', now(), now(), now(), now());

-- Ett besök med omdöme, bild, gäst och en deltagare som har lämnat gruppen.
SELECT pg_temp.create_visit('Middag', 'Vännerna', 'Pizzerian', 'anna', ARRAY['anna', 'bertil', 'david'], 'middag');
UPDATE public.visits SET is_takeaway = true WHERE id = pg_temp.uid('Middag');
UPDATE public.memberships SET status = 'left', left_at = now()
WHERE group_id = pg_temp.uid('Vännerna') AND user_id = pg_temp.uid('david');
INSERT INTO public.visit_guests (visit_id, display_name, sort_order)
VALUES (pg_temp.uid('Middag'), 'Mormor', 1);
INSERT INTO public.reviews (id, visit_id, user_id, overall, taste, value, service, atmosphere, comment, review_model)
VALUES (pg_temp.uid('Annas omdöme'), pg_temp.uid('Middag'), pg_temp.uid('anna'), 4.5, 5, 4, 4, 5, 'Gott', 'food_v1_atmosphere');
INSERT INTO public.review_group_visibility (review_id, group_id, rating_visible, comment_visible)
VALUES (pg_temp.uid('Annas omdöme'), pg_temp.uid('Vännerna'), true, true);
INSERT INTO public.visit_media (id, visit_id, group_id, storage_path, uploaded_by, mime_type, byte_size, width, height)
VALUES (pg_temp.uid('Annas bild'), pg_temp.uid('Middag'), pg_temp.uid('Vännerna'),
        pg_temp.uid('Vännerna') || '/' || pg_temp.uid('Middag') || '/anna.jpg',
        pg_temp.uid('anna'), 'image/jpeg', 1234, 800, 600);

-- Ett besök som delats från Grannarna, med en bild som levereras via token.
INSERT INTO public.group_places (group_id, place_id, added_by)
VALUES (pg_temp.uid('Grannarna'), pg_temp.uid('Pizzerian'), pg_temp.uid('bertil'));
SELECT pg_temp.create_visit('Fika', 'Grannarna', 'Pizzerian', 'bertil', ARRAY['bertil', 'anna'], 'fika');
INSERT INTO public.visit_group_links (visit_id, group_id, link_type, linked_by, source_group_id)
VALUES (pg_temp.uid('Fika'), pg_temp.uid('Vännerna'), 'shared', pg_temp.uid('bertil'), pg_temp.uid('Grannarna'));
INSERT INTO public.visit_media (id, visit_id, group_id, storage_path, uploaded_by, mime_type, byte_size, width, height)
VALUES (pg_temp.uid('Bertils bild'), pg_temp.uid('Fika'), pg_temp.uid('Grannarna'),
        pg_temp.uid('Grannarna') || '/' || pg_temp.uid('Fika') || '/bertil.jpg',
        pg_temp.uid('bertil'), 'image/jpeg', 2345, 600, 800);
INSERT INTO public.visit_media_group_visibility (media_id, visit_id, group_id, granted_by)
VALUES (pg_temp.uid('Bertils bild'), pg_temp.uid('Fika'), pg_temp.uid('Vännerna'), pg_temp.uid('bertil'));
-- Grannarna arkiveras efteråt, så att svaren också innehåller en arkiverad grupp.
UPDATE public.groups
SET lifecycle_status = 'archived', archived_at = now(), archived_by = pg_temp.uid('bertil')
WHERE id = pg_temp.uid('Grannarna');

INSERT INTO public.favorites (user_id, place_id, group_id)
VALUES (pg_temp.uid('anna'), pg_temp.uid('Pizzerian'), pg_temp.uid('Vännerna'));
INSERT INTO public.activity (group_id, kind, actor_id, place_id, visit_id, payload)
VALUES (pg_temp.uid('Vännerna'), 'visit_registered', pg_temp.uid('anna'), pg_temp.uid('Pizzerian'),
        pg_temp.uid('Middag'), '{"text":"Anna registrerade ett besök"}'::jsonb);

-- Nästa ställe med datum, svar och stöd.
INSERT INTO public.group_next_place (group_id, place_id, selected_by)
VALUES (pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), pg_temp.uid('anna'));
INSERT INTO public.next_stop_plans (group_id, planned_date, updated_by)
VALUES (pg_temp.uid('Vännerna'), DATE '2026-10-01', pg_temp.uid('anna'));
-- Valet av nästa ställe skapar själv ett förslag; Bertil stöder det.
INSERT INTO public.next_stop_place_supports (proposal_id, member_id)
SELECT id, pg_temp.uid('bertil') FROM public.next_stop_place_proposals
WHERE group_id = pg_temp.uid('Vännerna') AND place_id = pg_temp.uid('Pizzerian');
INSERT INTO private.next_stop_proposal_comments (proposal_id, author_id, body)
SELECT id, proposed_by, 'Ska vi dela på en pizza?' FROM public.next_stop_place_proposals
WHERE group_id = pg_temp.uid('Vännerna') AND place_id = pg_temp.uid('Pizzerian');
INSERT INTO public.next_stop_date_proposals
  (id, group_id, place_id, proposed_date, proposed_time, created_by, status,
   confirmed_at, confirmed_by, cancelled_at, cancelled_by)
VALUES (pg_temp.uid('Datumet'), pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), DATE '2026-10-01',
        TIME '18:30', pg_temp.uid('anna'), 'confirmed', now(), pg_temp.uid('anna'), now(), pg_temp.uid('bertil'));
INSERT INTO public.next_stop_date_responses (proposal_id, member_id, response)
VALUES (pg_temp.uid('Datumet'), pg_temp.uid('bertil'), 'fits');

-- Kaféet har uppgifter som Kollegorna har delat men som Vännerna inte har
-- bekräftat, så Anna ser dem som delade uppgifter med frågor.
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_group('Kollegorna', 'cecilia');
SELECT pg_temp.create_place('Kaféet', 'Vännerna');
INSERT INTO public.group_places (group_id, place_id, added_by)
VALUES (pg_temp.uid('Kollegorna'), pg_temp.uid('Kaféet'), pg_temp.uid('cecilia'));
SELECT pg_temp.act_as('cecilia');
SELECT public.update_group_place_practical_info_v5(pg_temp.uid('Kollegorna'), pg_temp.uid('Kaféet'),
  ARRAY['website', 'opening_hours'], 'https://kafeet.example/', pg_temp.hours('8–17'), NULL, false);
SELECT public.set_group_place_closed_v1(pg_temp.uid('Kollegorna'), pg_temp.uid('Kaféet'), true);

SELECT pg_temp.act_as('anna');
\pset tuples_only on
\pset format unaligned
\o
SELECT jsonb_build_object(
  'currentGroupState', jsonb_build_array(
    public.:"current_rpc"(pg_temp.uid('Vännerna')),
    public.:"current_rpc"(pg_temp.uid('Grannarna'))
  ),
  'previousGroupState', jsonb_build_array(
    public.:"previous_rpc"(pg_temp.uid('Vännerna')),
    public.:"previous_rpc"(pg_temp.uid('Grannarna'))
  ),
  'userGroups', public.list_user_groups_v4b(),
  'practicalInfo', jsonb_build_array(
    public.get_group_place_practical_info_v3(pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian')),
    public.get_group_place_practical_info_v3(pg_temp.uid('Vännerna'), pg_temp.uid('Kaféet'))
  ),
  'personalJourneyPlaces', public.list_personal_journey_places_v2()->'items',
  'personalJourneyVisits', public.list_personal_journey_visits_v1()->'items'
);
ROLLBACK;
