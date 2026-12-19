-- #158. Internal checks only. The caller must supply a fresh server lookup,
-- recheck membership/role and repeat the check under the identity lock.
BEGIN;
CREATE FUNCTION private.place_merge_eligible_v1(
  _group uuid, _manual uuid, _external uuid, _verified jsonb
) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
  _osm text := (_verified->>'osmType') || ':' || (_verified->>'osmId');
  _source public.place_sources%ROWTYPE;
BEGIN
  IF _manual IS NULL OR _external IS NULL OR _manual=_external OR NOT EXISTS (
    SELECT 1 FROM public.group_places gp
    WHERE gp.group_id=_group AND gp.place_id=_manual AND gp.collection_status='active'
      AND public.group_is_active(_group)
  ) THEN RETURN false; END IF;
  PERFORM private.validate_provider_data_v1(_verified);

  SELECT * INTO _source FROM public.place_sources
  WHERE place_id=_external AND provider='geoapify' AND status='active'
    AND provider_place_id=_verified->>'externalId';
  IF NOT FOUND THEN RETURN false; END IF;
  IF ((_source.raw->>'osmType' IS NOT NULL OR _source.raw->>'osmId' IS NOT NULL)
      AND (_source.raw->>'osmType',_source.raw->>'osmId') IS DISTINCT FROM
          (_verified->>'osmType',_verified->>'osmId'))
    OR EXISTS (
      SELECT 1 FROM public.place_sources s WHERE s.status='active' AND
      ((s.place_id=_external AND s.provider NOT IN ('geoapify','openstreetmap'))
        OR (s.provider='openstreetmap' AND (
          (s.place_id=_external AND s.provider_place_id IS DISTINCT FROM _osm)
          OR (s.provider_place_id=_osm AND s.place_id<>_external))))
    ) THEN RETURN false; END IF;

  -- Both stored places must still match the business returned by the source.
  -- Never treat a changed tenant at the same address as the old business.
  IF NOT EXISTS (
    SELECT 1 FROM public.places p WHERE p.id=_external
      AND private.normalize_place_identity_v1(p.name)=private.normalize_place_identity_v1(_verified->>'name')
      AND private.normalize_place_identity_v1(p.city)=private.normalize_place_identity_v1(_verified->>'city')
      AND private.normalize_place_identity_v1(p.city)<>''
      AND private.place_address_relation_v1(p.address,_verified->>'address')='equal'
      AND private.place_distance_km_v1(p.lat,p.lng,(_verified->>'lat')::float8,(_verified->>'lng')::float8)<=0.15
  ) THEN RETURN false; END IF;

  -- Recheck ambiguity on the server, including for previously issued reviews.
  IF EXISTS (
    SELECT 1 FROM public.places a
    JOIN public.places b ON b.id<>_external AND b.lat BETWEEN a.lat-0.002 AND a.lat+0.002
    JOIN public.place_sources s ON s.place_id=b.id AND s.status='active' AND s.provider='geoapify'
    WHERE a.id=_manual
      AND private.normalize_place_identity_v1(a.name)=private.normalize_place_identity_v1(b.name)
      AND private.normalize_place_identity_v1(a.city)=private.normalize_place_identity_v1(b.city)
      AND private.place_address_relation_v1(a.address,b.address)='equal'
      AND private.place_distance_km_v1(a.lat,a.lng,b.lat,b.lng)<=0.15
  ) THEN RETURN false; END IF;

  RETURN EXISTS(
    SELECT 1 FROM private.place_identity_candidates_v1(_group,_verified) c
    JOIN public.places p ON p.id=c.place_id
    WHERE c.place_id=_manual AND c.eligible AND c.projection->>'canConfirmSource'='true'
      AND private.normalize_place_identity_v1(p.city)=private.normalize_place_identity_v1(_verified->>'city')
      AND private.place_address_relation_v1(p.address,_verified->>'address')='equal'
  );
END;
$$;
REVOKE ALL ON FUNCTION private.place_merge_eligible_v1(uuid,uuid,uuid,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
-- Check again under locks. A collision is not proof that a report was
-- resolved. Only the affected group may act on its ordinary report queue.
CREATE FUNCTION private.place_merge_reports_pending_v1(_manual uuid,_external uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(
   SELECT 1 FROM public.place_data_reports r
   WHERE r.place_id IN (_manual,_external) AND r.osm_submission_state='submitting'
 ) OR EXISTS(
   SELECT 1 FROM public.place_data_reports r
   WHERE r.place_id IN (_manual,_external) AND r.created_by IS NOT NULL
     AND r.status IN ('open','ready_for_osm')
   GROUP BY r.group_id,r.category,r.created_by HAVING count(DISTINCT r.place_id)>1
 );
$$;
REVOKE ALL ON FUNCTION private.place_merge_reports_pending_v1(uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
