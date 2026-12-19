-- #158. Keep the original place for immutable activity and authorized old
-- links. Current group_places contains only the surviving group relation.
BEGIN;
CREATE TABLE private.place_merges (
 manual_id uuid PRIMARY KEY REFERENCES public.places ON DELETE RESTRICT,
 external_id uuid NOT NULL REFERENCES public.places ON DELETE RESTRICT,
 actor_id uuid REFERENCES public.profiles ON DELETE SET NULL,
 merged_at timestamptz NOT NULL DEFAULT now(),
 CHECK (manual_id<>external_id)
);
CREATE TABLE private.place_merge_history (
 manual_id uuid NOT NULL REFERENCES private.place_merges,
 group_id uuid NOT NULL REFERENCES public.groups ON DELETE CASCADE,
 had_manual boolean NOT NULL,
 original jsonb NOT NULL,
 PRIMARY KEY (group_id,manual_id)
);
CREATE TABLE private.place_merge_visit_pairs (
 moved uuid NOT NULL REFERENCES public.visits ON DELETE CASCADE,
 retained uuid NOT NULL REFERENCES public.visits ON DELETE CASCADE,
 visited_on date NOT NULL, meal_type text NOT NULL, takeaway boolean NOT NULL,
 PRIMARY KEY(moved,retained), CHECK(moved<>retained)
);
CREATE INDEX place_merge_visit_pairs_retained ON private.place_merge_visit_pairs(retained);
CREATE TABLE private.place_merge_generation (
 singleton boolean PRIMARY KEY CHECK(singleton), revision bigint NOT NULL
);
INSERT INTO private.place_merge_generation VALUES (true,0);

-- Internal, short lived. Exact tuple images are bound to an in-progress
-- operation in this transaction. No client-controlled session setting.
CREATE TABLE private.place_merge_writes (
 tx bigint NOT NULL DEFAULT txid_current(), rel regclass NOT NULL,
 before_row jsonb, after_row jsonb,
 CHECK(before_row IS NOT NULL OR after_row IS NOT NULL)
);
CREATE INDEX place_merge_write_tx ON private.place_merge_writes(tx,rel);
ALTER TABLE private.place_merges ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.place_merge_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.place_merge_visit_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.place_merge_generation ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.place_merge_writes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.place_merges,private.place_merge_history,private.place_merge_visit_pairs,
 private.place_merge_generation,private.place_merge_writes FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.place_merge_permits_v1(_rel regclass,_before jsonb,_after jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.place_merge_writes w
   WHERE w.tx=txid_current_if_assigned() AND w.rel=_rel
     AND w.before_row IS NOT DISTINCT FROM _before AND w.after_row IS NOT DISTINCT FROM _after);
