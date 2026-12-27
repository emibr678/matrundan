BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(4);

-- Katalogkontroll över alla funktioner som körs med ägarens rättigheter i de
-- scheman som migrationerna äger. Den prövar databasens nuvarande tillstånd,
-- oavsett i vilken migration en funktion senast definierades. Funktioner som
-- tillhör extensions räknas inte.
CREATE TEMP VIEW app_security_definer AS
SELECT
  p.oid,
  n.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')'
    AS signature,
  p.proconfig,
  p.proacl,
  p.proowner
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE p.prosecdef
  AND n.nspname IN ('public', 'private', 'osm_search_api', 'osm_staging')
  AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_depend d
    WHERE d.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass
      AND d.objid = p.oid
      AND d.deptype = 'e'
  );

-- Skyddar mot att kontrollerna nedan passerar för att urvalet är tomt.
SELECT cmp_ok(
  (SELECT count(*) FROM app_security_definer)::integer,
  '>',
  100,
  'katalogen hittar appens SECURITY DEFINER-funktioner'
);

-- Sökvägen är fast när den är uttryckligt satt, saknar "$user" och bara
-- innehåller scheman som finns och där klientrollerna inte kan skapa objekt.
-- En tom sökväg (search_path="") är fast. pg_catalog är tillåtet, och pg_temp
-- bara sist, där det skyddar mot att temporära objekt skuggar appens.
CREATE TEMP VIEW app_security_definer_path AS
SELECT
  function_row.signature,
  (
    SELECT substr(setting, length('search_path=') + 1)
    FROM unnest(coalesce(function_row.proconfig, '{}'::text[])) AS setting
    WHERE split_part(setting, '=', 1) = 'search_path'
  ) AS search_path
FROM app_security_definer function_row;

SELECT is(
  ARRAY(
    SELECT signature
    FROM app_security_definer_path
    WHERE search_path IS NULL
      OR EXISTS (
        SELECT 1
        FROM unnest(string_to_array(search_path, ',')) WITH ORDINALITY AS raw_entry(value, position),
          LATERAL (SELECT btrim(btrim(raw_entry.value), '"') AS schema_name) AS entry
        WHERE entry.schema_name NOT IN ('', 'pg_catalog')
          AND NOT (
            entry.schema_name = 'pg_temp'
            AND raw_entry.position = cardinality(string_to_array(search_path, ','))
          )
          AND (
            entry.schema_name IN ('$user', 'pg_temp')
            OR to_regnamespace(quote_ident(entry.schema_name)) IS NULL
            OR has_schema_privilege('anon', entry.schema_name, 'CREATE')
            OR has_schema_privilege('authenticated', entry.schema_name, 'CREATE')
          )
      )
    ORDER BY signature
  ),
  ARRAY[]::text[],
  'alla SECURITY DEFINER-funktioner har fast search_path'
);

SELECT is(
  ARRAY(
    SELECT signature
    FROM app_security_definer,
      aclexplode(coalesce(proacl, acldefault('f', proowner))) AS grant_entry
    WHERE grant_entry.grantee = 0
      AND grant_entry.privilege_type = 'EXECUTE'
    ORDER BY signature
  ),
  ARRAY[]::text[],
  'ingen SECURITY DEFINER-funktion kan köras via PUBLIC'
);

-- Uttryckliga undantag för anon, angivna med schema, namn och argumenttyper.
-- Varje rad kräver ett skäl:
-- get_invitation_preview: visar en inbjudan via hemlig token före inloggning.
SELECT is(
  ARRAY(
    SELECT oid::regprocedure::text
    FROM app_security_definer
    WHERE has_function_privilege('anon', oid, 'EXECUTE')
    ORDER BY 1
  ),
  ARRAY(
    SELECT coalesce(to_regprocedure(allowed)::text, 'saknas: ' || allowed)
    FROM unnest(ARRAY[
      'public.get_invitation_preview(text)'
    ]) AS allowed
    ORDER BY 1
  ),
  'bara uttryckligt godkända SECURITY DEFINER-funktioner kan köras av anon'
);

SELECT * FROM finish();

ROLLBACK;
