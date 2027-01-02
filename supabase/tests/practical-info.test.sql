BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(33);

-- Praktisk information om ett ställe: webbplats, öppettider, egen symbol och
-- signaler om att stället kan ha stängt. Varje grupp äger sina egna uppgifter.
-- En webbplats som går att nå delas som gemensam uppgift, så att andra grupper
-- med samma ställe ser värdet, men aldrig vem som angav det eller i vilken
-- grupp. Klienten når inga av tabellerna direkt.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_user('erik');
SELECT pg_temp.create_user('frida');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Grannarna', 'cecilia');
SELECT pg_temp.create_group('Släkten', 'frida');
SELECT pg_temp.create_group('Arkivet', 'anna');
SELECT pg_temp.create_group('Kollegorna', 'david');
INSERT INTO public.memberships (group_id, user_id, role, status, left_at)
VALUES (pg_temp.uid('Vännerna'), pg_temp.uid('erik'), 'member', 'left', now());

SELECT pg_temp.create_place('Pizzerian', 'Vännerna');
SELECT pg_temp.create_place('Kaféet', 'Grannarna');
INSERT INTO public.group_places (group_id, place_id, added_by)
SELECT pg_temp.uid(g), pg_temp.uid('Pizzerian'), pg_temp.uid(owner)
FROM (VALUES ('Grannarna', 'cecilia'), ('Släkten', 'frida'), ('Arkivet', 'anna')) AS t(g, owner);
INSERT INTO public.group_places (group_id, place_id, added_by)
VALUES (pg_temp.uid('Vännerna'), pg_temp.uid('Kaféet'), pg_temp.uid('anna'));
INSERT INTO public.place_sources (place_id, provider, provider_place_id, status)
VALUES
  (pg_temp.uid('Pizzerian'), 'geoapify', 'geo-pizzerian', 'active'),
  (pg_temp.uid('Kaféet'), 'geoapify', 'geo-kafeet-gammal', 'superseded');
UPDATE public.groups SET lifecycle_status = 'archived', archived_at = now(), archived_by = created_by
WHERE id = pg_temp.uid('Arkivet');

-- Gruppens senaste version, som klienten skickar med vid sparande.
CREATE FUNCTION pg_temp.version(_group text, _place text)
RETURNS timestamptz
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT practical_info_updated_at FROM public.group_places
  WHERE group_id = pg_temp.uid(_group) AND place_id = pg_temp.uid(_place)
$$;

CREATE FUNCTION pg_temp.save_sql(_group text, _place text, _fields text[], _website text, _hours jsonb,
                                 _unreachable boolean DEFAULT false)
RETURNS text
LANGUAGE sql
AS $$
  SELECT format(
    'SELECT public.update_group_place_practical_info_v5(%L, %L, %L::text[], %L, %L::jsonb, %L::timestamptz, %L)',
    pg_temp.uid(_group), pg_temp.uid(_place), _fields, _website, _hours,
    pg_temp.version(_group, _place), _unreachable
  )
$$;

CREATE FUNCTION pg_temp.read(_group text, _place text)
RETURNS jsonb
LANGUAGE sql
AS $$ SELECT public.get_group_place_practical_info_v3(pg_temp.uid(_group), pg_temp.uid(_place)) $$;

-- Vem som får spara
SELECT pg_temp.act_as('david');
SELECT throws_ok(
  pg_temp.save_sql('Vännerna', 'Pizzerian', ARRAY['website'], 'https://pizzerian.example.com', NULL),
  'P0001', 'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem kan inte spara gruppens uppgifter'
);

