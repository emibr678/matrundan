BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(20);

-- Gruppens namn, beskrivning och sökområden. Bara ägare och admin ändrar dem,
-- och bara i en aktiv grupp. Grupplistan visar varje användares egna aktiva
-- grupper med en kort medlemsförhandsvisning. Ett sökområde är antingen en
-- punkt eller en verifierad gräns; ett nytt brett område som kommun, län eller
-- region kan inte väljas som punkt, men ett befintligt får ligga kvar.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_user('erik');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'cecilia', 'david']);
SELECT pg_temp.create_group('Grannarna', 'erik', ARRAY['bertil']);
SELECT pg_temp.create_group('Arkivet', 'anna');
UPDATE public.memberships SET role = 'admin'
WHERE group_id = pg_temp.uid('Vännerna') AND user_id = pg_temp.uid('bertil');
UPDATE public.memberships SET status = 'left', left_at = now()
WHERE group_id = pg_temp.uid('Grannarna') AND user_id = pg_temp.uid('bertil');
UPDATE public.groups SET lifecycle_status = 'archived', archived_at = now(), archived_by = created_by
WHERE id = pg_temp.uid('Arkivet');

CREATE FUNCTION pg_temp.area(_label text, _place_id text, _mode text DEFAULT 'point', _type text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'label', _label, 'provider', 'geoapify', 'placeId', _place_id,
    'lat', 59.33, 'lng', 18.06, 'searchMode', _mode, 'resultType', _type
  ))
$$;

CREATE FUNCTION pg_temp.saved_areas()
RETURNS text[]
LANGUAGE sql
AS $$
  SELECT array_agg(label || ':' || search_mode ORDER BY sort_order)
  FROM public.group_search_areas WHERE group_id = pg_temp.uid('Vännerna')
$$;

-- Gruppens namn och beskrivning
SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  $$SELECT public.update_group_identity_v1(pg_temp.uid('Vännerna'), 'Bästa vännerna', NULL, 'Vi äter ute')$$,
  'P0001',
  'Endast ägare eller admin kan ändra gruppens uppgifter',
  'en vanlig medlem kan inte ändra gruppens namn eller beskrivning'
);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.update_group_identity_v1(pg_temp.uid('Arkivet'), 'Nya arkivet', NULL, NULL)$$,
  'P0001',
  'Gruppen är arkiverad och kan bara läsas',
  'en arkiverad grupp kan inte ändras'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  format('SELECT public.update_group_identity_v1(%L, %L, NULL, %L)',
         pg_temp.uid('Vännerna'), 'Vännerna', repeat('x', 161)),
  'P0001',
  'Gruppbeskrivningen får vara högst 160 tecken',
  'beskrivningen får vara högst 160 tecken'
);

SELECT public.update_group_identity_v1(pg_temp.uid('Vännerna'), '  Bästa vännerna ', '🍜', '  Vi äter ute  ');
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT jsonb_build_array(name, emoji, description) FROM public.groups WHERE id = pg_temp.uid('Vännerna')),
  '["Bästa vännerna", "🍜", "Vi äter ute"]'::jsonb,
  'admin kan ändra namn, emoji och beskrivning, och texten trimmas'
);

SELECT pg_temp.act_as('bertil');
SELECT public.update_group_identity_v1(pg_temp.uid('Vännerna'), 'Bästa vännerna', '🍜', '   ');
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT description FROM public.groups WHERE id = pg_temp.uid('Vännerna')),
  NULL,
  'en tom beskrivning tar bort beskrivningen'
);

-- En ny grupp kan få en beskrivning direkt.
SELECT pg_temp.act_as('david');
SELECT set_config(
  'test.new_group',
  public.create_group_with_owner_v3('Middagsklubben', NULL, ' Varannan fredag ', '[]'::jsonb, 1)::text,
  true
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT g.description || ':' || m.role
   FROM public.groups g
   JOIN public.memberships m ON m.group_id = g.id AND m.user_id = pg_temp.uid('david')
   WHERE g.id = current_setting('test.new_group')::uuid),
  'Varannan fredag:owner',
  'en ny grupp får beskrivning och skaparen blir ägare'
);

SELECT pg_temp.act_as('erik');
SELECT throws_ok(
  format('SELECT public.create_group_with_owner_v3(%L, NULL, %L, %L::jsonb, 1)',
         'För lång', repeat('x', 161), '[]'),
  'P0001',
  'Gruppbeskrivningen får vara högst 160 tecken',
  'en ny grupp kan inte få en för lång beskrivning'
);

-- Grupplistan
SELECT pg_temp.act_as('bertil');
SELECT is(
  jsonb_path_query_array(public.list_user_groups_v4b(), '$[*].name'),
  '["Bästa vännerna"]'::jsonb,
  'grupplistan visar bara användarens aktiva medlemskap'
);

