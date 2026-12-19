-- #158. One group-local handle per pair. Only a trusted server request may
-- create a review. A handle is never evidence of authority or a fresh decision.
BEGIN;
CREATE TABLE private.place_merge_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 group_id uuid NOT NULL REFERENCES public.groups ON DELETE CASCADE,
 manual_id uuid NOT NULL REFERENCES public.places ON DELETE CASCADE,
 external_id uuid NOT NULL REFERENCES public.places ON DELETE CASCADE,
 version uuid NOT NULL DEFAULT gen_random_uuid(),
 basis bytea NOT NULL,
 suggested boolean NOT NULL DEFAULT false,
 decided_by uuid REFERENCES public.profiles ON DELETE SET NULL,
 decisions jsonb,
 confirmed_at timestamptz,
 CHECK (manual_id<>external_id),
 CHECK (decisions IS NULL OR jsonb_typeof(decisions)='object'),
 UNIQUE(group_id,manual_id,external_id)
);
ALTER TABLE private.place_merge_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.place_merge_reviews FROM PUBLIC,anon,authenticated,service_role;

-- A role change, departure or rejoin must not silently revive a decision.
CREATE FUNCTION private.invalidate_place_merge_vote_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE private.place_merge_reviews SET version=gen_random_uuid(),decided_by=NULL,
   decisions=NULL,confirmed_at=NULL
 WHERE group_id=OLD.group_id AND decided_by=OLD.user_id;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION private.invalidate_place_merge_vote_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER invalidate_place_merge_vote
 AFTER DELETE OR UPDATE OF status,role ON public.memberships
 FOR EACH ROW EXECUTE FUNCTION private.invalidate_place_merge_vote_v1();

-- No source group, authors, counts or other groups' choices in this projection.
CREATE FUNCTION private.place_merge_fields_v1(_group uuid,_place uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object(
   'notes',nullif(gp.notes,''),'occasions',nullif(gp.occasions,'{}'::text[]),
   'category',gp.category_override,'cuisines',gp.cuisines_override,
   'symbol',gp.symbol_override,'website',gp.website_override,
   'openingHours',gp.opening_hours_override,'collectionStatus',gp.collection_status
 )) FROM public.group_places gp WHERE gp.group_id=_group AND gp.place_id=_place;
