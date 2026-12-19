BEGIN;

-- Keep the existing implementation for SECURITY DEFINER group creation and
-- the checked admin writer below. Stale clients must refresh before replacing.
REVOKE ALL ON FUNCTION public.replace_group_search_settings(uuid,jsonb,integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.replace_group_search_settings_checked(
  _group_id uuid, _areas jsonb, _default_radius_km integer,
  _expected_ids text[], _expected_radius integer
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _current_radius integer;
  _current_ids text[];
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.has_group_role(_group_id,auth.uid(),ARRAY['owner','admin']),false) THEN
    RAISE EXCEPTION 'Endast ägare eller admin kan ändra sökområden';
  END IF;
  SELECT default_search_radius_km INTO _current_radius FROM public.groups WHERE id=_group_id FOR UPDATE;
  SELECT coalesce(array_agg(provider_place_id ORDER BY sort_order,created_at),ARRAY[]::text[])
    INTO _current_ids FROM public.group_search_areas WHERE group_id=_group_id;
  IF _current_ids IS DISTINCT FROM _expected_ids OR _current_radius IS DISTINCT FROM _expected_radius THEN
    RAISE EXCEPTION 'Gruppens sökområden har ändrats. Ladda om och försök igen.';
  END IF;
  PERFORM public.replace_group_search_settings(_group_id,_areas,_default_radius_km);
END;
$$;
REVOKE ALL ON FUNCTION public.replace_group_search_settings_checked(uuid,jsonb,integer,text[],integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_group_search_settings_checked(uuid,jsonb,integer,text[],integer) TO authenticated;

-- Only the server can supply the actor and provider-verified fields.
CREATE OR REPLACE FUNCTION public.save_first_search_area_v1(
  _group_id uuid, _actor uuid, _area jsonb, _radius integer, _expected_radius integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _g public.groups%ROWTYPE;
  _row public.group_search_areas%ROWTYPE;
  _mode text := _area->>'searchMode';
BEGIN
  SELECT * INTO _g FROM public.groups WHERE id=_group_id FOR UPDATE;
  IF NOT FOUND OR _actor IS NULL OR NOT coalesce(public.group_is_active(_group_id),false) THEN
    RAISE EXCEPTION 'Gruppen är inte tillgänglig';
  END IF;
  PERFORM 1 FROM public.memberships WHERE group_id=_group_id AND user_id=_actor FOR SHARE;
  IF NOT FOUND OR NOT coalesce(public.has_membership(_group_id,_actor),false) THEN
    RAISE EXCEPTION 'Medlemskap krävs';
  END IF;
  IF EXISTS (SELECT 1 FROM public.group_search_areas WHERE group_id=_group_id)
    OR nullif(btrim(_g.home_location_label),'') IS NOT NULL OR _g.home_location_place_id IS NOT NULL
    OR _g.home_lat IS NOT NULL OR _g.home_lng IS NOT NULL
    OR _g.default_search_radius_km IS DISTINCT FROM _expected_radius THEN
    RETURN NULL;
  END IF;
  IF NOT coalesce(
    _mode IN ('point','boundary') AND length(btrim(_area->>'label')) BETWEEN 2 AND 180
    AND length(btrim(_area->>'placeId')) BETWEEN 1 AND 240
    AND ((_mode='point' AND _radius IN (1,2,3,5,10,25,50) AND NOT public.search_area_label_is_broad(_area->>'label'))
      OR (_mode='boundary' AND _radius IS NULL AND _area->>'resultType' IN
        ('municipality','county','state','region','city','town','village','locality','suburb','district','neighbourhood','quarter'))),false)
  THEN RAISE EXCEPTION 'Ogiltigt sökområde'; END IF;
  INSERT INTO public.group_search_areas(group_id,label,lat,lng,provider,provider_place_id,search_mode,result_type,sort_order)
    VALUES (_group_id,_area->>'label',(_area->>'lat')::float8,(_area->>'lng')::float8,'geoapify',
      _area->>'placeId',_mode,_area->>'resultType',0) RETURNING * INTO _row;
  UPDATE public.groups SET home_location_label=_row.label, home_lat=_row.lat, home_lng=_row.lng,
    home_location_provider=_row.provider, home_location_place_id=_row.provider_place_id,
    default_search_radius_km=coalesce(_radius,default_search_radius_km), updated_at=now()
    WHERE id=_group_id;
  RETURN _row.id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_first_search_area_v1(uuid,uuid,jsonb,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_first_search_area_v1(uuid,uuid,jsonb,integer,integer) TO service_role;
COMMIT;
