BEGIN;
-- Each group keeps its own immutable evidence. No JSON snapshot is returned
-- by the public review endpoints. Keep original IDs for operational recovery.
CREATE FUNCTION private.capture_place_merge_v1(_group uuid,_a uuid,_b uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object(
   'format',1,
   'relations',(SELECT jsonb_agg(to_jsonb(gp)) FROM public.group_places gp WHERE gp.group_id=_group AND gp.place_id IN (_a,_b)),
   'favorites',(SELECT jsonb_agg(to_jsonb(f)) FROM public.favorites f WHERE f.group_id=_group AND f.place_id IN (_a,_b)),
   'queue',(SELECT jsonb_agg(to_jsonb(q)) FROM public.next_stop_place_proposals q WHERE q.group_id=_group AND q.place_id IN (_a,_b)),
   'supports',(SELECT jsonb_agg(to_jsonb(s)) FROM public.next_stop_place_supports s JOIN public.next_stop_place_proposals q ON s.proposal_id=q.id WHERE q.group_id=_group AND q.place_id IN (_a,_b)),
   'focus',(SELECT to_jsonb(n) FROM public.group_next_place n WHERE n.group_id=_group AND n.place_id IN (_a,_b)),
   'dates',(SELECT jsonb_agg(to_jsonb(d)) FROM public.next_stop_date_proposals d WHERE d.group_id=_group AND d.place_id IN (_a,_b)),
   'reports',(SELECT jsonb_agg(to_jsonb(r)) FROM public.place_data_reports r WHERE r.group_id=_group AND r.place_id IN (_a,_b)),
   'signals',(SELECT jsonb_agg(to_jsonb(s)) FROM public.place_data_signal_confirmations s WHERE s.group_id=_group AND s.place_id IN (_a,_b)),
   'candidates',(SELECT jsonb_agg(to_jsonb(c)) FROM public.place_improvement_candidates c WHERE c.group_id=_group AND c.place_id IN (_a,_b)),
   'visits',(SELECT jsonb_agg(jsonb_build_array(v.id,v.place_id)) FROM public.visits v JOIN public.visit_group_links l ON l.visit_id=v.id WHERE l.group_id=_group AND v.place_id IN (_a,_b)),
   'practicalHistory',(SELECT jsonb_agg(h.id) FROM public.group_place_practical_info_history h WHERE h.group_id=_group AND h.place_id IN (_a,_b))
 );
$$;
REVOKE ALL ON FUNCTION private.capture_place_merge_v1(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.repoint_group_place_v1(_group uuid,_a uuid,_b uuid,_choices jsonb)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
 _left public.group_places%ROWTYPE;
 _right public.group_places%ROWTYPE;
 _new public.group_places%ROWTYPE;
 _first uuid; _other uuid;
 _fields jsonb; _field text; _value jsonb;
BEGIN
 SELECT * INTO STRICT _left FROM public.group_places WHERE group_id=_group AND place_id=_a;
 SELECT * INTO _right FROM public.group_places WHERE group_id=_group AND place_id=_b;
 IF NOT FOUND THEN
   _new:=_left; _new.place_id:=_b;
   INSERT INTO private.place_merge_writes(rel,after_row) VALUES('public.group_places',to_jsonb(_new));
   INSERT INTO public.group_places SELECT (_new).*;
 ELSE
   _fields:=private.place_merge_fields_v1(_group,_a)||private.place_merge_fields_v1(_group,_b);
   FOR _field,_value IN SELECT * FROM jsonb_each(_choices) LOOP
     IF _field='notes' THEN
       _fields:=_fields||jsonb_build_object('notes',CASE WHEN _value='"both"' THEN
         _left.notes||E'\n\n'||_right.notes ELSE _value->>'combined' END);
     ELSIF _value='"manual"' THEN
       _fields:=_fields||jsonb_build_object(_field,private.place_merge_fields_v1(_group,_a)->_field);
     END IF;
   END LOOP;
   _new:=jsonb_populate_record(_right,jsonb_strip_nulls(jsonb_build_object(
     'notes',_fields->'notes','category_override',_fields->'category',
     'symbol_override',_fields->'symbol','cuisines_override',_fields->'cuisines',
     'occasions',_fields->'occasions','collection_status',_fields->'collectionStatus',
     'opening_hours_override',_fields->'openingHours','website_override',_fields->'website')));
   IF _new.collection_status<>_right.collection_status THEN
     _new.archived_at:=_left.archived_at; _new.archived_by:=_left.archived_by;
   END IF;
   IF (_new.website_override,_new.opening_hours_override) IS DISTINCT FROM
      (_right.website_override,_right.opening_hours_override) THEN
     -- Never transfer consent to share a different practical value.
     _new.website_cross_group_proposal_at:=NULL;
     _new.opening_hours_cross_group_proposal_at:=NULL;
     IF (_new.website_override,_new.opening_hours_override) IS NOT DISTINCT FROM
        (_left.website_override,_left.opening_hours_override) THEN
       _new.practical_info_source_note:=_left.practical_info_source_note;
       _new.practical_info_source_url:=_left.practical_info_source_url;
       _new.practical_info_updated_at:=_left.practical_info_updated_at;
       _new.practical_info_updated_by:=_left.practical_info_updated_by;
     ELSE
       _new.practical_info_source_note:=NULL; _new.practical_info_source_url:=NULL;
       _new.practical_info_updated_at:=NULL; _new.practical_info_updated_by:=NULL;
     END IF;
   END IF;
   IF _new IS DISTINCT FROM _right THEN
     IF NOT public.group_is_active(_group) THEN RAISE EXCEPTION 'PLACE_REVIEW_REQUIRED'; END IF;
     UPDATE public.group_places SET notes=_new.notes,occasions=_new.occasions,
       category_override=_new.category_override,symbol_override=_new.symbol_override,
       cuisines_override=_new.cuisines_override,collection_status=_new.collection_status,
       archived_at=_new.archived_at,archived_by=_new.archived_by,
       website_override=_new.website_override,opening_hours_override=_new.opening_hours_override,
       website_cross_group_proposal_at=_new.website_cross_group_proposal_at,
       opening_hours_cross_group_proposal_at=_new.opening_hours_cross_group_proposal_at,
       practical_info_source_note=_new.practical_info_source_note,
       practical_info_source_url=_new.practical_info_source_url,
       practical_info_updated_at=_new.practical_info_updated_at,practical_info_updated_by=_new.practical_info_updated_by
     WHERE group_id=_group AND place_id=_b;
   END IF;
 END IF;

 -- Membership of a queue stays attached to the earliest existing proposal.
 SELECT id INTO _first FROM public.next_stop_place_proposals WHERE group_id=_group AND place_id IN (_a,_b)
   ORDER BY created_at,id LIMIT 1;
 IF _first IS NOT NULL THEN
   SELECT id INTO _other FROM public.next_stop_place_proposals WHERE group_id=_group
     AND place_id IN (_a,_b) AND id<>_first;
   IF _other IS NOT NULL THEN
     INSERT INTO public.next_stop_place_supports(proposal_id,member_id,updated_at)
       SELECT _first,member_id,updated_at FROM public.next_stop_place_supports WHERE proposal_id=_other
       ON CONFLICT(proposal_id,member_id) DO NOTHING;
     DELETE FROM public.next_stop_place_proposals WHERE id=_other;
   END IF;
   UPDATE public.next_stop_place_proposals SET place_id=_b WHERE id=_first AND place_id=_a;
 END IF;
 INSERT INTO private.place_merge_writes(rel,before_row,after_row)
   SELECT 'public.group_next_place',to_jsonb(n),to_jsonb(n)||jsonb_build_object('place_id',_b)
   FROM public.group_next_place n WHERE n.group_id=_group AND n.place_id=_a;
 UPDATE public.group_next_place SET place_id=_b WHERE group_id=_group AND place_id=_a;
 INSERT INTO private.place_merge_writes(rel,before_row,after_row)
   SELECT 'public.next_stop_date_proposals',to_jsonb(d),to_jsonb(d)||jsonb_build_object('place_id',_b)
   FROM public.next_stop_date_proposals d WHERE d.group_id=_group AND d.place_id=_a;
 UPDATE public.next_stop_date_proposals SET place_id=_b WHERE group_id=_group AND place_id=_a;

 INSERT INTO private.place_merge_writes(rel,before_row,after_row)
 SELECT 'public.favorites',to_jsonb(f),CASE WHEN NOT EXISTS(
   SELECT 1 FROM public.favorites b WHERE b.user_id=f.user_id AND b.group_id=_group AND b.place_id=_b)
   THEN to_jsonb(f)||jsonb_build_object('place_id',_b) END
 FROM public.favorites f WHERE f.group_id=_group AND f.place_id=_a;
 DELETE FROM public.favorites f WHERE f.group_id=_group AND f.place_id=_a AND EXISTS(
   SELECT 1 FROM public.favorites b WHERE b.group_id=_group AND b.user_id=f.user_id AND b.place_id=_b);
 UPDATE public.favorites SET place_id=_b WHERE group_id=_group AND place_id=_a;
 INSERT INTO private.place_merge_writes(rel,before_row) VALUES('public.group_places',to_jsonb(_left));
 DELETE FROM public.group_places WHERE group_id=_group AND place_id=_a;
END $$;
REVOKE ALL ON FUNCTION private.repoint_group_place_v1(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE private.place_merges ADD COLUMN source_history jsonb NOT NULL DEFAULT '{}';
CREATE FUNCTION private.place_merge_references_v1(_a uuid,_b uuid)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO private.place_merge_visit_pairs(moved,retained,visited_on,meal_type,takeaway)
   SELECT a.id,b.id,a.visited_on,a.meal_type,a.is_takeaway
   FROM public.visits a JOIN public.visits b USING(visited_on,meal_type,is_takeaway)
   WHERE a.place_id=_a AND b.place_id=_b;
 INSERT INTO private.place_merge_writes(rel,before_row,after_row)
   SELECT 'public.visits',to_jsonb(v),to_jsonb(v)||jsonb_build_object('place_id',_b)
   FROM public.visits v WHERE v.place_id=_a;
 UPDATE public.visits SET place_id=_b WHERE place_id=_a;
 UPDATE public.group_place_practical_info_history SET place_id=_b WHERE place_id=_a;
 UPDATE public.place_data_reports SET place_id=_b WHERE place_id=_a;
 UPDATE public.place_data_reports SET status='resolved',reviewed_at=coalesce(reviewed_at,now()),
   resolution_note='OpenStreetMap-källan är nu länkad till matstället.'
 WHERE place_id=_b AND category='missing_in_osm' AND status IN ('open','ready_for_osm')
   AND osm_note_id IS NULL AND osm_submission_state IN ('not_submitted','failed')
   AND EXISTS(SELECT 1 FROM public.place_sources WHERE place_id=_b AND provider='openstreetmap' AND status='active');
 -- Each original observation has already been saved under its own group.
 DELETE FROM public.place_data_signal_confirmations s USING public.place_data_signal_confirmations later
 WHERE s.place_id IN (_a,_b) AND later.place_id IN (_a,_b) AND s.place_id<>later.place_id
   AND s.user_id=later.user_id AND s.signal_kind=later.signal_kind
   AND (s.updated_at,s.created_at,s.id)<(later.updated_at,later.created_at,later.id);
 UPDATE public.place_data_signal_confirmations SET place_id=_b WHERE place_id=_a;
 WITH resolved AS (
   UPDATE public.place_improvement_candidates SET status='resolved',resolved_at=now(),
    dismissal_reason=NULL,resolution='Matstället har nu en aktiv extern källkoppling.'
   WHERE place_id IN (_a,_b) AND status IN ('open','needs_osm') RETURNING id
 )
 INSERT INTO public.place_improvement_candidate_events(candidate_id,action,metadata)
 SELECT id,'resolved_active_source','{"provider":"geoapify"}'::jsonb FROM resolved;
 UPDATE public.place_improvement_candidates SET place_id=_b WHERE place_id=_a;
 UPDATE public.place_sources SET place_id=_b WHERE place_id=_a AND status<>'active';
 DELETE FROM public.place_external_info_snapshots s WHERE s.place_id=_a OR
   (s.place_id=_b AND NOT EXISTS(SELECT 1 FROM public.place_sources x WHERE x.place_id=_b
     AND x.provider=s.provider AND x.provider_place_id=s.provider_place_id AND x.status='active'));
END $$;
REVOKE ALL ON FUNCTION private.place_merge_references_v1(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Every affected group signs off only on its own conflicts. A caller learns
-- neither which group has outstanding work nor how many decisions are left.
CREATE OR REPLACE FUNCTION public.complete_place_merge_v1(
 _actor uuid,_group uuid,_review_id uuid,_version uuid,_verified jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 _r private.place_merge_reviews%ROWTYPE; _local private.place_merge_reviews%ROWTYPE;
 _a uuid; _b uuid; _g uuid; _conflicts jsonb; _archived boolean;
 _pending constant jsonb:='{"status":"review_required"}';
 _stale constant jsonb:='{"status":"stale"}';
BEGIN
 PERFORM private.lock_place_identity_v1();
 PERFORM private.lock_place_group_v1(_actor,_group);
 IF NOT coalesce(public.has_group_role(_group,_actor,ARRAY['owner','admin']),false) THEN RETURN _stale; END IF;
 SELECT * INTO _r FROM private.place_merge_reviews WHERE id=_review_id AND group_id=_group FOR UPDATE NOWAIT;
 IF NOT FOUND OR _version IS DISTINCT FROM _r.version OR _r.confirmed_at IS NULL THEN RETURN _stale; END IF;
 _a:=_r.manual_id; _b:=_r.external_id;
 IF EXISTS(SELECT 1 FROM private.place_merges WHERE manual_id=_a AND external_id=_b)
    AND EXISTS(SELECT 1 FROM private.place_merge_history WHERE manual_id=_a AND group_id=_group AND had_manual)
    AND EXISTS(SELECT 1 FROM public.group_places WHERE place_id=_b AND group_id=_group)
 THEN RETURN jsonb_build_object('status','already_merged','placeId',_b); END IF;
 IF EXISTS(SELECT 1 FROM private.place_merges WHERE manual_id IN (_a,_b)) THEN RETURN _stale; END IF;

 PERFORM 1 FROM private.place_merge_generation WHERE singleton FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'PLACE_IDENTITY_VERSION_MISSING'; END IF;
 PERFORM id FROM public.places WHERE id IN (_a,_b) ORDER BY id FOR UPDATE NOWAIT;
 PERFORM id FROM public.visits WHERE place_id IN (_a,_b) ORDER BY id FOR UPDATE NOWAIT;
 PERFORM id FROM public.place_data_reports WHERE place_id IN (_a,_b) ORDER BY id FOR UPDATE NOWAIT;
 PERFORM id FROM public.place_data_signal_confirmations WHERE place_id IN (_a,_b) ORDER BY id FOR UPDATE NOWAIT;
 PERFORM group_id FROM public.group_places WHERE place_id IN (_a,_b) ORDER BY group_id,place_id FOR UPDATE NOWAIT;
 IF NOT private.place_merge_reviewable_v1(_group,_a,_b,_verified)
   OR _r.basis IS DISTINCT FROM private.place_merge_basis_v1(_group,_a,_b,_verified)
 THEN RETURN _stale; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.place_merge_reviews v
   WHERE v.manual_id=_a AND v.external_id=_b AND v.confirmed_at IS NOT NULL
     AND private.place_merge_eligible_v1(v.group_id,_a,_b,_verified)
     AND v.basis=private.place_merge_basis_v1(v.group_id,_a,_b,_verified)
     AND public.has_group_role(v.group_id,v.decided_by,ARRAY['owner','admin']))
 THEN RETURN _pending; END IF;
 IF private.place_merge_reports_pending_v1(_a,_b) THEN RETURN _pending; END IF;
 IF EXISTS(SELECT 1 FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
   WHERE c.contype='f' AND t.relnamespace='public'::regnamespace
   AND c.confrelid IN ('public.places'::regclass,'public.group_places'::regclass)
   AND NOT EXISTS(SELECT 1 FROM pg_trigger tr WHERE tr.tgrelid=c.conrelid
    AND tr.tgname='place_merge_current' AND tr.tgenabled='O'))
 THEN RETURN _pending; END IF;

 FOR _g IN SELECT group_id FROM public.group_places WHERE place_id=_a ORDER BY group_id LOOP
   SELECT lifecycle_status='archived' INTO STRICT _archived FROM public.groups WHERE id=_g FOR SHARE NOWAIT;
   _conflicts:=private.place_merge_conflicts_v1(_g,_a,_b);
   IF _archived AND _conflicts<>'{}' THEN RETURN _pending; END IF;
   IF _g=_group OR _conflicts<>'{}' THEN
     SELECT * INTO _local FROM private.place_merge_reviews
       WHERE group_id=_g AND manual_id=_a AND external_id=_b FOR UPDATE NOWAIT;
     IF NOT FOUND OR _local.confirmed_at IS NULL OR _local.decided_by IS NULL
       OR _local.basis IS DISTINCT FROM private.place_merge_basis_v1(_g,_a,_b,_verified)
       OR NOT private.valid_place_merge_choices_v1(_conflicts,_local.decisions)
     THEN RETURN _pending; END IF;
     PERFORM 1 FROM public.memberships WHERE group_id=_g AND user_id=_local.decided_by
       AND status='active' AND role IN ('owner','admin') FOR SHARE NOWAIT;
     IF NOT FOUND THEN RETURN _pending; END IF;
     IF _conflicts->'collectionStatus'->>(_local.decisions->>'collectionStatus')='archived'
       AND EXISTS(SELECT 1 FROM public.next_stop_place_proposals WHERE group_id=_g AND place_id IN (_a,_b))
     THEN RETURN _pending; END IF;
   END IF;
 END LOOP;

 UPDATE private.place_merge_generation SET revision=revision+1 WHERE singleton;
 INSERT INTO private.place_merges(manual_id,external_id,actor_id,source_history)
 VALUES(_a,_b,_actor,jsonb_build_object(
   'sources',(SELECT jsonb_agg(to_jsonb(s)) FROM public.place_sources s WHERE s.place_id IN (_a,_b)),
   'snapshots',(SELECT jsonb_agg(to_jsonb(s)) FROM public.place_external_info_snapshots s WHERE s.place_id IN (_a,_b))));
 -- B-only groups can lose an older vote or have a report resolved. Capture
 -- them separately without creating a redirect entitlement or a group event.
 INSERT INTO private.place_merge_history(manual_id,group_id,had_manual,original)
   SELECT _a,g.group_id,EXISTS(SELECT 1 FROM public.group_places gp WHERE gp.group_id=g.group_id AND gp.place_id=_a),
     private.capture_place_merge_v1(g.group_id,_a,_b)
   FROM (
     SELECT group_id FROM public.group_places WHERE place_id=_a
     UNION SELECT group_id FROM public.place_data_signal_confirmations WHERE place_id IN (_a,_b)
     UNION SELECT group_id FROM public.place_data_reports WHERE place_id IN (_a,_b)
     UNION SELECT group_id FROM public.place_improvement_candidates WHERE place_id IN (_a,_b)
     UNION SELECT group_id FROM public.group_place_practical_info_history WHERE place_id=_a
   ) g WHERE g.group_id IS NOT NULL;
 FOR _g IN SELECT group_id FROM private.place_merge_history WHERE manual_id=_a AND had_manual ORDER BY group_id LOOP
   SELECT decisions INTO _local.decisions FROM private.place_merge_reviews
     WHERE group_id=_g AND manual_id=_a AND external_id=_b;
   PERFORM private.repoint_group_place_v1(_g,_a,_b,
     CASE WHEN private.place_merge_conflicts_v1(_g,_a,_b)='{}' THEN '{}'::jsonb ELSE _local.decisions END);
 END LOOP;
 PERFORM private.place_merge_references_v1(_a,_b);
 DELETE FROM private.place_merge_writes WHERE tx=txid_current();
 INSERT INTO public.activity(group_id,kind,place_id,payload)
   SELECT h.group_id,'place-merged',_b,jsonb_build_object('text','Två ställen har slagits ihop.')
   FROM private.place_merge_history h WHERE h.manual_id=_a AND h.had_manual AND public.group_is_active(h.group_id);
 RETURN jsonb_build_object('status','merged','placeId',_b);
EXCEPTION
 WHEN lock_not_available OR serialization_failure OR deadlock_detected THEN RETURN _stale;
 WHEN unique_violation THEN RETURN _pending;
 WHEN raise_exception THEN
   IF SQLERRM='PLACE_REVIEW_REQUIRED' THEN RETURN _pending; END IF;
   RAISE;
END $$;
REVOKE ALL ON FUNCTION public.complete_place_merge_v1(uuid,uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_place_merge_v1(uuid,uuid,uuid,uuid,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.list_place_merge_reviews_v1(_group uuid)
RETURNS TABLE(manual_id uuid,external_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT r.manual_id,r.external_id FROM private.place_merge_reviews r
 JOIN public.group_places gp ON gp.place_id=r.manual_id AND gp.group_id=r.group_id
 WHERE r.group_id=_group AND r.suggested AND public.group_is_active(_group)
   AND public.has_group_role(_group,auth.uid(),ARRAY['owner','admin'])
   AND NOT EXISTS(SELECT 1 FROM private.place_merges m WHERE m.manual_id IN (r.manual_id,r.external_id));
$$;
REVOKE ALL ON FUNCTION public.list_place_merge_reviews_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_place_merge_reviews_v1(uuid) TO authenticated;

-- Profile deletion in Matrundan is an anonymising UPDATE before actual
-- account removal. Do not retain actor references in private evidence.
CREATE FUNCTION private.scrub_place_merge_actor_v1() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE private.place_merges SET actor_id=NULL WHERE actor_id=OLD.id;
 UPDATE private.place_merge_reviews SET decided_by=NULL,decisions=NULL,confirmed_at=NULL,version=gen_random_uuid()
   WHERE decided_by=OLD.id;
 UPDATE private.place_merge_history SET original=replace(original::text,to_jsonb(OLD.id)::text,'null')::jsonb
   WHERE position(to_jsonb(OLD.id)::text in original::text)>0;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.scrub_place_merge_actor_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER scrub_place_merge_actor AFTER UPDATE OF deleted_at ON public.profiles
 FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
 EXECUTE FUNCTION private.scrub_place_merge_actor_v1();
COMMIT;
