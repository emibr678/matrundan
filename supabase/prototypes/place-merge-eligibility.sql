-- Disposable local prototype for Issue #158. NOT a migration or merge API.
-- Apply to a migration-built database; every object and fixture rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(10);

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
CREATE FUNCTION pg_temp.eligible(_patch jsonb DEFAULT '{}') RETURNS boolean LANGUAGE sql AS $$
 SELECT private.place_merge_eligible_v1('15810000-0000-4000-8000-000000000001',
 '15820000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000002',
 pg_temp.verified_fixture()||_patch);
$$;
SELECT ok(NOT has_function_privilege('authenticated',
 'private.place_merge_eligible_v1(uuid,uuid,uuid,jsonb)','EXECUTE'),'no client matching oracle');
SELECT private.attach_verified_place_source_v1('15820000-0000-4000-8000-000000000002',pg_temp.verified_fixture());
SELECT ok(NOT pg_temp.eligible(),'a providerless row alone is insufficient');
INSERT INTO public.place_improvement_candidates(group_id,place_id,status,created_by) VALUES
 ('15810000-0000-4000-8000-000000000001','15820000-0000-4000-8000-000000000001','needs_osm','15800000-0000-4000-8000-000000000001');
SELECT ok(pg_temp.eligible(),'one verified manual match and exact source');
SELECT ok(NOT pg_temp.eligible('{"externalId":"other"}'),'wrong provider identity');
SELECT ok(NOT pg_temp.eligible('{"osmId":"159"}'),'changed OSM identity');
SELECT ok(NOT pg_temp.eligible('{"name":"Ny verksamhet"}'),'new tenant');
SELECT ok(NOT pg_temp.eligible('{"address":"Testgatan 2"}'),'different address');
SELECT throws_ok($$SELECT pg_temp.eligible(jsonb_build_object('fetchedAt',now()-interval '1 hour'))$$,
 'P0001','verification_required','expired server lookup');
INSERT INTO public.places(id,name,category,address,city,lat,lng,added_by) VALUES
 ('15820000-0000-4000-8000-000000000003','Mergecafé','café','Testgatan 1','Teststad',59,18,'15800000-0000-4000-8000-000000000001');
SELECT ok(NOT pg_temp.eligible(),'ambiguous candidates stay separate');
SELECT private.attach_verified_place_source_v1('15820000-0000-4000-8000-000000000003',
 pg_temp.verified_fixture()||'{"externalId":"other","osmId":"159"}'::jsonb);
SELECT ok(NOT pg_temp.eligible(),'second external match invalidates a previously eligible pair');
SELECT * FROM finish();
ROLLBACK;
