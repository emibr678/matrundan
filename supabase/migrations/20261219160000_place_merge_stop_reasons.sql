-- #158. Diagnostics only. Every stop in complete_place_merge_v1 now writes a
-- reason code to the server log. The client still gets the same neutral status,
-- so nothing about other groups is revealed. No logic change.
BEGIN;
CREATE OR REPLACE FUNCTION public.complete_place_merge_v1(
 _actor uuid,_group uuid,_review_id uuid,_version uuid,_verified jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 _r private.place_merge_reviews%ROWTYPE; _local private.place_merge_reviews%ROWTYPE;
 _a uuid; _b uuid; _g uuid; _conflicts jsonb; _archived boolean; _ce text;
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
 THEN RAISE LOG 'place_merge_pending reason=% review=%','no_confirmed_admin_in_affected_groups',_review_id; RETURN _pending; END IF;
 IF private.place_merge_reports_pending_v1(_a,_b) THEN RAISE LOG 'place_merge_pending reason=% review=%','open_reports_block',_review_id; RETURN _pending; END IF;
 IF EXISTS(SELECT 1 FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
   WHERE c.contype='f' AND t.relnamespace='public'::regnamespace
   AND c.confrelid IN ('public.places'::regclass,'public.group_places'::regclass)
   AND NOT EXISTS(SELECT 1 FROM pg_trigger tr WHERE tr.tgrelid=c.conrelid
    AND tr.tgname='place_merge_current' AND tr.tgenabled='O'))
 THEN RAISE WARNING 'place_merge_pending reason=% review=%','fk_guard_trigger_missing',_review_id; RETURN _pending; END IF;

 FOR _g IN SELECT group_id FROM public.group_places WHERE place_id=_a ORDER BY group_id LOOP
   SELECT lifecycle_status='archived' INTO STRICT _archived FROM public.groups WHERE id=_g FOR SHARE NOWAIT;
   _conflicts:=private.place_merge_conflicts_v1(_g,_a,_b);
   IF _archived AND _conflicts<>'{}' THEN RAISE LOG 'place_merge_pending reason=% review=%','archived_group_has_conflicts',_review_id; RETURN _pending; END IF;
   IF _g=_group OR _conflicts<>'{}' THEN
     SELECT * INTO _local FROM private.place_merge_reviews
       WHERE group_id=_g AND manual_id=_a AND external_id=_b FOR UPDATE NOWAIT;
     IF NOT FOUND OR _local.confirmed_at IS NULL OR _local.decided_by IS NULL
       OR _local.basis IS DISTINCT FROM private.place_merge_basis_v1(_g,_a,_b,_verified)
       OR NOT private.valid_place_merge_choices_v1(_conflicts,_local.decisions)
     THEN RAISE LOG 'place_merge_pending reason=% review=%','group_decision_incomplete_or_stale',_review_id; RETURN _pending; END IF;
     PERFORM 1 FROM public.memberships WHERE group_id=_g AND user_id=_local.decided_by
       AND status='active' AND role IN ('owner','admin') FOR SHARE NOWAIT;
     IF NOT FOUND THEN RAISE LOG 'place_merge_pending reason=% review=%','deciding_admin_left',_review_id; RETURN _pending; END IF;
     IF _conflicts->'collectionStatus'->>(_local.decisions->>'collectionStatus')='archived'
       AND EXISTS(SELECT 1 FROM public.next_stop_place_proposals WHERE group_id=_g AND place_id IN (_a,_b))
     THEN RAISE LOG 'place_merge_pending reason=% review=%','archive_choice_with_queue_entry',_review_id; RETURN _pending; END IF;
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
 WHEN unique_violation THEN
   GET STACKED DIAGNOSTICS _ce:=CONSTRAINT_NAME;
   RAISE WARNING 'place_merge_pending reason=unique_violation review=% constraint=%',_review_id,coalesce(_ce,'?'); RETURN _pending;
 WHEN raise_exception THEN
   IF SQLERRM='PLACE_REVIEW_REQUIRED' THEN RETURN _pending; END IF;
   RAISE;
END $$;
REVOKE ALL ON FUNCTION public.complete_place_merge_v1(uuid,uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_place_merge_v1(uuid,uuid,uuid,uuid,jsonb) TO service_role;
COMMIT;
