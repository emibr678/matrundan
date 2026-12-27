BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(27);

-- Rapporter om fel i platsdata. En medlem rapporterar ett ställe i gruppens
-- lista. Ägare och admin ser gruppens rapporter, granskar dem och kan
-- publicera en granskad rapport som anteckning i OpenStreetMap, inom
-- dygnskvoter per person och grupp. Själva publiceringen bekräftas bara av
-- servern. När ställets OpenStreetMap-källa kopplas avslutas opublicerade
-- rapporter om att stället saknas där.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_user('erik');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Grannarna', 'cecilia');
SELECT pg_temp.create_group('Arkivet', 'anna');
INSERT INTO public.memberships (group_id, user_id, role, status, left_at)
VALUES (pg_temp.uid('Vännerna'), pg_temp.uid('erik'), 'member', 'left', now());
SELECT pg_temp.create_place('Pizzerian', 'Vännerna');
SELECT pg_temp.create_place('Kaféet', 'Vännerna');
SELECT pg_temp.create_place('Bageriet', 'Grannarna');
INSERT INTO public.group_places (group_id, place_id, added_by)
VALUES (pg_temp.uid('Arkivet'), pg_temp.uid('Pizzerian'), pg_temp.uid('anna'));
UPDATE public.places SET lat = 59.33, lng = 18.06
WHERE id IN (pg_temp.uid('Pizzerian'), pg_temp.uid('Bageriet'));
UPDATE public.groups SET lifecycle_status = 'archived', archived_at = now(), archived_by = created_by
WHERE id = pg_temp.uid('Arkivet');

CREATE FUNCTION pg_temp.report_sql(_group text, _place text, _category text, _description text)
RETURNS text
LANGUAGE sql
AS $$
  SELECT format('SELECT public.create_place_data_report_v2(%L, %L, %L, %L)',
                pg_temp.uid(_group), pg_temp.uid(_place), _category, _description)
$$;

CREATE FUNCTION pg_temp.report(_group text, _place text, _category text)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT id FROM public.place_data_reports
  WHERE group_id = pg_temp.uid(_group) AND place_id = pg_temp.uid(_place) AND category = _category
$$;

CREATE FUNCTION pg_temp.report_state(_id uuid)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
AS $$ SELECT status || ':' || osm_submission_state FROM public.place_data_reports WHERE id = _id $$;

-- Vem som får rapportera
SELECT pg_temp.act_as('david');
SELECT throws_ok(
  pg_temp.report_sql('Vännerna', 'Pizzerian', 'wrong_website', 'Webbplatsen leder till fel ställe'),
  'P0001', 'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem kan inte rapportera'
);

SELECT pg_temp.act_as('erik');
SELECT throws_ok(
  pg_temp.report_sql('Vännerna', 'Pizzerian', 'wrong_website', 'Webbplatsen leder till fel ställe'),
  'P0001', 'Du är inte aktiv medlem i gruppen',
  'en tidigare medlem kan inte rapportera'
);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  pg_temp.report_sql('Arkivet', 'Pizzerian', 'wrong_website', 'Webbplatsen leder till fel ställe'),
  'P0001', 'Gruppen är arkiverad och kan bara läsas',
  'en arkiverad grupp kan inte rapportera'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  pg_temp.report_sql('Vännerna', 'Bageriet', 'wrong_website', 'Webbplatsen leder till fel ställe'),
  'P0001', 'Matstället tillhör inte gruppen',
  'ett ställe utanför gruppens lista kan inte rapporteras'
);

SELECT throws_ok(
  pg_temp.report_sql('Vännerna', 'Pizzerian', 'bad_food', 'Maten var inte god alls'),
  'P0001', 'Ogiltig typ av platsdatarapport',
  'bara kända rapporttyper kan väljas'
);

SELECT throws_ok(
  pg_temp.report_sql('Vännerna', 'Pizzerian', 'wrong_website', 'Fel'),
  'P0001', 'Beskrivningen måste vara 10–1000 tecken',
  'en för kort beskrivning avvisas'
);

SELECT throws_ok(
  pg_temp.report_sql('Vännerna', 'Kaféet', 'missing_in_osm', 'Kaféet finns inte på kartan'),
  'P0001', 'Verifierad kartposition krävs för att rapportera att stället saknas i OpenStreetMap',
  'ett ställe utan kartposition kan inte rapporteras som saknat i OpenStreetMap'
);

SELECT is(
  (public.create_place_data_report_v2(
     pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), 'missing_in_osm', '  Pizzerian   saknas på kartan  '
   ) ->> 'created'),
  'true',
  'en medlem kan rapportera ett ställe i gruppens lista'
);

SELECT is(
  public.create_place_data_report_v2(
    pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), 'missing_in_osm', 'Pizzerian saknas fortfarande'
  ),
  jsonb_build_object('id', pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'), 'created', false),
  'samma person får inte två öppna rapporter av samma typ för samma ställe'
);

