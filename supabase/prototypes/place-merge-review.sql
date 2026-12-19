-- Disposable local prototype for Issue #158. NOT a migration or merge API.
-- Apply to a migration-built database; every object and fixture rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(23);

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
 ('15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001','Active note',ARRAY['avslappnat']);
CREATE FUNCTION pg_temp.verified_fixture() RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('name','Mergecafé','city','Teststad','address','Testgatan 1',
 'externalId','test-external','category','café','lat',59,'lng',18,
 'osmType','node','osmId','158','fetchedAt',now());
$$;
SELECT private.attach_verified_place_source_v1('15820000-0000-4000-8000-000000000002',pg_temp.verified_fixture());
INSERT INTO public.place_improvement_candidates(group_id,place_id,status,created_by) VALUES
 ('15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','needs_osm','15800000-0000-4000-8000-000000000001');
INSERT INTO public.group_places(group_id,place_id,added_by,notes) VALUES
 ('15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000002','15800000-0000-4000-8000-000000000001','Second note'),
 ('15810000-0000-4000-8000-000000000002','15820000-0000-4000-8000-000000000001','15800000-0000-4000-8000-000000000001','Secret');
CREATE FUNCTION pg_temp.preview158(_user int,_group int DEFAULT 1) RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.review_place_merge_v1(('15800000-0000-4000-8000-00000000000'||_user)::uuid,
 ('15810000-0000-4000-8000-00000000000'||_group)::uuid,
 '15820000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000002',pg_temp.verified_fixture());
$$;
CREATE TEMP TABLE saved AS SELECT pg_temp.preview158(1) AS card;
CREATE FUNCTION pg_temp.decide158(_user int,_action text,_choices jsonb,_group int DEFAULT 1)
 RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.decide_place_merge_v1(('15800000-0000-4000-8000-00000000000'||_user)::uuid,
 ('15810000-0000-4000-8000-00000000000'||_group)::uuid,(card->>'reviewId')::uuid,
 (card->>'version')::uuid,pg_temp.verified_fixture(),_action,_choices) FROM saved;
$$;
SELECT ok(NOT has_table_privilege('authenticated','private.place_merge_reviews','SELECT'),'decisions are private');
SELECT ok(NOT has_function_privilege('authenticated','public.review_place_merge_v1(uuid,uuid,uuid,uuid,jsonb)','EXECUTE'),'actor cannot be supplied by client');
SELECT ok(NOT has_function_privilege('authenticated','public.decide_place_merge_v1(uuid,uuid,uuid,uuid,jsonb,text,jsonb)','EXECUTE'),'browser cannot approve directly');
SELECT is((SELECT card->'choices' FROM saved),'{"notes":{"manual":"Active note","external":"Second note"}}'::jsonb,'only own note differences');
SELECT is(pg_temp.preview158(2)->'choices','{}'::jsonb,'member gets no decision details');
SELECT throws_ok('SELECT pg_temp.preview158(2,2)','P0001','Gruppen kunde inte verifieras','foreign group hidden');
SELECT is(pg_temp.decide158(2,'confirm','{"notes":"both"}')->>'status','stale','member cannot confirm');
SELECT is(pg_temp.decide158(2,'suggest',null),'{"status":"review_required"}'::jsonb,'suggestion is neutral');
SELECT is(pg_temp.decide158(1,'confirm','{}')->>'status','stale','cannot omit choices');
SELECT is(pg_temp.decide158(1,'confirm','{"notes":"both","symbol":"external"}')->>'status','stale','no extra choice');
SELECT is(pg_temp.decide158(1,'confirm','{"notes":"both"}',2)->>'status','stale','cannot transfer a review even between own groups');
SELECT isnt(pg_temp.preview158(1,2)->>'reviewId',(SELECT card->>'reviewId' FROM saved),'different group handles');
UPDATE public.group_places SET notes='Secret changed' WHERE group_id='15810000-0000-4000-8000-000000000002';
SELECT is(pg_temp.preview158(1)->>'version',(SELECT card->>'version' FROM saved),'no foreign private changes exposed');
UPDATE public.group_places SET notes='Own change' WHERE group_id='15810000-0000-4000-8000-000000000001' AND place_id='15820000-0000-4000-8000-000000000001';
SELECT is(pg_temp.decide158(1,'confirm','{"notes":"both"}')->>'status','stale','reject changed review');
UPDATE saved SET card=pg_temp.preview158(1);
UPDATE public.memberships SET role='admin' WHERE user_id='15800000-0000-4000-8000-000000000002';
SELECT is(pg_temp.decide158(2,'confirm','{"notes":"both"}'),'{"status":"review_required"}'::jsonb,'save own decision');
SELECT is(pg_temp.decide158(2,'confirm','{"notes":{"combined":"Overwritten"}}')->>'status','stale','different decision cannot replace first approval');
UPDATE public.memberships SET role='member' WHERE user_id='15800000-0000-4000-8000-000000000002';
SELECT ok(NOT EXISTS(SELECT 1 FROM private.place_merge_reviews WHERE confirmed_at IS NOT NULL),'role loss invalidates decision');
UPDATE saved SET card=pg_temp.preview158(1);
SELECT pg_temp.decide158(1,'confirm','{"notes":"both"}');
INSERT INTO public.group_places(group_id,place_id,added_by,notes) VALUES
 ('15810000-0000-4000-8000-000000000002','15820000-0000-4000-8000-000000000002','15800000-0000-4000-8000-000000000001','Other secret');
CREATE FUNCTION pg_temp.try_complete() RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.complete_place_merge_v1('15800000-0000-4000-8000-000000000001',
 '15810000-0000-4000-8000-000000000001',(card->>'reviewId')::uuid,(card->>'version')::uuid,
 pg_temp.verified_fixture()) FROM saved;
$$;
SELECT is(pg_temp.try_complete(),'{"status":"review_required"}'::jsonb,'neutral response before second decision');
SELECT pg_temp.decide158(1,'confirm','{"notes":"both"}');
SELECT ok(NOT EXISTS(SELECT 1 FROM private.place_merges),'pending does not move data');
SELECT set_config('request.jwt.claim.sub','15800000-0000-4000-8000-000000000001',true);
SELECT is((SELECT count(*) FROM public.list_place_merge_reviews_v1('15810000-0000-4000-8000-000000000002')),1::bigint,'system suggestion only in concerned group');
CREATE TEMP TABLE second_review AS SELECT pg_temp.preview158(1,2) AS card;
SELECT public.decide_place_merge_v1('15800000-0000-4000-8000-000000000001',
 '15810000-0000-4000-8000-000000000002',(card->>'reviewId')::uuid,(card->>'version')::uuid,
 pg_temp.verified_fixture(),'confirm','{"notes":{"combined":"Only in second group"}}') FROM second_review;
SELECT is(pg_temp.try_complete()->>'status','merged','commit after all local approvals');
SELECT is((SELECT notes FROM public.group_places WHERE group_id='15810000-0000-4000-8000-000000000001'),
 E'Own change\n\nSecond note','first group kept both notes');
SELECT is((SELECT notes FROM public.group_places WHERE group_id='15810000-0000-4000-8000-000000000002'),
 'Only in second group','second group chose its own text');
SELECT * FROM finish();
ROLLBACK;