$$;
REVOKE ALL ON FUNCTION private.place_merge_permits_v1(regclass,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Readers cannot use a link from an unrelated group to enumerate redirects.
CREATE OR REPLACE FUNCTION public.resolve_group_place_v1(_group uuid,_place uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE _id uuid:=_place; _next uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.has_membership(_group,auth.uid()),false) THEN RETURN NULL; END IF;
 FOR i IN 1..32 LOOP
   SELECT m.external_id INTO _next FROM private.place_merges m
     JOIN private.place_merge_history h ON h.manual_id=m.manual_id AND h.group_id=_group AND h.had_manual
     WHERE m.manual_id=_id;
   IF NOT FOUND THEN
     IF EXISTS(SELECT 1 FROM public.group_places gp WHERE gp.group_id=_group AND gp.place_id=_id)
       AND NOT EXISTS(SELECT 1 FROM private.place_merges WHERE manual_id=_id) THEN RETURN _id; END IF;
     RETURN NULL;
   END IF;
   _id:=_next;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.resolve_group_place_v1(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_group_place_v1(uuid,uuid) TO authenticated;

-- Ordinary writers share the fence. A merger takes it exclusively with
-- NOWAIT before reading the affected rows. A stale snapshot must retry.
CREATE FUNCTION private.place_merge_fence_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM private.place_merge_generation WHERE singleton FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PLACE_IDENTITY_VERSION_MISSING'; END IF;
 RETURN NULL;
END $$;
CREATE FUNCTION private.reject_retired_place_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE _place uuid;
BEGIN
 IF TG_TABLE_NAME='places' THEN _place:=NEW.id; ELSE _place:=NEW.place_id; END IF;
 IF _place IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='favorites' AND auth.uid() IS NOT NULL THEN
   IF NEW.user_id IS DISTINCT FROM auth.uid() OR NOT coalesce(public.has_membership(NEW.group_id,auth.uid()),false)
      OR NOT EXISTS(SELECT 1 FROM public.group_places gp WHERE gp.group_id=NEW.group_id
        AND gp.place_id=_place AND gp.collection_status='active') THEN
     RAISE EXCEPTION 'Matstället finns inte längre i gruppens lista';
   END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM private.place_merges WHERE manual_id=_place) THEN
   RAISE EXCEPTION 'PLACE_IDENTITY_RETIRED';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.place_merge_fence_v1(),private.reject_retired_place_v1()
 FROM PUBLIC,anon,authenticated,service_role;
DO $body$
DECLARE _t text;
BEGIN
 FOREACH _t IN ARRAY ARRAY['places','visits','group_places','favorites','group_next_place','activity',
    'place_sources','place_data_reports','place_data_signal_confirmations','next_stop_place_proposals',
    'next_stop_date_proposals','group_place_practical_info_history','place_external_info_snapshots',
    'place_improvement_candidates','place_maintenance_events','next_stop_place_supports','next_stop_plans',
    'visit_group_links'] LOOP
   EXECUTE format('CREATE TRIGGER z_place_merge_fence BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION private.place_merge_fence_v1()',_t);
   IF _t NOT IN ('next_stop_place_supports','next_stop_plans','visit_group_links') THEN
     EXECUTE format('CREATE TRIGGER place_merge_current BEFORE INSERT OR UPDATE OF %I ON public.%I FOR EACH ROW EXECUTE FUNCTION private.reject_retired_place_v1()',
       CASE WHEN _t='places' THEN 'id' ELSE 'place_id' END,_t);
   END IF;
 END LOOP;
END $body$;

-- No broad override of archive policy, timestamp triggers or queue logic.
CREATE OR REPLACE FUNCTION public.enforce_group_writable() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE _group uuid;
BEGIN
 _group:=CASE WHEN TG_OP='DELETE' THEN OLD.group_id ELSE NEW.group_id END;
 IF _group IS NULL THEN RAISE EXCEPTION 'Gruppkoppling saknas'; END IF;
 IF NOT public.group_is_active(_group) AND NOT private.place_merge_permits_v1(TG_RELID,
    CASE WHEN TG_OP<>'INSERT' THEN to_jsonb(OLD) END,CASE WHEN TG_OP<>'DELETE' THEN to_jsonb(NEW) END)
 THEN RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.enforce_group_writable() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.enforce_active_group_place() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_TABLE_NAME='favorites' AND TG_OP='UPDATE'
    AND (to_jsonb(OLD)-'place_id')=(to_jsonb(NEW)-'place_id')
    AND private.place_merge_permits_v1(TG_RELID,to_jsonb(OLD),to_jsonb(NEW))
    AND EXISTS(SELECT 1 FROM public.group_places gp WHERE gp.group_id=NEW.group_id
      AND gp.place_id=NEW.place_id AND gp.collection_status='archived') THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.group_places gp WHERE gp.group_id=NEW.group_id
    AND gp.place_id=NEW.place_id AND gp.collection_status='active') THEN
    RAISE EXCEPTION 'Matstället finns inte längre i gruppens lista';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_active_group_place() FROM PUBLIC,anon,authenticated;

-- Only the two relations that need identity-only changes get this trigger.
CREATE FUNCTION private.place_merge_timestamp_v1() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.place_merge_permits_v1(TG_RELID,to_jsonb(OLD),to_jsonb(NEW)) THEN
    NEW.updated_at:=now();
 ELSE NEW.updated_at:=OLD.updated_at;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.place_merge_timestamp_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE TRIGGER trg_visits_updated_at BEFORE UPDATE ON public.visits
 FOR EACH ROW EXECUTE FUNCTION private.place_merge_timestamp_v1();
CREATE OR REPLACE TRIGGER trg_next_stop_date_proposals_updated_at BEFORE UPDATE ON public.next_stop_date_proposals
 FOR EACH ROW EXECUTE FUNCTION private.place_merge_timestamp_v1();

CREATE OR REPLACE FUNCTION public.close_next_stop_date_on_next_place_change() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF current_setting('matrundan.next_stop_v2_sync',true)='1'
    OR (TG_OP='UPDATE' AND private.place_merge_permits_v1(TG_RELID,to_jsonb(OLD),to_jsonb(NEW))) THEN
   RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
 END IF;
 IF TG_OP='DELETE' OR NEW.place_id IS DISTINCT FROM OLD.place_id THEN
   UPDATE public.next_stop_date_proposals SET status='cancelled',cancelled_at=now(),
    cancelled_by=auth.uid(),updated_at=now() WHERE group_id=OLD.group_id AND status IN ('active','confirmed');
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.close_next_stop_date_on_next_place_change() FROM PUBLIC,anon,authenticated;

-- An immutable old place on an existing activity can remain during actor
-- anonymisation. A new or changed relation still requires a current link.
CREATE OR REPLACE FUNCTION public.validate_activity_refs() RETURNS trigger
 LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.place_id IS NOT NULL AND (TG_OP='INSERT' OR OLD.place_id IS DISTINCT FROM NEW.place_id
     OR OLD.group_id IS DISTINCT FROM NEW.group_id) AND NOT EXISTS(
      SELECT 1 FROM public.group_places WHERE place_id=NEW.place_id AND group_id=NEW.group_id)
 THEN RAISE EXCEPTION 'activity.place_id % not linked to group %',NEW.place_id,NEW.group_id; END IF;
 IF NEW.visit_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM public.visit_group_links WHERE visit_id=NEW.visit_id AND group_id=NEW.group_id)
 THEN RAISE EXCEPTION 'activity.visit_id % not linked to group %',NEW.visit_id,NEW.group_id; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_activity_refs() FROM PUBLIC,anon,authenticated;
COMMIT;