$$;
REVOKE ALL ON FUNCTION private.place_merge_fields_v1(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.place_merge_conflicts_v1(_group uuid,_manual uuid,_external uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(jsonb_object_agg(a.key,jsonb_build_object('manual',a.value,'external',b.value)),'{}')
 FROM jsonb_each(private.place_merge_fields_v1(_group,_manual)) a
 JOIN jsonb_each(private.place_merge_fields_v1(_group,_external)) b USING(key)
 WHERE a.value IS DISTINCT FROM b.value;
$$;
REVOKE ALL ON FUNCTION private.place_merge_conflicts_v1(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Private change detector. Use an opaque random version in client responses.
-- No data from another group participates in this group's version.
CREATE FUNCTION private.place_merge_basis_v1(_group uuid,_manual uuid,_external uuid,_verified jsonb)
RETURNS bytea LANGUAGE sql STABLE SET search_path='' SET timezone='UTC' AS $$
 SELECT sha256(convert_to(jsonb_build_array(
   private.provider_place_version_v1(_verified),
   (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.places p WHERE p.id IN (_manual,_external)),
   (SELECT jsonb_agg(to_jsonb(gp) ORDER BY gp.place_id) FROM public.group_places gp
     WHERE gp.group_id=_group AND gp.place_id IN (_manual,_external)),
   (SELECT jsonb_agg(to_jsonb(q) ORDER BY q.id) FROM public.next_stop_place_proposals q
     WHERE q.group_id=_group AND q.place_id IN (_manual,_external)),
   (SELECT n.revision FROM public.next_stop_plans n WHERE n.group_id=_group),
   (SELECT jsonb_agg(jsonb_build_array(v.id,v.place_id,v.visited_on,v.meal_type,v.is_takeaway) ORDER BY v.id)
     FROM public.visits v JOIN public.visit_group_links l ON l.visit_id=v.id
     WHERE l.group_id=_group AND v.place_id IN (_manual,_external))
 )::text,'UTF8'));
$$;
REVOKE ALL ON FUNCTION private.place_merge_basis_v1(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.place_merge_card_v1(_place uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object('placeId',id,'name',name,'address',address,'city',city,
   'lat',lat,'lng',lng) FROM public.places WHERE id=_place;
$$;
REVOKE ALL ON FUNCTION private.place_merge_card_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- A system invitation is visible only to the group with local differences.
-- An archived A can be reviewed there but can never initiate a global change.
CREATE FUNCTION private.place_merge_reviewable_v1(_group uuid,_manual uuid,_external uuid,_verified jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
 IF private.place_merge_eligible_v1(_group,_manual,_external,_verified) THEN RETURN true; END IF;
 RETURN EXISTS(
   SELECT 1 FROM private.place_merge_reviews own
   JOIN private.place_merge_reviews initiator USING(manual_id,external_id)
   WHERE own.group_id=_group AND own.manual_id=_manual AND own.external_id=_external
     AND own.suggested AND initiator.confirmed_at IS NOT NULL AND initiator.group_id<>_group
     AND EXISTS(SELECT 1 FROM public.group_places WHERE place_id=_manual AND group_id=_group)
     AND EXISTS(SELECT 1 FROM public.group_places WHERE place_id=_external AND group_id=_group)
     AND private.place_merge_eligible_v1(initiator.group_id,_manual,_external,_verified));
END $$;
REVOKE ALL ON FUNCTION private.place_merge_reviewable_v1(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.review_place_merge_v1(
 _actor uuid,_group uuid,_manual uuid,_external uuid,_verified jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 _admin boolean;
 _review private.place_merge_reviews%ROWTYPE;
 _basis bytea;
 _conflicts jsonb := '{}';
BEGIN
 PERFORM private.lock_place_identity_v1();
 PERFORM private.lock_place_group_v1(_actor,_group);
 IF NOT private.place_merge_reviewable_v1(_group,_manual,_external,_verified) THEN
   RETURN jsonb_build_object('status','identity_conflict');
 END IF;
 _admin:=public.has_group_role(_group,_actor,ARRAY['owner','admin']);
 _basis:=private.place_merge_basis_v1(_group,_manual,_external,_verified);
 SELECT * INTO _review FROM private.place_merge_reviews WHERE group_id=_group
   AND manual_id=_manual AND external_id=_external FOR UPDATE;
 IF NOT FOUND THEN
   INSERT INTO private.place_merge_reviews(group_id,manual_id,external_id,basis)
   VALUES(_group,_manual,_external,_basis) RETURNING * INTO _review;
 ELSIF _review.basis IS DISTINCT FROM _basis THEN
   UPDATE private.place_merge_reviews SET basis=_basis,version=gen_random_uuid(),
     decisions=NULL,decided_by=NULL,confirmed_at=NULL
   WHERE id=_review.id RETURNING * INTO _review;
 END IF;
 IF _admin THEN _conflicts:=private.place_merge_conflicts_v1(_group,_manual,_external); END IF;
 RETURN jsonb_build_object('status','ready','reviewId',_review.id,'version',_review.version,
   'manual',private.place_merge_card_v1(_manual),'external',private.place_merge_card_v1(_external),
   'action',CASE WHEN _admin THEN 'confirm' ELSE 'suggest' END,
   'conflicts',coalesce((SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(_conflicts) k),'[]'::jsonb),
   'choices',_conflicts);
END $$;
REVOKE ALL ON FUNCTION public.review_place_merge_v1(uuid,uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.review_place_merge_v1(uuid,uuid,uuid,uuid,jsonb) TO service_role;

CREATE FUNCTION private.valid_place_merge_choices_v1(_conflicts jsonb,_decisions jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE _k text; _v jsonb;
BEGIN
 IF jsonb_typeof(_decisions) IS DISTINCT FROM 'object' OR _conflicts IS NULL THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(_conflicts) k WHERE NOT _decisions ? k) THEN RETURN false; END IF;
 FOR _k,_v IN SELECT * FROM jsonb_each(_decisions) LOOP
   IF NOT _conflicts ? _k THEN RETURN false; END IF;
   IF _k='notes' THEN
     IF _v='"both"'::jsonb THEN CONTINUE; END IF;
     IF jsonb_typeof(_v) IS DISTINCT FROM 'object' OR jsonb_typeof(_v->'combined') IS DISTINCT FROM 'string'
       OR _v-'combined'<>'{}'::jsonb OR length(trim(_v->>'combined')) NOT BETWEEN 1 AND 2000
       OR _v->>'combined' !~ '[^[:space:]]' THEN RETURN false; END IF;
   ELSIF _v NOT IN ('"manual"'::jsonb,'"external"'::jsonb) THEN RETURN false;
   END IF;
 END LOOP;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION private.valid_place_merge_choices_v1(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Store only the actor's own group's decision. The eventual transaction
-- rechecks the complete set of affected groups under the same identity lock.
CREATE OR REPLACE FUNCTION public.decide_place_merge_v1(
 _actor uuid,_group uuid,_review_id uuid,_version uuid,_verified jsonb,_action text,_decisions jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 _r private.place_merge_reviews%ROWTYPE;
 _pending constant jsonb:='{"status":"review_required"}';
 _stale constant jsonb:='{"status":"stale"}';
BEGIN
 PERFORM private.lock_place_identity_v1();
 PERFORM private.lock_place_group_v1(_actor,_group);
 SELECT * INTO _r FROM private.place_merge_reviews WHERE id=_review_id AND group_id=_group FOR UPDATE;
 IF NOT FOUND OR _version IS DISTINCT FROM _r.version THEN RETURN _stale; END IF;
 IF NOT private.place_merge_reviewable_v1(_group,_r.manual_id,_r.external_id,_verified)
    OR _r.basis IS DISTINCT FROM private.place_merge_basis_v1(_group,_r.manual_id,_r.external_id,_verified)
 THEN RETURN _stale; END IF;
 IF _action='suggest' AND _decisions IS NULL THEN
   UPDATE private.place_merge_reviews SET suggested=true WHERE id=_r.id;
   RETURN _pending;
 END IF;
 IF _action IS DISTINCT FROM 'confirm' OR NOT coalesce(public.has_group_role(_group,_actor,ARRAY['owner','admin']),false)
 THEN RETURN _stale; END IF;
 IF NOT private.valid_place_merge_choices_v1(
   private.place_merge_conflicts_v1(_group,_r.manual_id,_r.external_id),_decisions)
 THEN RETURN _stale; END IF;
 IF _r.confirmed_at IS NOT NULL THEN
   IF _r.decisions IS DISTINCT FROM _decisions THEN RETURN _stale; END IF;
 ELSE
   UPDATE private.place_merge_reviews SET suggested=true,decided_by=_actor,
     confirmed_at=now(),decisions=_decisions WHERE id=_r.id;
 END IF;
 -- Re-scan on retry: visit sharing may have introduced a local conflict.
 IF private.place_merge_eligible_v1(_group,_r.manual_id,_r.external_id,_verified) THEN
   INSERT INTO private.place_merge_reviews(group_id,manual_id,external_id,basis,suggested)
     SELECT gp.group_id,_r.manual_id,_r.external_id,
       private.place_merge_basis_v1(gp.group_id,_r.manual_id,_r.external_id,_verified),true
     FROM public.group_places gp WHERE gp.place_id=_r.manual_id AND gp.group_id<>_group
       AND public.group_is_active(gp.group_id)
       AND private.place_merge_conflicts_v1(gp.group_id,_r.manual_id,_r.external_id)<>'{}'
     ON CONFLICT(group_id,manual_id,external_id) DO UPDATE SET suggested=true;
 END IF;
 RETURN _pending;
END $$;
REVOKE ALL ON FUNCTION public.decide_place_merge_v1(uuid,uuid,uuid,uuid,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.decide_place_merge_v1(uuid,uuid,uuid,uuid,jsonb,text,jsonb) TO service_role;
COMMIT;
