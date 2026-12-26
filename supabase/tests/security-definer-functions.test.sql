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

SELECT is(
  ARRAY(
    SELECT signature
    FROM app_security_definer
    WHERE NOT EXISTS (
      SELECT 1
      FROM unnest(coalesce(proconfig, '{}'::text[])) AS setting
      WHERE setting LIKE 'search_path=%'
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

-- Uttryckliga undantag för anon. Varje rad kräver ett skäl:
-- get_invitation_preview: visar en inbjudan via hemlig token före inloggning.
SELECT is(
  ARRAY(
    SELECT signature
    FROM app_security_definer
    WHERE has_function_privilege('anon', oid, 'EXECUTE')
    ORDER BY signature
  ),
  ARRAY['public.get_invitation_preview(_token text)']::text[],
  'bara uttryckligt godkända SECURITY DEFINER-funktioner kan köras av anon'
);

SELECT * FROM finish();

ROLLBACK;