-- Granskning
SELECT throws_ok(
  format('SELECT public.list_group_place_data_reports_v3(%L)', pg_temp.uid('Vännerna')),
  'P0001', 'Endast ägare eller admin kan granska platsdata',
  'en vanlig medlem ser inte gruppens rapporter'
);

SELECT pg_temp.act_as('anna');
SELECT is(
  (SELECT jsonb_build_array(r ->> 'description', r ->> 'reporterName')
   FROM jsonb_array_elements(public.list_group_place_data_reports_v3(pg_temp.uid('Vännerna'))) AS r),
  '["Pizzerian saknas på kartan", "bertil"]'::jsonb,
  'ägaren ser rapporten och vem i gruppen som skrev den'
);

SELECT pg_temp.act_as('cecilia');
SELECT is(
  public.list_group_place_data_reports_v3(pg_temp.uid('Grannarna')),
  '[]'::jsonb,
  'en annan grupp ser inte rapporten'
);

SELECT throws_ok(
  format('SELECT public.review_place_data_report_v1(%L, %L, %L)',
         pg_temp.uid('Grannarna'), pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'), 'dismissed'),
  'P0001', 'Rapporten finns inte i gruppen',
  'en annan grupps ägare kan inte granska rapporten'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  format('SELECT public.review_place_data_report_v1(%L, %L, %L)',
         pg_temp.uid('Vännerna'), pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'), 'dismissed'),
  'P0001', 'Endast ägare eller admin kan granska platsdata',
  'en vanlig medlem kan inte granska rapporten'
);

-- Publicering till OpenStreetMap
SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  format('SELECT public.prepare_place_data_report_osm_submission_v1(%L, %L, %L)',
         pg_temp.uid('Vännerna'), pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'),
         'Restaurangen finns på adressen men saknas i kartan.'),
  'P0001', 'Rapporten måste först förberedas för OpenStreetMap',
  'en ogranskad rapport kan inte publiceras'
);

SELECT public.review_place_data_report_v1(
  pg_temp.uid('Vännerna'), pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'), 'ready_for_osm'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  format('SELECT public.prepare_place_data_report_osm_submission_v1(%L, %L, %L)',
         pg_temp.uid('Vännerna'), pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'),
         'Restaurangen finns på adressen men saknas i kartan.'),
  'P0001', 'Endast ägare eller admin kan publicera till OpenStreetMap',
  'en vanlig medlem kan inte publicera'
);

-- Anna har redan gjort tio försök det senaste dygnet, även misslyckade räknas.
SELECT pg_temp.act_as_admin();
INSERT INTO public.place_data_report_osm_submission_attempts
  (report_id, group_id, submitted_by, attempt_number, public_reference, attempted_at)
SELECT pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'), pg_temp.uid('Vännerna'),
       pg_temp.uid('anna'), n, 'MR-TIDIGARE' || lpad(n::text, 2, '0'), now() - interval '1 hour'
FROM generate_series(1, 10) AS n;
UPDATE public.place_data_reports SET osm_submission_attempts = 10
WHERE id = pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm');
SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  format('SELECT public.prepare_place_data_report_osm_submission_v1(%L, %L, %L)',
         pg_temp.uid('Vännerna'), pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'),
         'Restaurangen finns på adressen men saknas i kartan.'),
  'P0001', 'Högst 10 OSM-anteckningar kan publiceras per person och dygn',
  'dygnskvoten räknar alla försök, även misslyckade'
);

SELECT pg_temp.act_as_admin();
UPDATE public.place_data_report_osm_submission_attempts SET attempted_at = now() - interval '2 days';
SELECT pg_temp.act_as('anna');
SELECT is(
  public.prepare_place_data_report_osm_submission_v1(
    pg_temp.uid('Vännerna'), pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'),
    'Restaurangen finns på adressen men saknas i kartan.'
  ) - 'publicReference' - 'reportId',
  '{"lat": 59.33, "lng": 18.06, "publicText": "Restaurangen finns på adressen men saknas i kartan."}'::jsonb,
  'ägaren kan publicera en granskad rapport med kartposition och bara den offentliga texten'
);

SELECT throws_ok(
  format('SELECT public.prepare_place_data_report_osm_submission_v1(%L, %L, %L)',
         pg_temp.uid('Vännerna'), pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'),
         'Restaurangen finns på adressen men saknas i kartan.'),
  'P0001', 'Publicering pågår redan',
  'samma rapport kan inte publiceras två gånger samtidigt'
);

-- Medan publiceringen pågår kan källan inte kopplas, så att stället inte får
-- både en källa och en ny anteckning.
SELECT pg_temp.act_as_admin();
SELECT throws_ok(
  format('INSERT INTO public.place_sources (place_id, provider, provider_place_id) VALUES (%L, %L, %L)',
         pg_temp.uid('Pizzerian'), 'openstreetmap', 'node:1'),
  'P0001', 'En OSM-publicering pågår för matstället. Vänta tills den är klar innan källan länkas',
  'en källa kan inte kopplas medan publiceringen pågår'
);

