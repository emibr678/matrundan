-- #158: private helpers are called by trusted functions only.
WITH helpers(signature) AS (VALUES
 ('private.place_merge_eligible_v1(uuid,uuid,uuid,jsonb)'),
 ('private.place_merge_reports_pending_v1(uuid,uuid)')
), server_functions(signature) AS (VALUES
 ('public.place_merge_source_v1(uuid,uuid,uuid,uuid,uuid)'),
 ('public.review_place_merge_v1(uuid,uuid,uuid,uuid,jsonb)'),
 ('public.complete_place_merge_v1(uuid,uuid,uuid,uuid,jsonb)'),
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
 SELECT 'place_merge_private:'||c.relname, c.relrowsecurity
   AND NOT has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')
   AND NOT has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
 FROM pg_class c WHERE c.relnamespace='private'::regnamespace
   AND c.relname IN ('place_merge_history','place_merges','place_merge_visit_pairs','place_merge_writes','place_merge_generation')
 UNION ALL
 SELECT 'place_merge_identity:references',count(*)=16 AND bool_and(EXISTS(
    SELECT 1 FROM pg_trigger tr WHERE tr.tgrelid=c.conrelid AND tr.tgname='place_merge_current'
      AND tr.tgenabled='O' AND tr.tgfoid='private.reject_retired_place_v1()'::regprocedure))
 FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
 WHERE c.contype='f' AND t.relnamespace='public'::regnamespace
   AND c.confrelid IN ('public.places'::regclass,'public.group_places'::regclass)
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
