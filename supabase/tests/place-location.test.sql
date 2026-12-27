BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(10);

-- Ny adress och position från kartdata. Servern hämtar och verifierar
-- kartdatan och anropar sedan apply_place_external_location_v1 med
-- serverrollen. Databasen avgör ändå själv vem som får använda den: bara
-- gruppens ägare och administratörer, för ett aktivt ställe i en aktiv grupp,
-- med gruppens egen kartkälla och nyss hämtad kartdata.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_group('Grannarna', 'anna');
SELECT pg_temp.create_group('Arkivet', 'anna');
SELECT pg_temp.create_place('Kaféet', 'Vännerna');
SELECT pg_temp.create_place('Grannkaféet', 'Grannarna');
SELECT pg_temp.create_place('Arkivkaféet', 'Arkivet');
SELECT pg_temp.create_place('Gamla Torget', 'Vännerna');
INSERT INTO public.place_sources (place_id, provider, provider_place_id)
VALUES (pg_temp.uid('Kaféet'), 'geoapify', 'geo-kafeet'),
       (pg_temp.uid('Grannkaféet'), 'geoapify', 'geo-grannkafeet'),
       (pg_temp.uid('Arkivkaféet'), 'geoapify', 'geo-arkivkafeet'),
       (pg_temp.uid('Gamla Torget'), 'geoapify', 'geo-gamla-torget');
UPDATE public.groups
SET lifecycle_status = 'archived', archived_at = now(), archived_by = created_by
WHERE id = pg_temp.uid('Arkivet');

-- Anropet med alla förutsättningar uppfyllda; varje negativt fall ändrar en sak.
CREATE FUNCTION pg_temp.apply_location(
  _actor text,
  _group text,
  _place text,
  _provider_place_id text,
  _address text DEFAULT 'Storgatan 12',
  _fetched_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT public.apply_place_external_location_v1(
    pg_temp.uid(_actor), pg_temp.uid(_group), pg_temp.uid(_place), _provider_place_id,
    _address, 'Centrum', 'Nyköping', 58.75, 17.01, NULL, NULL, _fetched_at
  );
$$;

SELECT ok(
  NOT has_function_privilege(
    'authenticated',
    'public.apply_place_external_location_v1(uuid,uuid,uuid,text,text,text,text,double precision,double precision,text,text,timestamptz)',
    'EXECUTE'
  ),
  'bara servern kan använda ny kartdata, inte en inloggad klient'
);

SELECT throws_ok(
  $$SELECT pg_temp.apply_location('bertil', 'Vännerna', 'Kaféet', 'geo-kafeet')$$,
  'P0001',
  'Endast gruppens ägare och administratörer kan använda ny kartdata',
  'en vanlig medlem får inte ändra ställets adress'
);

SELECT throws_ok(
  $$SELECT pg_temp.apply_location('anna', 'Vännerna', 'Kaféet', 'geo-annat')$$,
  'P0001',
  'Matställets externa källa kunde inte verifieras',
  'kartdata från en annan källa än ställets egen används inte'
);

SELECT throws_ok(
  $$SELECT pg_temp.apply_location('anna', 'Vännerna', 'Grannkaféet', 'geo-grannkafeet')$$,
  'P0001',
  'Matställets externa källa kunde inte verifieras',
  'ett ställe som inte finns i gruppen kan inte ändras därifrån'
);

SELECT throws_ok(
  $$SELECT pg_temp.apply_location('anna', 'Arkivet', 'Arkivkaféet', 'geo-arkivkafeet')$$,
  'P0001',
  'Gruppen är arkiverad och kan bara läsas',
  'en arkiverad grupp kan inte ändra ställets adress'
);

SELECT throws_ok(
  $$SELECT pg_temp.apply_location('anna', 'Vännerna', 'Kaféet', 'geo-kafeet', 'Storgatan 12', now() - interval '11 minutes')$$,
  'P0001',
  'Kartdatan måste hämtas på nytt före uppdateringen',
  'kartdata som hämtades för länge sedan används inte'
);

SELECT throws_ok(
  $$SELECT pg_temp.apply_location('anna', 'Vännerna', 'Gamla Torget', 'geo-gamla-torget', 'gamla  torget')$$,
  'P0001',
  'Kartdatan innehåller ställets namn i stället för en adress',
  'ställets namn godtas inte som adress'
);

SELECT is(
  (SELECT jsonb_agg(jsonb_build_array(address, city, lat, lng)) FROM public.places
   WHERE id IN (pg_temp.uid('Kaféet'), pg_temp.uid('Grannkaféet'), pg_temp.uid('Arkivkaféet'), pg_temp.uid('Gamla Torget'))),
  '[["Testgatan 1", "Teststad", null, null], ["Testgatan 1", "Teststad", null, null], ["Testgatan 1", "Teststad", null, null], ["Testgatan 1", "Teststad", null, null]]'::jsonb,
  'nekade försök ändrar ingenting'
);

SELECT lives_ok(
  $$SELECT pg_temp.apply_location('anna', 'Vännerna', 'Kaféet', 'geo-kafeet')$$,
  'gruppens ägare kan använda ny kartdata'
);

SELECT is(
  (SELECT jsonb_build_array(address, area, city, lat, lng) FROM public.places WHERE id = pg_temp.uid('Kaféet')),
  '["Storgatan 12", "Centrum", "Nyköping", 58.75, 17.01]'::jsonb,
  'ställets adress och position uppdateras'
);

SELECT * FROM finish();
ROLLBACK;