SELECT pg_temp.act_as('erik');
SELECT throws_ok(
  pg_temp.save_sql('Vännerna', 'Pizzerian', ARRAY['website'], 'https://pizzerian.example.com', NULL),
  'P0001', 'Du är inte aktiv medlem i gruppen',
  'en tidigare medlem kan inte spara gruppens uppgifter'
);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  pg_temp.save_sql('Arkivet', 'Pizzerian', ARRAY['website'], 'https://pizzerian.example.com', NULL),
  'P0001', 'Gruppen är arkiverad och kan bara läsas',
  'en arkiverad grupp kan inte ändra uppgifter'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  format('SELECT public.update_group_place_practical_info_v5(%L, %L, ARRAY[''website''], %L, NULL, NULL, false)',
         pg_temp.uid('Vännerna'), pg_temp.uid('Ingenstans'), 'https://pizzerian.example.com'),
  'P0001', 'Matstället finns inte i gruppen',
  'ett ställe utanför gruppens lista kan inte ändras'
);

SELECT throws_ok(
  pg_temp.save_sql('Vännerna', 'Pizzerian', ARRAY['phone'], NULL, NULL),
  'P0001', 'Okänt fält att spara',
  'bara webbplats och öppettider kan sparas'
);

SELECT throws_ok(
  pg_temp.save_sql('Vännerna', 'Pizzerian', ARRAY['website'], 'inte en adress', NULL),
  'P0001', 'Ange en giltig webbplats',
  'en ogiltig webbplats avvisas'
);

SELECT throws_ok(
  pg_temp.save_sql('Vännerna', 'Pizzerian', ARRAY['opening_hours'], NULL, '{"days": "alltid"}'),
  'P0001', 'Öppettiderna har ett ogiltigt format',
  'öppettider i fel format avvisas'
);

-- Bertil sparar en webbplats som går att nå. Den blir gruppens uppgift och
-- delas med andra grupper som har samma ställe.
SELECT is(
  (public.update_group_place_practical_info_v5(
     pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), ARRAY['website'],
     'https://pizzerian.example.com', NULL, pg_temp.version('Vännerna', 'Pizzerian'), false
   ) ->> 'openingHours'),
  'unchanged',
  'ett fält som inte skickas lämnas orört'
);

SELECT throws_ok(
  format('SELECT public.update_group_place_practical_info_v5(%L, %L, ARRAY[''website''], %L, NULL, %L::timestamptz, false)',
         pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), 'https://annan.example.com', now() - interval '1 day'),
  'P0001',
  'Uppgifterna har just ändrats av någon annan i gruppen. Öppna dem igen och försök på nytt.',
  'en ändring mot en inaktuell version avvisas'
);

SELECT is(
  pg_temp.read('Vännerna', 'Pizzerian') ->> 'websiteOverride',
  'https://pizzerian.example.com',
  'gruppen ser sin egen webbplats'
);

SELECT pg_temp.act_as('cecilia');
SELECT is(
  pg_temp.read('Grannarna', 'Pizzerian') #>> '{sharedFacts,website,value}',
  'https://pizzerian.example.com',
  'en annan grupp med samma ställe ser den delade webbplatsen'
);

SELECT ok(
  position(pg_temp.uid('Vännerna')::text IN pg_temp.read('Grannarna', 'Pizzerian')::text) = 0
  AND position(pg_temp.uid('bertil')::text IN pg_temp.read('Grannarna', 'Pizzerian')::text) = 0
  AND position('bertil' IN pg_temp.read('Grannarna', 'Pizzerian')::text) = 0,
  'den delade uppgiften visar inte vem som angav den eller i vilken grupp'
);

SELECT throws_ok(
  $$SELECT pg_temp.read('Vännerna', 'Pizzerian')$$,
  'P0001', NULL,
  'en annan grupps uppgifter kan inte läsas'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT jsonb_build_object(
     'place', (SELECT website FROM public.places WHERE id = pg_temp.uid('Pizzerian')),
     'groups', (SELECT jsonb_agg(g.name ORDER BY g.name) FROM public.group_places gp
                JOIN public.groups g ON g.id = gp.group_id
                WHERE gp.place_id = pg_temp.uid('Pizzerian') AND gp.website_override IS NOT NULL))),
  '{"place": null, "groups": ["Vännerna"]}'::jsonb,
  'uppgiften sparas bara i gruppen och skriver inte över det kanoniska stället'
);

