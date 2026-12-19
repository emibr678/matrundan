-- #158: private helpers are called by trusted functions only.
WITH helpers(signature) AS (VALUES
 ('private.place_merge_eligible_v1(uuid,uuid,uuid,jsonb)'),
 ('private.place_merge_reports_pending_v1(uuid,uuid)')
), server_functions(signature) AS (VALUES
 ('public.review_place_merge_v1(uuid,uuid,uuid,uuid,jsonb)'),
 ('public.decide_place_merge_v1(uuid,uuid,uuid,uuid,jsonb,text,jsonb)')
), checks(name,ok) AS (
 SELECT 'place_merge_server:'||signature,coalesce((
   SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
     AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
     AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
     AND has_function_privilege('service_role',p.oid,'EXECUTE')
   FROM pg_proc p WHERE p.oid=to_regprocedure(signature)
 ),false) FROM server_functions
 UNION ALL
 SELECT 'place_merge_reviews:private',coalesce((
   SELECT c.relrowsecurity
     AND NOT has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')
     AND NOT has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
   FROM pg_class c WHERE c.oid=to_regclass('private.place_merge_reviews')
 ),false)
 UNION ALL
 SELECT 'place_merge_private:'||signature, COALESCE((
    SELECT NOT p.prosecdef AND p.provolatile='s'
       AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
       AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
       AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')
    FROM pg_proc p WHERE p.oid=to_regprocedure(signature)
 ),false) FROM helpers
 UNION ALL
 SELECT 'place_merge_dependencies:identity_lock',
   to_regprocedure('private.lock_place_identity_v1()') IS NOT NULL
 UNION ALL
 SELECT 'place_merge_dependencies:group_favorites',EXISTS(
   SELECT 1 FROM pg_constraint c
   WHERE c.conrelid='public.favorites'::regclass AND c.contype='p'
   AND (SELECT array_agg(attname::text ORDER BY attname)
     FROM pg_attribute WHERE attrelid=c.conrelid AND attnum=ANY(c.conkey))
     = ARRAY['group_id','place_id','user_id']
 )
)
SELECT name,ok FROM checks ORDER BY name;
