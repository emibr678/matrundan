-- Disposable local prototype for Issue #158. NOT a migration or merge API.
-- Apply to a migration-built database; every object and fixture rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(40);

INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('15800000-0000-4000-8000-000000000001','merge-prototype@example.invalid','{}'),
 ('15800000-0000-4000-8000-000000000002','merge-member@example.invalid','{}');
INSERT INTO public.groups(id,name,created_by) VALUES
 ('15810000-0000-4000-8000-000000000001','Active prototype','15800000-0000-4000-8000-000000000001'),
 ('15810000-0000-4000-8000-000000000002','Archived prototype','15800000-0000-4000-8000-000000000001');
INSERT INTO public.memberships(group_id,user_id,role,status) VALUES
 ('15810000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001','owner','active'),
 ('15810000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000002','member','active'),
 ('15810000-0000-4000-8000-000000000002','15800000-0000-4000-8000-000000000001','owner','active');
INSERT INTO public.places(id,name,category,address,city,lat,lng,added_by) VALUES
 ('15820000-0000-4000-8000-000000000001','Mergecafé','café','Testgatan 1','Teststad',59,18,'15800000-0000-4000-8000-000000000001'),
 ('15820000-0000-4000-8000-000000000002','Mergecafé','café','Testgatan 1','Teststad',59,18,'15800000-0000-4000-8000-000000000001');
INSERT INTO public.group_places(group_id,place_id,added_by,notes,occasions) VALUES
 ('15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001','Active note',ARRAY['avslappnat']),
 ('15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000002','15800000-0000-4000-8000-000000000001','Active note',ARRAY['avslappnat']),
 ('15810000-0000-4000-8000-000000000002','15820000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001','Archived private note',ARRAY['middag']);
INSERT INTO public.visits(id,place_id,visited_on,meal_type,created_by) VALUES
 ('15830000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','2026-09-01','fika','15800000-0000-4000-8000-000000000001'),
 ('15830000-0000-4000-8000-000000000002','15820000-0000-4000-8000-000000000002','2026-09-01','fika','15800000-0000-4000-8000-000000000001');
INSERT INTO public.visit_group_links(visit_id,group_id,link_type,linked_by) VALUES
 ('15830000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000001','original','15800000-0000-4000-8000-000000000001'),
 ('15830000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000002','shared','15800000-0000-4000-8000-000000000001'),
 ('15830000-0000-4000-8000-000000000002','15810000-0000-4000-8000-000000000001','original','15800000-0000-4000-8000-000000000001');
INSERT INTO public.visit_participants(visit_id,user_id) SELECT id,created_by FROM public.visits WHERE id::text LIKE '15830000%';
INSERT INTO public.reviews(id,visit_id,user_id,overall,taste,value,service,atmosphere,review_model,comment) VALUES
 ('15840000-0000-4000-8000-000000000001','15830000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001',4,5,4,3,4,'food_v1_atmosphere','Preserve this review');
INSERT INTO public.visit_media(id,visit_id,group_id,uploaded_by,storage_path,mime_type,byte_size,width,height) VALUES
 ('15870000-0000-4000-8000-000000000001','15830000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001','prototype/158/photo.jpg','image/jpeg',1000,100,100);
INSERT INTO public.visit_media_group_visibility(media_id,visit_id,group_id,granted_by) VALUES
 ('15870000-0000-4000-8000-000000000001','15830000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000002','15800000-0000-4000-8000-000000000001');
INSERT INTO public.activity(id,group_id,kind,actor_id,place_id,visit_id,payload) VALUES
 ('15880000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000001','prototype','15800000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','15830000-0000-4000-8000-000000000001','{}');
INSERT INTO public.favorites(user_id,place_id,group_id) VALUES
 ('15800000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000001'),
 ('15800000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000002','15810000-0000-4000-8000-000000000001'),
 ('15800000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000002');
INSERT INTO public.next_stop_place_proposals(id,group_id,place_id,proposed_by,created_at) VALUES
 ('15850000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001','2026-09-01'),
 ('15850000-0000-4000-8000-000000000002','15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000002','15800000-0000-4000-8000-000000000001','2026-09-02');
INSERT INTO public.next_stop_place_supports(proposal_id,member_id) VALUES
 ('15850000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001'),
 ('15850000-0000-4000-8000-000000000002','15800000-0000-4000-8000-000000000001');
INSERT INTO public.group_next_place(group_id,place_id,selected_by) VALUES
 ('15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001');
