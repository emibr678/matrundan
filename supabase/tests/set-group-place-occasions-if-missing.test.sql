BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(22);

-- Issue #577: Typ av upplevelse is saved on its own, only when the group has none.
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
('57700000-0000-4000-8000-000000000001','occasion-1@example.invalid','{"full_name":"Person 1"}'::jsonb),
('57700000-0000-4000-8000-000000000002','occasion-2@example.invalid','{"full_name":"Person 2"}'::jsonb),
('57700000-0000-4000-8000-000000000003','occasion-3@example.invalid','{"full_name":"Utomstående"}'::jsonb);
INSERT INTO public.profiles(id,display_name) VALUES
('57700000-0000-4000-8000-000000000001','Person 1'),
('57700000-0000-4000-8000-000000000002','Person 2'),
('57700000-0000-4000-8000-000000000003','Utomstående') ON CONFLICT(id) DO NOTHING;
INSERT INTO public.groups(id,name,created_by) VALUES
('57710000-0000-4000-8000-000000000001','Grupp 1','57700000-0000-4000-8000-000000000001'),
('57710000-0000-4000-8000-000000000002','Grupp 2','57700000-0000-4000-8000-000000000003');
INSERT INTO public.memberships(group_id,user_id,role,status) VALUES
('57710000-0000-4000-8000-000000000001','57700000-0000-4000-8000-000000000001','owner','active'),
('57710000-0000-4000-8000-000000000001','57700000-0000-4000-8000-000000000002','member','active'),
('57710000-0000-4000-8000-000000000002','57700000-0000-4000-8000-000000000003','owner','active');
INSERT INTO public.places(id,name,category,address,city,added_by) VALUES
('57720000-0000-4000-8000-000000000001','Utan typ','restaurang','Testgatan 1','Teststad','57700000-0000-4000-8000-000000000001'),
('57720000-0000-4000-8000-000000000002','Arkiverat','restaurang','Testgatan 2','Teststad','57700000-0000-4000-8000-000000000001'),
('57720000-0000-4000-8000-000000000003','Inte i gruppen','restaurang','Testgatan 3','Teststad','57700000-0000-4000-8000-000000000001');
INSERT INTO public.group_places(group_id,place_id,added_by,notes,occasions) VALUES
('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001','57700000-0000-4000-8000-000000000001','Gruppens anteckning','{}'),
('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000002','57700000-0000-4000-8000-000000000001',NULL,'{}'),
('57710000-0000-4000-8000-000000000002','57720000-0000-4000-8000-000000000001','57700000-0000-4000-8000-000000000003',NULL,'{}');
UPDATE public.group_places SET collection_status='archived', archived_at=now(), archived_by='57700000-0000-4000-8000-000000000001'
WHERE group_id='57710000-0000-4000-8000-000000000001' AND place_id='57720000-0000-4000-8000-000000000002';

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='57700000-0000-4000-8000-000000000001';

SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY['snabbt','avslappnat','middag'])$$,'P0001','Välj en eller två olika typer av upplevelse','Three types rejected');
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY['snabbt','snabbt'])$$,'P0001','Välj en eller två olika typer av upplevelse','Duplicate types rejected');
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY['unknown'])$$,'P0001','Välj en eller två olika typer av upplevelse','Unknown type rejected');
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY[NULL]::text[])$$,'P0001','Välj en eller två olika typer av upplevelse','Null element rejected');
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001','{}'::text[])$$,'P0001','Välj en eller två olika typer av upplevelse','Empty choice rejected');
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',NULL)$$,'P0001','Välj en eller två olika typer av upplevelse','Missing choice rejected');

SELECT is(
  public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY['middag','snabbt']),
  ARRAY['snabbt','middag'],
  'First choice is saved in canonical order and returned'
);

SET LOCAL request.jwt.claim.sub='57700000-0000-4000-8000-000000000002';
SELECT is(
  public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY['avslappnat']),
  ARRAY['snabbt','middag'],
  'A later choice does not overwrite and returns the type that applies'
);

SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000002',ARRAY['snabbt'])$$,'P0001','Matstället finns inte i gruppens aktiva lista','Archived place rejected');
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000003',ARRAY['snabbt'])$$,'P0001','Matstället finns inte i gruppens aktiva lista','Place outside the group rejected');

SET LOCAL request.jwt.claim.sub='57700000-0000-4000-8000-000000000003';
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY['snabbt'])$$,'P0001','Du är inte aktiv medlem i gruppen','Non-member rejected');

SET LOCAL request.jwt.claim.sub='';
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY['snabbt'])$$,'P0001','Not authenticated','Authentication required');

RESET ROLE;
SELECT is((SELECT occasions FROM public.group_places WHERE group_id='57710000-0000-4000-8000-000000000001' AND place_id='57720000-0000-4000-8000-000000000001'),ARRAY['snabbt','middag'],'Stored choice is the first one');
SELECT is((SELECT notes FROM public.group_places WHERE group_id='57710000-0000-4000-8000-000000000001' AND place_id='57720000-0000-4000-8000-000000000001'),'Gruppens anteckning','Other group metadata is untouched');
SELECT is((SELECT occasions FROM public.group_places WHERE group_id='57710000-0000-4000-8000-000000000002' AND place_id='57720000-0000-4000-8000-000000000001'),'{}'::text[],'Another group with the same place is untouched');
SELECT is((SELECT occasions FROM public.group_places WHERE group_id='57710000-0000-4000-8000-000000000001' AND place_id='57720000-0000-4000-8000-000000000002'),'{}'::text[],'Archived relation is untouched');

UPDATE public.memberships SET status='left' WHERE group_id='57710000-0000-4000-8000-000000000001' AND user_id='57700000-0000-4000-8000-000000000002';
UPDATE public.group_places SET occasions='{}' WHERE group_id='57710000-0000-4000-8000-000000000001' AND place_id='57720000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='57700000-0000-4000-8000-000000000002';
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY['snabbt'])$$,'P0001','Du är inte aktiv medlem i gruppen','Former member rejected');
RESET ROLE;

UPDATE public.groups SET lifecycle_status='archived', archived_at=now(), archived_by='57700000-0000-4000-8000-000000000001' WHERE id='57710000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='57700000-0000-4000-8000-000000000001';
SELECT throws_ok($$SELECT public.set_group_place_occasions_if_missing_v1('57710000-0000-4000-8000-000000000001','57720000-0000-4000-8000-000000000001',ARRAY['snabbt'])$$,'P0001','Gruppen är arkiverad och kan bara läsas','Archived group is read-only');
RESET ROLE;
SELECT is((SELECT occasions FROM public.group_places WHERE group_id='57710000-0000-4000-8000-000000000001' AND place_id='57720000-0000-4000-8000-000000000001'),'{}'::text[],'Rejected calls never write');

SELECT ok(has_function_privilege('authenticated','public.set_group_place_occasions_if_missing_v1(uuid,uuid,text[])','EXECUTE'),'Authenticated execute grant');
SELECT ok(NOT has_function_privilege('anon','public.set_group_place_occasions_if_missing_v1(uuid,uuid,text[])','EXECUTE'),'Anonymous execute denied');
SELECT is((SELECT prosecdef FROM pg_proc WHERE oid='public.set_group_place_occasions_if_missing_v1(uuid,uuid,text[])'::regprocedure),true,'Runs as security definer');

SELECT * FROM finish();
ROLLBACK;
