-- #543: bounded read of the active public OSM snapshot. No group or canonical data.
BEGIN;
CREATE INDEX IF NOT EXISTS osm_places_boundary_geom_idx ON osm_staging.places USING gist ((location::extensions.geometry));
CREATE FUNCTION osm_search_api.map_v1(
  _areas jsonb, _radius_km double precision, _direct jsonb, _related jsonb,
  _bounds jsonb
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _area jsonb;
  _criterion jsonb;
  _geometry extensions.geometry;
  _generation bigint;
  _results jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF jsonb_typeof(_areas) IS DISTINCT FROM 'array'
    OR jsonb_typeof(_direct) IS DISTINCT FROM 'array'
    OR jsonb_typeof(_related) IS DISTINCT FROM 'array'
    OR _radius_km IS NULL OR NOT (_radius_km > 0 AND _radius_km <= 50)
    OR (_bounds IS NOT NULL AND (jsonb_typeof(_bounds) <> 'array' OR jsonb_array_length(_bounds) <> 4 OR NOT coalesce(
      (_bounds->>0)::float8 BETWEEN -180 AND (_bounds->>2)::float8 AND (_bounds->>2)::float8 <= 180 AND
      (_bounds->>1)::float8 BETWEEN -90 AND (_bounds->>3)::float8 AND (_bounds->>3)::float8 <= 90,false)))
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


  SELECT generation_id INTO _generation FROM osm_staging.current_generation WHERE singleton;
  IF _generation IS NULL THEN RAISE EXCEPTION 'No OSM index'; END IF;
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
      AND (_bounds IS NULL OR p.location::extensions.geometry OPERATOR(extensions.&&) extensions.st_makeenvelope(
        (_bounds->>0)::float8,(_bounds->>1)::float8,(_bounds->>2)::float8,(_bounds->>3)::float8,4326))
      AND a.mode = 'point'
      AND extensions.st_dwithin(p.location,a.center,_radius_km * 1000)
    UNION ALL
    SELECT p.osm_type,p.osm_id,a.id,a.mode,
      extensions.st_distance(p.location,a.center)
    FROM areas a JOIN osm_staging.places p ON p.generation_id = _generation
      AND (_bounds IS NULL OR p.location::extensions.geometry OPERATOR(extensions.&&) extensions.st_makeenvelope(
        (_bounds->>0)::float8,(_bounds->>1)::float8,(_bounds->>2)::float8,(_bounds->>3)::float8,4326))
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
    WHERE length(trim(p.name)) > 0 AND p.name <> 'Matställe utan namn'
    LIMIT 6501
  )
  SELECT coalesce(jsonb_agg(jsonb_build_array(osm_type,osm_id,name,amenity,shop,cuisine_raw,
    lat,lng,point_metres,nearest_area_id,area_ids,concept_id,rank)), '[]'::jsonb)
  INTO _results FROM matches;
  IF jsonb_array_length(_results) > 6500 THEN
    RETURN jsonb_build_object('generation',_generation,'overflow',true,'points','[]'::jsonb);
  END IF;
  RETURN jsonb_build_object('generation',_generation,'overflow',false,'points',_results);
END;
$$;
REVOKE ALL ON FUNCTION osm_search_api.map_v1(jsonb,double precision,jsonb,jsonb,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION osm_search_api.map_v1(jsonb,double precision,jsonb,jsonb,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.osm_map_v1(_areas jsonb, _radius_km double precision, _direct jsonb, _related jsonb, _bounds jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT osm_search_api.map_v1(_areas,_radius_km,_direct,_related,_bounds);
$$;
REVOKE ALL ON FUNCTION public.osm_map_v1(jsonb,double precision,jsonb,jsonb,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.osm_map_v1(jsonb,double precision,jsonb,jsonb,jsonb) TO authenticated;
COMMIT;