INSERT INTO public.next_stop_date_proposals(id,group_id,place_id,proposed_date,created_by) VALUES
 ('15860000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','2026-10-20','15800000-0000-4000-8000-000000000001');
-- archiving a place via the real RPC leaves its existing favorite in place.
SELECT set_config('request.jwt.claim.sub','15800000-0000-4000-8000-000000000001',true);
SELECT public.archive_group_place('15810000-0000-4000-8000-000000000002','15820000-0000-4000-8000-000000000001');
SELECT set_config('request.jwt.claim.sub','',true);
UPDATE public.groups SET lifecycle_status='archived',archived_at=now(),archived_by=created_by WHERE id='15810000-0000-4000-8000-000000000002';

CREATE TEMP TABLE prototype_originals AS SELECT 'review' AS kind,to_jsonb(r) AS row FROM public.reviews r WHERE id::text LIKE '15840000%'
 UNION ALL SELECT 'participant',to_jsonb(p) FROM public.visit_participants p WHERE visit_id::text LIKE '15830000%'
 UNION ALL SELECT 'link',to_jsonb(l) FROM public.visit_group_links l WHERE visit_id::text LIKE '15830000%'
 UNION ALL SELECT 'media',to_jsonb(m) FROM public.visit_media m WHERE id::text LIKE '15870000%'
 UNION ALL SELECT 'visibility',to_jsonb(m) FROM public.visit_media_group_visibility m WHERE media_id::text LIKE '15870000%'
 UNION ALL SELECT 'activity',to_jsonb(a) FROM public.activity a WHERE id::text LIKE '15880000%'
 UNION ALL SELECT 'visit',to_jsonb(v) FROM public.visits v WHERE id::text LIKE '15830000%'
 UNION ALL SELECT 'plan',to_jsonb(p) FROM public.next_stop_plans p WHERE group_id::text LIKE '15810000%';
CREATE FUNCTION pg_temp.verified_fixture() RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('name','Mergecafé','city','Teststad','address','Testgatan 1',
 'externalId','test-external','category','café','lat',59,'lng',18,
 'osmType','node','osmId','158','fetchedAt',now());
$$;
SELECT private.attach_verified_place_source_v1('15820000-0000-4000-8000-000000000002',pg_temp.verified_fixture());
INSERT INTO public.place_improvement_candidates(group_id,place_id,status,created_by) VALUES
 ('15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','needs_osm','15800000-0000-4000-8000-000000000001');
-- A third group has only B. Its older observation by the same member
-- must remain in that group's protected history without granting an A link.
INSERT INTO public.groups(id,name,created_by) VALUES
 ('15810000-0000-4000-8000-000000000003','B only','15800000-0000-4000-8000-000000000001');
INSERT INTO public.memberships(group_id,user_id,role,status) VALUES
 ('15810000-0000-4000-8000-000000000003','15800000-0000-4000-8000-000000000001','owner','active');
INSERT INTO public.group_places(group_id,place_id,added_by) VALUES
 ('15810000-0000-4000-8000-000000000003','15820000-0000-4000-8000-000000000002','15800000-0000-4000-8000-000000000001');
INSERT INTO public.place_data_signal_confirmations(group_id,place_id,user_id,verdict,created_at,updated_at) VALUES
 ('15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001','appears_open','2026-09-02','2026-09-02'),
 ('15810000-0000-4000-8000-000000000003','15820000-0000-4000-8000-000000000002','15800000-0000-4000-8000-000000000001','closed_permanently','2026-09-01','2026-09-01');
