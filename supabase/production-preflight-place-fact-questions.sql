-- #590: ja- och nej-frågor om webbplats, öppettider och stängt för gott.
-- Endast läsning. Alla rader ska ha ok = true innan klienten publiceras.
WITH client_functions(signature) AS (VALUES
 ('public.get_group_place_practical_info_v3(uuid,uuid)'),
 ('public.list_group_closed_places_v1(uuid)'),
 ('public.update_group_place_practical_info_v4(uuid,uuid,text[],text,jsonb,timestamptz)'),
 ('public.update_group_place_practical_info_v5(uuid,uuid,text[],text,jsonb,timestamptz,boolean)'),
 ('public.begin_place_website_check_v1(uuid,uuid)'),
 ('public.answer_place_fact_question_v1(uuid,uuid,uuid,boolean)'),
 ('public.answer_place_hours_still_valid_v1(uuid,uuid,boolean)'),
 ('public.decline_place_location_v1(uuid,uuid,text)'),
 ('public.set_group_place_closed_v1(uuid,uuid,boolean)')
), private_functions(signature) AS (VALUES
 ('private.group_place_field_state_v1(uuid,uuid,text,uuid)'),
 ('private.withdraw_place_fact_v1(public.place_shared_facts)'),
 ('private.offer_place_fact_v1(uuid,uuid,text,text,jsonb,text)'),
 ('private.require_writable_group_place_v1(uuid,uuid)')
), checks(name,ok) AS (
 SELECT 'place_fact_questions:'||signature,coalesce((
   SELECT p.prosecdef
     AND has_function_privilege('authenticated',p.oid,'EXECUTE')
     AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
   FROM pg_proc p WHERE p.oid=to_regprocedure(signature)
 ),false) FROM client_functions
 UNION ALL
 SELECT 'place_fact_questions_private:'||signature,coalesce((
   SELECT NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
     AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
   FROM pg_proc p WHERE p.oid=to_regprocedure(signature)
 ),false) FROM private_functions
 UNION ALL
 SELECT 'place_fact_questions:answers-private',coalesce((
   SELECT c.relrowsecurity
     AND NOT has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')
     AND NOT has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
   FROM pg_class c WHERE c.oid=to_regclass('public.place_fact_answers')
 ),false)
 UNION ALL
 SELECT 'place_fact_questions:one-active-fact-per-field',NOT EXISTS(
   SELECT 1 FROM public.place_shared_facts WHERE superseded_at IS NULL
   GROUP BY place_id,field HAVING count(*)>1)
)
SELECT name,ok FROM checks ORDER BY name;
