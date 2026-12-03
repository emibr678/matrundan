-- Issue #512: bounded OSM-only catalogue search across up to five areas.
-- Forward migration; leaves the existing v1 schema and generations intact.
-- Live database apply requires separate approval.
BEGIN;
CREATE SCHEMA osm_search_api;
REVOKE ALL ON SCHEMA osm_search_api FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA osm_search_api TO authenticated;

-- Only the isolated ODbL index is queried. No group or canonical tables.
-- The server must supply provider-verified boundary geometry, never UI geometry.
-- Direct Data API calls can query public OSM data only, within these bounds.
CREATE FUNCTION osm_search_api.search_v2(
  _areas jsonb, _radius_km double precision, _direct jsonb, _related jsonb,
  _limit integer, _cursor jsonb
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _area jsonb;
  _criterion jsonb;
  _geometry extensions.geometry;
  _generation bigint;
  _fingerprint text;
  _results jsonb;
  _next jsonb;
  _has_more boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF jsonb_typeof(_areas) IS DISTINCT FROM 'array'
    OR jsonb_typeof(_direct) IS DISTINCT FROM 'array'
    OR jsonb_typeof(_related) IS DISTINCT FROM 'array'
    OR _radius_km IS NULL OR NOT (_radius_km > 0 AND _radius_km <= 50)
    OR _limit IS NULL OR _limit NOT BETWEEN 1 AND 20
    OR pg_column_size(_areas) > 2000000
    OR pg_column_size(_direct) + pg_column_size(_related) > 16000
  THEN RAISE EXCEPTION 'Invalid bounded OSM search'; END IF;
  IF jsonb_array_length(_areas) NOT BETWEEN 1 AND 5
    OR jsonb_array_length(_direct) <> 1
    OR jsonb_array_length(_related) > 5
  THEN RAISE EXCEPTION 'Invalid bounded OSM search'; END IF;
  IF (SELECT count(DISTINCT value->>'id') FROM jsonb_array_elements(_areas))
    <> jsonb_array_length(_areas)
  THEN RAISE EXCEPTION 'Invalid OSM area identity'; END IF;

  FOR _area IN SELECT value FROM jsonb_array_elements(_areas) LOOP
    IF coalesce(length(_area->>'id'),0) NOT BETWEEN 1 AND 120
      OR coalesce(_area->>'mode','') NOT IN ('point','boundary')
      OR NOT coalesce((_area->>'lat')::double precision BETWEEN -90 AND 90,false)
      OR NOT coalesce((_area->>'lng')::double precision BETWEEN -180 AND 180,false)
    THEN RAISE EXCEPTION 'Invalid OSM area'; END IF;
    IF _area->>'mode' = 'boundary' THEN
      IF jsonb_typeof(_area->'geometry') IS DISTINCT FROM 'object'
        OR coalesce(_area->'geometry'->>'type','') NOT IN ('Polygon','MultiPolygon')
      THEN RAISE EXCEPTION 'Invalid OSM boundary'; END IF;
      _geometry := extensions.st_setsrid(
        extensions.st_geomfromgeojson((_area->'geometry')::text),4326);
      IF _geometry IS NULL OR extensions.st_isempty(_geometry)
        OR extensions.st_npoints(_geometry) > 50000
        OR NOT extensions.st_isvalid(_geometry)
        OR NOT extensions.st_coveredby(_geometry,
          extensions.st_makeenvelope(-180,-90,180,90,4326))
      THEN RAISE EXCEPTION 'Invalid OSM boundary'; END IF;
    END IF;
  END LOOP;

  FOR _criterion IN SELECT value FROM jsonb_array_elements(_direct || _related) LOOP
    IF coalesce(length(_criterion->>'conceptId'),0) NOT BETWEEN 1 AND 120
      OR jsonb_typeof(_criterion->'cuisineTokens') IS DISTINCT FROM 'array'
      OR jsonb_typeof(_criterion->'amenities') IS DISTINCT FROM 'array'
      OR jsonb_typeof(_criterion->'shops') IS DISTINCT FROM 'array'
      OR (_criterion ? 'dietOnly' AND
          coalesce(_criterion->>'dietOnly','') NOT IN ('vegetarian','vegan'))
    THEN RAISE EXCEPTION 'Invalid OSM criterion'; END IF;
    IF jsonb_array_length(_criterion->'cuisineTokens') > 40
      OR jsonb_array_length(_criterion->'amenities') > 10
      OR jsonb_array_length(_criterion->'shops') > 10
      OR (jsonb_array_length(_criterion->'cuisineTokens')
          + jsonb_array_length(_criterion->'amenities')
          + jsonb_array_length(_criterion->'shops') = 0
          AND NOT (_criterion ? 'dietOnly'))
    THEN RAISE EXCEPTION 'Invalid OSM criterion'; END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(
        (_criterion->'cuisineTokens') || (_criterion->'amenities') || (_criterion->'shops')
      ) AS token(value)
      WHERE jsonb_typeof(value) IS DISTINCT FROM 'string'
        OR length(value #>> '{}') NOT BETWEEN 1 AND 64
    ) THEN RAISE EXCEPTION 'Invalid OSM token'; END IF;
  END LOOP;

  _fingerprint := md5(jsonb_build_array(_areas,_radius_km,_direct,_related)::text);
  SELECT generation_id INTO _generation FROM osm_staging.current_generation WHERE singleton;
  IF _generation IS NULL THEN
    RETURN jsonb_build_object('status','not_loaded','results','[]'::jsonb,'hasMore',false);
  END IF;
  IF _cursor IS NOT NULL AND _cursor <> 'null'::jsonb THEN
    IF jsonb_typeof(_cursor) IS DISTINCT FROM 'object'
      OR (_cursor->>'s') IS DISTINCT FROM _fingerprint
      OR NOT coalesce((_cursor->>'g')::bigint > 0,false)
      OR NOT coalesce((_cursor->>'r')::integer BETWEEN 0 AND 1,false)
      OR NOT coalesce((_cursor->>'d')::double precision BETWEEN 0 AND 21000000,false)
      OR coalesce(_cursor->>'t','') NOT IN ('node','way','relation')
      OR NOT coalesce((_cursor->>'i')::bigint > 0,false)
    THEN RAISE EXCEPTION 'OSM search cursor scope mismatch'; END IF;
    _generation := (_cursor->>'g')::bigint;
    IF NOT EXISTS (SELECT 1 FROM osm_staging.generations
      WHERE id = _generation AND status IN ('active','retired'))
    THEN RAISE EXCEPTION 'OSM cursor generation no longer available'; END IF;
  END IF;

  WITH areas AS MATERIALIZED (
    SELECT value->>'id' AS id, value->>'mode' AS mode,
      extensions.st_setsrid(extensions.st_makepoint(
        (value->>'lng')::double precision,(value->>'lat')::double precision
      ),4326)::extensions.geography AS center,
      CASE WHEN value->>'mode' = 'boundary' THEN extensions.st_setsrid(
        extensions.st_geomfromgeojson((value->'geometry')::text),4326)
      END AS boundary
    FROM jsonb_array_elements(_areas)
  ), criteria AS MATERIALIZED (
    SELECT value AS criterion, 0 AS rank, ord
    FROM jsonb_array_elements(_direct) WITH ORDINALITY AS x(value,ord)
    UNION ALL
    SELECT value,1,ord FROM jsonb_array_elements(_related) WITH ORDINALITY AS x(value,ord)
  ), matched_areas AS (
    SELECT p.osm_type,p.osm_id,a.id,a.mode,
      extensions.st_distance(p.location,a.center) AS metres
    FROM areas a JOIN osm_staging.places p ON p.generation_id = _generation
      AND a.mode = 'point'
      AND extensions.st_dwithin(p.location,a.center,_radius_km * 1000)
    UNION ALL
    SELECT p.osm_type,p.osm_id,a.id,a.mode,
      extensions.st_distance(p.location,a.center)
    FROM areas a JOIN osm_staging.places p ON p.generation_id = _generation
      AND a.mode = 'boundary'
      AND extensions.st_covers(a.boundary,p.location::extensions.geometry)
  ), area_union AS (
    SELECT osm_type,osm_id,
      array_agg(id ORDER BY id) AS area_ids,
      (array_agg(id ORDER BY (mode <> 'point'),metres,id))[1] AS nearest_area_id,
      min(metres) FILTER (WHERE mode = 'point') AS point_metres,
      coalesce(min(metres) FILTER (WHERE mode = 'point'),min(metres)) AS sort_metres
    FROM matched_areas GROUP BY osm_type,osm_id
  ), matches AS (
    SELECT p.osm_type,p.osm_id,p.name,p.amenity,p.shop,p.cuisine_raw,
      extensions.st_y(p.location::extensions.geometry) AS lat,
      extensions.st_x(p.location::extensions.geometry) AS lng,
      a.area_ids,a.nearest_area_id,a.point_metres,a.sort_metres,
      c.rank,c.criterion->>'conceptId' AS concept_id
    FROM area_union a
    JOIN osm_staging.places p ON p.generation_id = _generation
      AND p.osm_type = a.osm_type AND p.osm_id = a.osm_id
    CROSS JOIN LATERAL (
      SELECT criteria.rank,criteria.criterion FROM criteria
      WHERE p.cuisine_tokens && ARRAY(
          SELECT jsonb_array_elements_text(criteria.criterion->'cuisineTokens'))
        OR (criteria.criterion->'amenities') ? p.amenity
        OR (criteria.criterion->'shops') ? p.shop
        OR (criteria.criterion ? 'dietOnly' AND
          p.source_tags->>('diet:' || (criteria.criterion->>'dietOnly')) = 'only')
      ORDER BY criteria.rank,criteria.ord LIMIT 1
    ) c
  ), ordered AS (
    SELECT * FROM matches
    WHERE _cursor IS NULL OR _cursor = 'null'::jsonb
      OR (rank,sort_metres,osm_type,osm_id) >
        ((_cursor->>'r')::integer,(_cursor->>'d')::double precision,
         _cursor->>'t',(_cursor->>'i')::bigint)
    ORDER BY rank,sort_metres,osm_type,osm_id LIMIT _limit+1
  ), page AS (
    SELECT * FROM ordered ORDER BY rank,sort_metres,osm_type,osm_id LIMIT _limit
  )
  SELECT coalesce((SELECT jsonb_agg(jsonb_build_object(
      'osmType',osm_type,'osmId',osm_id,'name',name,'amenity',amenity,
      'shop',shop,'cuisine',cuisine_raw,'lat',lat,'lng',lng,
      'distanceM',point_metres,'nearestAreaId',nearest_area_id,'matchingAreaIds',area_ids,
      'matchConceptId',concept_id,'matchPhase',CASE rank WHEN 0 THEN 'direct' ELSE 'related' END
    ) ORDER BY rank,sort_metres,osm_type,osm_id) FROM page),'[]'::jsonb),
    (SELECT count(*) > _limit FROM ordered),
    (SELECT jsonb_build_object('g',_generation,'s',_fingerprint,'r',rank,
      'd',sort_metres,'t',osm_type,'i',osm_id) FROM page
      ORDER BY rank DESC,sort_metres DESC,osm_type DESC,osm_id DESC LIMIT 1)
  INTO _results,_has_more,_next;
  RETURN jsonb_build_object('status','ok','generation',_generation,'results',_results,
    'hasMore',_has_more,'cursor',CASE WHEN _has_more THEN _next ELSE NULL END);
END;
$$;
REVOKE ALL ON FUNCTION osm_search_api.search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION osm_search_api.search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.osm_staging_search_v2(
  _areas jsonb, _radius_km double precision, _direct jsonb, _related jsonb DEFAULT '[]',
  _limit integer DEFAULT 20, _cursor jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT osm_search_api.search_v2(_areas,_radius_km,_direct,_related,_limit,_cursor);
$$;
REVOKE ALL ON FUNCTION public.osm_staging_search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.osm_staging_search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)
  TO authenticated;
COMMIT;