SELECT set_config('request.jwt.claim.sub','15800000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT is(public.place_merge_options_v1('15810000-0000-4000-8000-000000000001',ARRAY['15820000-0000-4000-8000-000000000001'::uuid])->0->>'externalPlaceId','15820000-0000-4000-8000-000000000002','own manual place has one option');
SELECT is(public.place_merge_options_v1('15810000-0000-4000-8000-000000000003',ARRAY['15820000-0000-4000-8000-000000000001'::uuid]),'[]'::jsonb,'guessing A does not give a B-only group a match');
SELECT ok(NOT has_function_privilege('authenticated','public.place_merge_source_v1(uuid,uuid,uuid,uuid,uuid)','EXECUTE'),'lookup is server only');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT is(public.place_merge_source_v1('15800000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000002')->>'providerPlaceId','test-external','server gets stored source');
SELECT is(public.place_merge_source_v1('15800000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000003','15820000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000002'),NULL::jsonb,'no source for B-only group');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
CREATE TEMP TABLE proposal AS SELECT public.review_place_merge_v1(
 '15800000-0000-4000-8000-000000000001','15810000-0000-4000-8000-000000000001',
 '15820000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000002',pg_temp.verified_fixture()) AS card;
CREATE FUNCTION pg_temp.complete158() RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.complete_place_merge_v1('15800000-0000-4000-8000-000000000001',
 '15810000-0000-4000-8000-000000000001',(card->>'reviewId')::uuid,(card->>'version')::uuid,
 pg_temp.verified_fixture()) FROM proposal;
$$;
SELECT is(pg_temp.complete158()->>'status','stale','suggestion cannot merge');
SELECT public.decide_place_merge_v1('15800000-0000-4000-8000-000000000001',
 '15810000-0000-4000-8000-000000000001',(card->>'reviewId')::uuid,(card->>'version')::uuid,
 pg_temp.verified_fixture(),'confirm','{}') FROM proposal;
-- End of the real two-session fixture.
SELECT is(pg_temp.complete158()->>'status','merged','actual service transaction succeeds');
SELECT is(pg_temp.complete158()->>'status','already_merged','idempotent retry');
SELECT ok(NOT has_function_privilege('authenticated','public.complete_place_merge_v1(uuid,uuid,uuid,uuid,jsonb)','EXECUTE'),'no direct merge');
SELECT is((SELECT count(*) FROM public.group_places WHERE place_id='15820000-0000-4000-8000-000000000001'),0::bigint,'retired row absent from all lists');
SELECT is((SELECT original#>>'{signals,0,verdict}' FROM private.place_merge_history
 WHERE group_id='15810000-0000-4000-8000-000000000003'),'closed_permanently','B-only group retains its original vote');
SELECT is((SELECT count(*) FROM public.place_data_signal_confirmations WHERE place_id='15820000-0000-4000-8000-000000000002'
 AND verdict='appears_open'),1::bigint,'latest neutral vote survives');
SELECT is((SELECT count(*) FROM private.place_merge_history WHERE original->'relations' @> '[{"place_id":"15820000-0000-4000-8000-000000000001"}]' AND manual_id='15820000-0000-4000-8000-000000000001'),2::bigint,'private evidence per group');
SELECT ok(NOT EXISTS(SELECT 1 FROM private.place_merge_writes),'no reusable capability');
SELECT is((SELECT count(*) FROM public.visits WHERE id::text LIKE '15830000%' AND place_id='15820000-0000-4000-8000-000000000002'),2::bigint,'two real same-day visits retain separate IDs');
SELECT is((SELECT to_jsonb(r) FROM public.reviews r WHERE id='15840000-0000-4000-8000-000000000001'),(SELECT row FROM prototype_originals WHERE kind='review'),'review remains exactly unchanged');
SELECT ok(NOT EXISTS(SELECT row FROM prototype_originals WHERE kind='participant' EXCEPT SELECT to_jsonb(p) FROM public.visit_participants p),'participants remain unchanged');
SELECT ok(NOT EXISTS(SELECT row FROM prototype_originals WHERE kind='link' EXCEPT SELECT to_jsonb(l) FROM public.visit_group_links l),'sharing and source-group links remain unchanged');
SELECT is((SELECT status FROM public.next_stop_date_proposals WHERE id='15860000-0000-4000-8000-000000000001'),'active','planned date is not cancelled');
SELECT ok(NOT EXISTS(SELECT row FROM prototype_originals WHERE kind='plan' EXCEPT SELECT to_jsonb(p) FROM public.next_stop_plans p),'queue plan/date/revision remain exactly unchanged');
SELECT is((SELECT created_at::date FROM public.next_stop_place_proposals WHERE id='15850000-0000-4000-8000-000000000001'),'2026-09-01'::date,'queue retains earliest position');
SELECT is((SELECT count(*) FROM public.next_stop_place_supports WHERE proposal_id='15850000-0000-4000-8000-000000000001'),1::bigint,'overlapping support is counted once');
SELECT is((SELECT count(*) FROM public.places WHERE id::text LIKE '15820000%'),2::bigint,'prototype does not cascade-delete original place');
SELECT ok(NOT EXISTS(SELECT row FROM prototype_originals WHERE kind='media' EXCEPT SELECT to_jsonb(m) FROM public.visit_media m),'media ID, ownership and storage path remain unchanged');
SELECT ok(NOT EXISTS(SELECT row FROM prototype_originals WHERE kind='visibility' EXCEPT SELECT to_jsonb(m) FROM public.visit_media_group_visibility m),'photo delivery tokens and explicit group visibility remain unchanged');
SELECT ok(NOT EXISTS(SELECT row FROM prototype_originals WHERE kind='activity' EXCEPT SELECT to_jsonb(a) FROM public.activity a),'immutable activities retain historical place and visit IDs');
SELECT ok(NOT EXISTS(SELECT row-'place_id' FROM prototype_originals WHERE kind='visit' EXCEPT SELECT to_jsonb(v)-'place_id' FROM public.visits v),'visit timestamps and all non-identity fields remain unchanged');
SELECT set_config('request.jwt.claim.sub','15800000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.update_visit_v1('15810000-0000-4000-8000-000000000001',
 '15830000-0000-4000-8000-000000000001','2026-09-01','fika',
 ARRAY['15800000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000002']::uuid[])$$,
 'registrar can correct participants on a preserved pair');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.visit_participants WHERE visit_id='15830000-0000-4000-8000-000000000001'),
 2::bigint,'participant correction persisted on first visit');