UPDATE public.place_data_reports SET osm_submission_state = 'failed'
WHERE id = pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm');
INSERT INTO public.place_sources (place_id, provider, provider_place_id)
VALUES (pg_temp.uid('Pizzerian'), 'openstreetmap', 'node:1');
SELECT is(
  pg_temp.report_state(pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm')),
  'resolved:not_submitted',
  'när källan kopplas avslutas en opublicerad rapport om att stället saknas'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  pg_temp.report_sql('Vännerna', 'Pizzerian', 'missing_in_osm', 'Pizzerian saknas på kartan igen'),
  'P0001', 'Matstället har redan en aktiv OpenStreetMap-koppling',
  'ett ställe med aktiv OpenStreetMap-källa kan inte rapporteras som saknat'
);

-- Egna öppna rapporter om sökträffar visas bara för den som rapporterade.
SELECT pg_temp.act_as_admin();
INSERT INTO public.place_data_reports (group_id, category, description, status, reported_name,
  reported_address, reported_city, reported_sources, created_by, target_provider, target_provider_place_id)
VALUES
  (pg_temp.uid('Vännerna'), 'closed_or_replaced', 'Stället har stängt för gott', 'open', 'Gamla krogen',
   '', '', '[]', pg_temp.uid('bertil'), 'geoapify', 'geo-krogen'),
  (pg_temp.uid('Vännerna'), 'closed_or_replaced', 'Stället har stängt för gott', 'open', 'Gamla baren',
   '', '', '[]', pg_temp.uid('anna'), 'geoapify', 'geo-baren');
SELECT pg_temp.act_as('bertil');
SELECT is(
  public.list_own_open_place_suggestion_report_keys_v1(pg_temp.uid('Vännerna')),
  '["provider:geoapify:geo-krogen"]'::jsonb,
  'en medlem ser bara sina egna öppna rapporter om sökträffar'
);

-- När Bertil raderar sitt konto finns rapporterna kvar för gruppen, men utan
-- hans text, namn eller koppling till granskning och publicering.
SELECT pg_temp.act_as_admin();
UPDATE public.place_data_reports
SET reviewed_by = pg_temp.uid('bertil'), resolution_note = 'Bertils granskningsanteckning',
    osm_submitted_by = pg_temp.uid('bertil')
WHERE id = pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm');
INSERT INTO public.place_data_report_osm_submission_attempts
  (report_id, group_id, submitted_by, attempt_number, public_reference, attempted_at)
VALUES (pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm'), pg_temp.uid('Vännerna'),
        pg_temp.uid('bertil'), 99, 'MR-BERTIL0001', now());
SELECT pg_temp.act_as('bertil');
SELECT public.prepare_own_account_deletion('{}'::jsonb, true);

SELECT pg_temp.act_as('anna');
SELECT is(
  (SELECT jsonb_agg(DISTINCT jsonb_build_array(r ->> 'description', r ->> 'reporterName', r ->> 'reporterId'))
   FROM jsonb_array_elements(public.list_group_place_data_reports_v3(pg_temp.uid('Vännerna'))) AS r
   WHERE r ->> 'placeName' IN ('Pizzerian', 'Gamla krogen')),
  '[["Tidigare medlem rapporterade felaktig platsinformation", "Tidigare medlem", ""]]'::jsonb,
  'en raderad rapportörs text och namn tas bort men rapporten finns kvar'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT jsonb_build_array(r.reviewed_by, r.resolution_note, r.osm_submitted_by,
     (SELECT count(*) FROM public.place_data_report_osm_submission_attempts a
      WHERE a.submitted_by = pg_temp.uid('bertil')))
   FROM public.place_data_reports r
   WHERE r.id = pg_temp.report('Vännerna', 'Pizzerian', 'missing_in_osm')),
  '[null, null, null, 0]'::jsonb,
  'kopplingen till den raderades granskning och publicering tas bort'
);

SELECT is(
  ARRAY(
    SELECT p.proname::text
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('complete_place_data_report_osm_submission_v1',
                        'fail_place_data_report_osm_submission_v1',
                        'update_place_data_report_osm_status_v1')
      AND (has_function_privilege('authenticated', p.oid, 'EXECUTE')
           OR has_function_privilege('anon', p.oid, 'EXECUTE'))
  ),
  ARRAY[]::text[],
  'bara servern kan bekräfta eller uppdatera en publicering'
);

SELECT is(
  pg_temp.client_table_privileges('public.place_data_reports')
    || pg_temp.client_table_privileges('public.place_data_report_osm_submission_attempts'),
  ARRAY[]::text[],
  'klienten når inte rapporterna eller publiceringsförsöken direkt'
);

SELECT * FROM finish();
ROLLBACK;