SELECT is(
  (SELECT jsonb_build_object('preview', g -> 'memberPreviewNames', 'others', g -> 'otherMemberCount', 'role', g -> 'role')
   FROM jsonb_array_elements(public.list_user_groups_v4b()) AS g),
  '{"preview": ["anna", "cecilia"], "others": 3, "role": "admin"}'::jsonb,
  'förhandsvisningen visar högst två andra medlemmar och antalet övriga'
);

-- Sökområden sparas via replace_group_search_settings_checked, som också
-- avvisar ändringar mot en inaktuell lista.
CREATE FUNCTION pg_temp.save_areas_sql(_group text, _areas jsonb, _radius int, _expected_ids text[], _expected_radius int)
RETURNS text
LANGUAGE sql
AS $$
  SELECT format(
    'SELECT public.replace_group_search_settings_checked(%L, %L::jsonb, %s, %L::text[], %s)',
    pg_temp.uid(_group), _areas, _radius, _expected_ids, _expected_radius
  )
$$;

SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  pg_temp.save_areas_sql('Vännerna', jsonb_build_array(pg_temp.area('Södermalm', 'geo-sodermalm')), 2, '{}', 1),
  'P0001',
  'Endast ägare eller admin kan ändra sökområden',
  'en vanlig medlem kan inte ändra sökområdena'
);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  pg_temp.save_areas_sql('Arkivet', jsonb_build_array(pg_temp.area('Södermalm', 'geo-sodermalm')), 2, '{}', 1),
  'P0001',
  'Gruppen är arkiverad och kan bara läsas',
  'en arkiverad grupp kan inte få nya sökområden'
);

SELECT throws_ok(
  pg_temp.save_areas_sql('Vännerna', jsonb_build_array(pg_temp.area('Stockholms kommun', 'geo-sthlm-kommun')), 2, '{}', 1),
  'P0001',
  'Välj ett område med verifierad gräns eller en ort, stadsdel eller adress',
  'en ny kommun kan inte väljas som punkt'
);

SELECT throws_ok(
  pg_temp.save_areas_sql('Vännerna', jsonb_build_array(pg_temp.area('Sverige', 'geo-sverige', 'boundary', 'country')), 2, '{}', 1),
  'P0001',
  'Det valda området kan inte användas som geografisk gräns',
  'ett land kan inte användas som gräns'
);

SELECT lives_ok(
  pg_temp.save_areas_sql(
    'Vännerna',
    jsonb_build_array(
      pg_temp.area('Södermalm', 'geo-sodermalm'),
      pg_temp.area('Stockholms kommun', 'geo-sthlm-kommun', 'boundary', 'municipality')
    ),
    5, '{}', 1
  ),
  'ägaren kan spara en punkt och en kommun som verifierad gräns'
);

SELECT pg_temp.act_as('cecilia');
SELECT is(
  jsonb_path_query_array(
    public.get_group_app_state_v5o(pg_temp.uid('Vännerna')),
    '$.group.searchAreas[*].searchMode'
  ),
  '["point", "boundary"]'::jsonb,
  'gruppens läsmodell visar områdena i ordning och vilket som är en gräns'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  pg_temp.save_areas_sql('Vännerna', jsonb_build_array(pg_temp.area('Södermalm', 'geo-sodermalm')), 5, '{}', 1),
  'P0001',
  'Gruppens sökområden har ändrats. Ladda om och försök igen.',
  'en ändring mot en inaktuell lista avvisas'
);

-- Ett äldre brett punktområde får ligga kvar när listan sparas om.
SELECT pg_temp.act_as_admin();
UPDATE public.group_search_areas
SET label = 'Solna kommun', provider_place_id = 'geo-solna', search_mode = 'point', result_type = NULL
WHERE group_id = pg_temp.uid('Vännerna') AND provider_place_id = 'geo-sthlm-kommun';
SELECT pg_temp.act_as('bertil');
SELECT lives_ok(
  pg_temp.save_areas_sql(
    'Vännerna',
    jsonb_build_array(pg_temp.area('Solna kommun', 'geo-solna'), pg_temp.area('Södermalm', 'geo-sodermalm')),
    5, ARRAY['geo-sodermalm', 'geo-solna'], 5
  ),
  'ett befintligt brett punktområde får ligga kvar'
);

SELECT throws_ok(
  pg_temp.save_areas_sql(
    'Vännerna',
    jsonb_build_array(pg_temp.area('Södermalm', 'geo-sodermalm'), pg_temp.area('Södermalm', 'geo-sodermalm')),
    5, ARRAY['geo-solna', 'geo-sodermalm'], 5
  ),
  'P0001',
  'Samma sökområde kan bara läggas till en gång',
  'samma område kan inte sparas två gånger'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.saved_areas(),
  ARRAY['Solna kommun:point', 'Södermalm:point'],
  'ett nekat sparande lämnar de tidigare områdena orörda'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'public.replace_group_search_settings(uuid,jsonb,integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.search_area_label_is_broad(text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.search_area_label_is_broad(text)', 'EXECUTE'),
  'den okontrollerade sparfunktionen och hjälpfunktionen går inte att anropa från klienten'
);

SELECT * FROM finish();
ROLLBACK;