SELECT is((SELECT count(*) FROM public.visit_participants WHERE visit_id='15830000-0000-4000-8000-000000000002'),
 1::bigint,'second visit participation unchanged');
INSERT INTO public.visits(id,place_id,visited_on,meal_type,created_by) VALUES
 ('15830000-0000-4000-8000-000000000003','15820000-0000-4000-8000-000000000002','2026-09-02','fika','15800000-0000-4000-8000-000000000001');
INSERT INTO public.visit_group_links(visit_id,group_id,link_type,linked_by) VALUES
 ('15830000-0000-4000-8000-000000000003','15810000-0000-4000-8000-000000000001','original','15800000-0000-4000-8000-000000000001');
INSERT INTO public.visit_participants(visit_id,user_id) VALUES
 ('15830000-0000-4000-8000-000000000003','15800000-0000-4000-8000-000000000001');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.update_visit_v1('15810000-0000-4000-8000-000000000001',
 '15830000-0000-4000-8000-000000000003','2026-09-01','fika',
 ARRAY['15800000-0000-4000-8000-000000000001']::uuid[])$$,
 'P0001','Det finns redan ett annat besök med samma datum, tillfälle och besökskontext',
 'third visit cannot create a new collision');
SELECT throws_ok($$SELECT public.update_visit_v1('15810000-0000-4000-8000-000000000001',
 '15830000-0000-4000-8000-000000000002','2026-09-02','fika',
 ARRAY['15800000-0000-4000-8000-000000000001']::uuid[])$$,
 'P0001','Det finns redan ett annat besök med samma datum, tillfälle och besökskontext',
 'even a retained visit cannot move into a new collision');
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','15800000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT is(public.resolve_group_place_v1('15810000-0000-4000-8000-000000000003',
 '15820000-0000-4000-8000-000000000001'),NULL::uuid,'B-only audit gives no old A link');
SELECT is(public.resolve_group_place_v1('15810000-0000-4000-8000-000000000001',
 '15820000-0000-4000-8000-000000000001'),'15820000-0000-4000-8000-000000000002'::uuid,'old link resolves');
SELECT is(public.resolve_group_place_v1('15810000-0000-4000-8000-000000000002',
 '15820000-0000-4000-8000-000000000001'),'15820000-0000-4000-8000-000000000002'::uuid,'old archived link resolves');
SELECT throws_ok($$SELECT public.propose_next_stop_place_v2('15810000-0000-4000-8000-000000000001',
 '15820000-0000-4000-8000-000000000001')$$,'P0001','Matstället finns inte i gruppens aktiva lista','old queue entry cannot return');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.favorites WHERE place_id='15820000-0000-4000-8000-000000000002'),2::bigint,'retained favorite in both groups');
SELECT is((SELECT count(*) FROM public.activity WHERE kind='place-merged' AND place_id='15820000-0000-4000-8000-000000000002'),1::bigint,'one active group event even after retry');
UPDATE public.profiles SET deleted_at=now() WHERE id='15800000-0000-4000-8000-000000000001';
SELECT ok(NOT EXISTS(SELECT 1 FROM private.place_merge_history WHERE original::text LIKE '%15800000-0000-4000-8000-000000000001%'),
 'anonymisation scrubs actor references from original rows');
SELECT ok(NOT EXISTS(SELECT 1 FROM private.place_merges WHERE actor_id IS NOT NULL),'anonymisation scrubs operation actor');
SELECT * FROM finish();
ROLLBACK;
