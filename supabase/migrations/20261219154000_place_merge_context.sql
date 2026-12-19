BEGIN;
-- Search by an existing member-visible anchor only. A matching external
-- identity must already be known, unique, nearby and address-consistent.
CREATE OR REPLACE FUNCTION public.place_merge_options_v1(_group uuid,_places uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE _options jsonb;
BEGIN
 PERFORM private.assert_place_group_v1(auth.uid(),_group);
 IF coalesce(cardinality(_places),0) NOT BETWEEN 1 AND 100 THEN RETURN '[]'::jsonb; END IF;
 WITH matches AS (
   SELECT a.id AS manual,b.id AS external,a.name,
     count(*) OVER(PARTITION BY a.id) AS alternatives
   FROM public.group_places ga JOIN public.places a ON a.id=ga.place_id
   JOIN public.places b ON b.id<>a.id AND b.lat BETWEEN a.lat-0.002 AND a.lat+0.002
   JOIN public.place_sources s ON s.place_id=b.id AND s.status='active' AND s.provider='geoapify'
   WHERE ga.group_id=_group AND ga.collection_status='active'
     AND private.manual_place_eligible_v1(a.id)
     AND private.normalize_place_identity_v1(a.name)=private.normalize_place_identity_v1(b.name)
     AND private.normalize_place_identity_v1(a.city)=private.normalize_place_identity_v1(b.city)
     AND private.place_address_relation_v1(a.address,b.address)='equal'
     AND private.place_distance_km_v1(a.lat,a.lng,b.lat,b.lng)<=0.15
 ), candidates AS (
   SELECT manual,external,name FROM matches WHERE alternatives=1
   UNION
   SELECT r.manual_id,r.external_id,p.name FROM public.list_place_merge_reviews_v1(_group) r
    JOIN public.places p ON p.id=r.manual_id
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('manualPlaceId',manual,'externalPlaceId',external,
   'name',name) ORDER BY name,manual),'[]'::jsonb) INTO _options FROM candidates
 WHERE manual=ANY(_places) OR (external=ANY(_places) AND EXISTS(
    SELECT 1 FROM public.group_places gp WHERE gp.group_id=_group AND gp.place_id=external));
 RETURN _options;
END $$;
REVOKE ALL ON FUNCTION public.place_merge_options_v1(uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.place_merge_options_v1(uuid,uuid[]) TO authenticated;

-- Only the server can obtain the lookup key. Never look up a client-supplied
-- provider string or disclose why a match was unavailable.
CREATE OR REPLACE FUNCTION public.place_merge_source_v1(
 _actor uuid,_group uuid,_manual uuid DEFAULT NULL,_external uuid DEFAULT NULL,_review uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE _source text; _a uuid:=_manual; _b uuid:=_external;
BEGIN
 PERFORM private.assert_place_group_v1(_actor,_group);
 IF _review IS NOT NULL THEN
   SELECT manual_id,external_id INTO _a,_b FROM private.place_merge_reviews
     WHERE id=_review AND group_id=_group;
   IF NOT FOUND THEN RETURN NULL; END IF;
   IF EXISTS(SELECT 1 FROM private.place_merges m
     JOIN private.place_merge_history h ON h.manual_id=m.manual_id AND h.had_manual AND h.group_id=_group
     JOIN public.group_places gp ON gp.place_id=m.external_id AND gp.group_id=_group
     WHERE m.manual_id=_a AND m.external_id=_b)
   THEN RETURN jsonb_build_object('status','already_merged','placeId',_b); END IF;
 END IF;
 SELECT s.provider_place_id INTO _source FROM public.group_places gp
 JOIN public.places a ON a.id=gp.place_id JOIN public.places b ON b.id=_b
 JOIN public.place_sources s ON s.place_id=b.id AND s.provider='geoapify' AND s.status='active'
 WHERE gp.group_id=_group AND gp.place_id=_a AND private.manual_place_eligible_v1(_a)
 AND (gp.collection_status='active' OR EXISTS(SELECT 1 FROM private.place_merge_reviews r
   WHERE r.manual_id=_a AND r.external_id=_b AND r.group_id=_group AND r.suggested))
 AND private.normalize_place_identity_v1(a.name)=private.normalize_place_identity_v1(b.name)
 AND private.place_address_relation_v1(a.address,b.address)='equal'
 AND private.place_distance_km_v1(a.lat,a.lng,b.lat,b.lng)<=0.15;
 IF _source IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('providerPlaceId',_source);
END $$;
REVOKE ALL ON FUNCTION public.place_merge_source_v1(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.place_merge_source_v1(uuid,uuid,uuid,uuid,uuid) TO service_role;
COMMIT;