-- Historik
SELECT pg_temp.act_as('anna');
SELECT is(
  jsonb_path_query_array(
    public.list_group_place_practical_info_history_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), 5),
    '$[*].changedByName'
  ),
  '["bertil"]'::jsonb,
  'gruppens historik visar vem i gruppen som ändrade'
);

SELECT pg_temp.act_as('cecilia');
SELECT is(
  public.list_group_place_practical_info_history_v1(pg_temp.uid('Grannarna'), pg_temp.uid('Pizzerian'), 5),
  '[]'::jsonb,
  'en annan grupp ser inte historiken'
);

SELECT throws_ok(
  format('SELECT public.list_group_place_practical_info_history_v1(%L, %L, 5)',
         pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian')),
  'P0001', 'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem kan inte läsa historiken'
);

-- En webbplats som inte går att nå sparas bara i gruppen.
SELECT pg_temp.act_as('bertil');
SELECT is(
  (public.update_group_place_practical_info_v5(
     pg_temp.uid('Vännerna'), pg_temp.uid('Kaféet'), ARRAY['website'],
     'https://kafeet.example.com', NULL, pg_temp.version('Vännerna', 'Kaféet'), true
   ) ->> 'website'),
  'local',
  'en webbplats som inte går att nå sparas bara i gruppen'
);

SELECT pg_temp.act_as('cecilia');
SELECT is(
  pg_temp.read('Grannarna', 'Kaféet') #> '{sharedFacts,website}',
  'null'::jsonb,
  'en annan grupp ser inte en webbplats som bara sparats lokalt'
);

-- Grannarna tar bort webbplatsen hos sig. Vännerna behåller sin.
SELECT lives_ok(
  pg_temp.save_sql('Grannarna', 'Pizzerian', ARRAY['website'], NULL, NULL),
  'en grupp kan ta bort en delad webbplats hos sig'
);
SELECT is(
  pg_temp.read('Grannarna', 'Pizzerian') #> '{sharedFacts,website}',
  'null'::jsonb,
  'den borttagna webbplatsen visas inte längre i gruppen'
);
SELECT pg_temp.act_as('anna');
SELECT is(
  pg_temp.read('Vännerna', 'Pizzerian') ->> 'websiteOverride',
  'https://pizzerian.example.com',
  'en annan grupps borttagning påverkar inte den egna uppgiften'
);

-- Källkontext för att hämta uppgifter från Geoapify
SELECT is(
  public.get_place_external_info_context_v4(pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian')) ->> 'providerPlaceId',
  'geo-pizzerian',
  'en medlem får ställets aktiva Geoapify-källa'
);
SELECT throws_ok(
  format('SELECT public.get_place_external_info_context_v4(%L, %L)', pg_temp.uid('Vännerna'), pg_temp.uid('Kaféet')),
  'P0001', 'Matstället saknar en aktiv Geoapify-källa',
  'ett ställe vars källa har ersatts ger ingen källkontext'
);
SELECT pg_temp.act_as('david');
SELECT throws_ok(
  format('SELECT public.get_place_external_info_context_v4(%L, %L)', pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian')),
  'P0001', 'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem får ingen källkontext'
);

-- Egen symbol
SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  format('SELECT public.update_group_place_metadata_v2(%L, %L, NULL, NULL, %L)',
         pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), '🦄'),
  'P0001', 'Ogiltig symbol',
  'bara symboler ur den kuraterade listan kan väljas'
);
-- Värdena som appen erbjuder eller kan ha sparat tidigare. Samma lista finns i
-- `place-symbol.test.ts`.
CREATE FUNCTION pg_temp.accepted_symbols(_symbols text[])
RETURNS text[]
LANGUAGE plpgsql
AS $$
DECLARE
  _symbol text;
  _accepted text[] := '{}';
BEGIN
  FOREACH _symbol IN ARRAY _symbols LOOP
    PERFORM public.update_group_place_metadata_v2(
      pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), NULL, NULL, _symbol
    );
    _accepted := _accepted || (jsonb_path_query_first(
      public.get_group_app_state_v5o(pg_temp.uid('Vännerna')),
      '$.places[*] ? (@.name == "Pizzerian") .symbolOverride'
    ) #>> '{}');
  END LOOP;
  RETURN _accepted;
END;
$$;
CREATE FUNCTION pg_temp.all_symbols()
RETURNS text[]
LANGUAGE sql
AS $$
  SELECT ARRAY[
    '🍽️','🍕','🍣','🍜','🍛','🍝','🍔','🌮','🥙','🧆','🥟','🥗','🥘',
    '🍲','🍤','🐟','🥩','🌭','🥐','🍞','☕','🍰','🍦','🌿','🔥','🫒',
    'thai','vietnamesiskt','koreanskt','japanskt','asiatiskt','mellanostern',
    'persiskt','grekiskt','spanskt','husman','pub'
  ];
$$;
SELECT is(
  pg_temp.accepted_symbols(pg_temp.all_symbols()),
  pg_temp.all_symbols(),
  'alla äldre och nya symboler kan sparas'
);
SELECT public.update_group_place_metadata_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'), NULL, NULL, '🍕');
SELECT is(
  jsonb_path_query_array(
    public.get_group_app_state_v5o(pg_temp.uid('Vännerna')),
    '$.places[*] ? (@.name == "Pizzerian") .symbolOverride'
  ),
  '["🍕"]'::jsonb,
  'gruppens läsmodell visar den valda symbolen'
);
SELECT pg_temp.act_as('cecilia');
SELECT is(
  jsonb_path_query_array(
    public.get_group_app_state_v5o(pg_temp.uid('Grannarna')),
    '$.places[*] ? (@.name == "Pizzerian") .symbolOverride'
  ),
  '[null]'::jsonb,
  'symbolen gäller bara i gruppen som valde den'
);

-- Signaler om att ett ställe kan ha stängt räknas bara från andra grupper.
SELECT public.confirm_place_data_signal_v1(
  pg_temp.uid('Grannarna'), pg_temp.uid('Pizzerian'), NULL, NULL, 'closed_permanently'
);
CREATE FUNCTION pg_temp.closure(_group text)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT public.get_place_data_signals_v1(
    pg_temp.uid(_group),
    -- Testets id:n är inte RFC-formade UUID, så målet anges via källan.
    jsonb_build_array(jsonb_build_object(
      'key', 'k', 'provider', 'geoapify', 'providerPlaceId', 'geo-pizzerian', 'hasWebsite', true
    ))
  ) -> 0
$$;
SELECT is(
  pg_temp.closure('Grannarna') ->> 'closureStatus',
  'none',
  'gruppens egen bekräftelse räknas inte i dess egen signal'
);
SELECT pg_temp.act_as('anna');
SELECT is(
  pg_temp.closure('Vännerna'),
  '{"key": "k", "closureStatus": "unverified", "limitedInformation": false, "recentlyConfirmedOpen": false}'::jsonb,
  'en annan grupps bekräftelse ger en neutral signal utan grupp, person eller antal'
);
SELECT pg_temp.act_as('frida');
SELECT public.confirm_place_data_signal_v1(
  pg_temp.uid('Släkten'), pg_temp.uid('Pizzerian'), NULL, NULL, 'closed_permanently'
);
SELECT pg_temp.act_as('anna');
SELECT is(
  pg_temp.closure('Vännerna') ->> 'closureStatus',
  'reviewed',
  'två andra grupper ger en stark signal'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  ARRAY[
    pg_temp.client_table_privileges('public.place_shared_facts'),
    pg_temp.client_table_privileges('public.place_external_info_snapshots'),
    pg_temp.client_table_privileges('public.group_place_practical_info_history'),
    pg_temp.client_table_privileges('public.place_data_signal_confirmations'),
    pg_temp.client_table_privileges('public.place_fact_answers')
  ],
  ARRAY[ARRAY[]::text[], ARRAY[]::text[], ARRAY[]::text[], ARRAY[]::text[], ARRAY[]::text[]],
  'klienten når inte tabellerna för praktisk information direkt'
);

SELECT * FROM finish();
ROLLBACK;
