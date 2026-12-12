-- Operator-only refresh/rollback/retention. Included by osm-index-maintenance-512.py.
-- Never installed as an app RPC. Each operation is one SQL statement/transaction.
-- The build is invisible to search until the final validated pointer switch.
DO $maintenance$
DECLARE
  cfg record;
  old_count bigint;
  new_count bigint;
  next_id bigint;
  target_status text;
  target_expected integer;
  oldest bigint;
  retained bigint;
  generation_count integer;
  active_validated timestamptz;
  probe jsonb;
BEGIN
  PERFORM set_config('search_path','pg_catalog',true);
  PERFORM set_config('lock_timeout','15s',true);
  SELECT * INTO STRICT cfg FROM jsonb_to_record(
    convert_from(decode('__CONFIG__','base64'),'UTF8')::jsonb
  ) AS c(action text,expected_active bigint,target bigint,source_hash text,
         source_time timestamptz,expected_count integer,rotate_retired boolean,bootstrap boolean);
  IF cfg.bootstrap IS TRUE THEN
    IF cfg.expected_active IS DISTINCT FROM 0 OR cfg.rotate_retired IS TRUE
      OR cfg.action NOT IN ('begin','append','finish') THEN
      RAISE EXCEPTION 'Invalid bootstrap operation';
    END IF;
  ELSIF cfg.expected_active IS NULL OR cfg.expected_active<=0 THEN
    RAISE EXCEPTION 'Invalid expected active generation';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(516, 1);
  -- No first index may become readable by clients before explicit activation.
  IF cfg.bootstrap IS TRUE AND EXISTS (
    SELECT 1 FROM (VALUES ('anon'),('authenticated'),('service_role')) AS r(role_name)
    WHERE has_schema_privilege(r.role_name,'osm_search_api','USAGE')
      OR has_function_privilege(r.role_name,
        'public.osm_staging_search_v1(double precision,double precision,double precision,text[],integer,jsonb)','EXECUTE')
      OR has_function_privilege(r.role_name,
        'public.osm_staging_search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)','EXECUTE')
      OR has_function_privilege(r.role_name,
        'osm_search_api.search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)','EXECUTE')
  ) THEN RAISE EXCEPTION 'Bootstrap requires closed OSM RPC privileges'; END IF;
  -- A lost HTTP response may arrive after COMMIT. Reconcile under the same
  -- lock before checking the old pointer. A replay must never switch it twice.
  IF cfg.action='finish' AND EXISTS (
    SELECT 1 FROM osm_staging.current_generation c
    JOIN osm_staging.generations g ON g.id=c.generation_id
    WHERE c.singleton AND g.status='active'
      AND g.source_sha256=cfg.source_hash AND g.source_timestamp=cfg.source_time
      AND g.expected_count=cfg.expected_count
      AND (SELECT count(*) FROM osm_staging.places WHERE generation_id=g.id)=cfg.expected_count
      AND (g.id=cfg.expected_active OR EXISTS (
        SELECT 1 FROM osm_staging.generations WHERE id=cfg.expected_active AND status='retired')
        OR (cfg.bootstrap IS TRUE AND
          (SELECT count(*) FROM osm_staging.generations)=1))
  ) THEN RETURN; END IF;
  IF cfg.action='rollback' AND EXISTS (
    SELECT 1 FROM osm_staging.current_generation c JOIN osm_staging.generations g
      ON g.id=c.generation_id WHERE c.singleton AND g.id=cfg.target AND g.status='active'
      AND g.validated_at IS NOT NULL AND g.expected_count>=15000
      AND (SELECT count(*) FROM osm_staging.places WHERE generation_id=g.id)=g.expected_count
      AND EXISTS (SELECT 1 FROM osm_staging.generations WHERE id=cfg.expected_active AND status='retired')
  ) THEN RETURN; END IF;
  IF cfg.bootstrap IS TRUE THEN
    -- First import only. Never replace a live pointer or reuse a different
    -- unfinished generation. A lost response may resume the exact build.
    IF EXISTS (SELECT 1 FROM osm_staging.current_generation)
      OR (SELECT count(*) FROM osm_staging.generations)>1
      OR EXISTS (SELECT 1 FROM osm_staging.generations
        WHERE status<>'building' OR source_sha256 IS DISTINCT FROM cfg.source_hash
          OR source_timestamp IS DISTINCT FROM cfg.source_time
          OR expected_count IS DISTINCT FROM cfg.expected_count) THEN
      RAISE EXCEPTION 'Bootstrap requires an empty index or exact unfinished build';
    END IF;
    old_count:=0;
  ELSE
    IF (SELECT generation_id FROM osm_staging.current_generation WHERE singleton)
         IS DISTINCT FROM cfg.expected_active THEN
      RAISE EXCEPTION 'Active generation changed; inspect before retry';
    END IF;
    SELECT validated_at INTO active_validated FROM osm_staging.generations
      WHERE id=cfg.expected_active AND status='active';
    IF active_validated IS NULL THEN RAISE EXCEPTION 'Invalid active generation'; END IF;
    SELECT count(*) INTO old_count FROM osm_staging.places
      WHERE generation_id=cfg.expected_active;
    IF old_count < 15000 OR NOT EXISTS (SELECT 1 FROM osm_staging.generations
      WHERE id=cfg.expected_active AND expected_count=old_count) THEN
      RAISE EXCEPTION 'Active index is incomplete'; END IF;
  END IF;

  IF cfg.action IN ('begin','append','finish') THEN
    SELECT id INTO next_id FROM osm_staging.generations
      WHERE source_sha256=cfg.source_hash AND source_timestamp=cfg.source_time
        AND expected_count=cfg.expected_count AND status='building';
    IF cfg.source_time > now()+interval '1 hour' OR cfg.source_time < now()-interval '14 days'
      THEN RAISE EXCEPTION 'Source freshness guard failed'; END IF;
    IF cfg.action='begin' AND next_id IS NOT NULL THEN RETURN; END IF;
    IF cfg.action='begin' THEN
    IF EXISTS (SELECT 1 FROM osm_staging.generations
      WHERE status IN ('building','validated') OR source_sha256=cfg.source_hash
        OR source_timestamp>=cfg.source_time) THEN
      RAISE EXCEPTION 'Unfinished, duplicate or non-newer snapshot';
    END IF;
    IF cfg.source_time > now()+interval '1 hour'
      OR cfg.source_time < now()-interval '14 days'
      OR cfg.expected_count NOT BETWEEN 18000 AND 40000
      OR (cfg.bootstrap IS NOT TRUE AND
        (cfg.expected_count < old_count*0.75 OR cfg.expected_count > old_count*1.5))
      OR pg_database_size(current_database()) >= 350000000 THEN
      RAISE EXCEPTION 'Source freshness, count or capacity guard failed';
    END IF;
    -- Only a validated incoming bundle may request rotation. All source
    -- guards above run before deletion. Reserve the building slot in the
    -- same transaction under the same advisory lock as the active pointer.
    SELECT count(*) INTO generation_count FROM osm_staging.generations;
    IF generation_count>=3 THEN
      IF cfg.rotate_retired IS DISTINCT FROM true OR generation_count<>3 THEN
        RAISE EXCEPTION 'Retention cap reached; review retained generations';
      END IF;
      IF active_validated>now()-interval '7 days'
        OR (SELECT count(*) FROM osm_staging.generations WHERE status='retired')<>2 THEN
        RAISE EXCEPTION 'Retention grace or retained generation count prevents rotation';
      END IF;
      SELECT id INTO oldest FROM osm_staging.generations WHERE status='retired'
        ORDER BY validated_at NULLS LAST,id LIMIT 1;
      SELECT id INTO retained FROM osm_staging.generations WHERE status='retired' AND id<>oldest;
      IF oldest IS NULL OR retained IS NULL OR oldest=cfg.expected_active
        OR retained=cfg.expected_active OR EXISTS (
          SELECT 1 FROM osm_staging.generations g WHERE g.id IN (oldest,retained)
          AND (g.validated_at IS NULL OR g.validated_at>active_validated
            OR g.expected_count IS NULL OR g.expected_count<15000
            OR g.expected_count<>(SELECT count(*) FROM osm_staging.places p WHERE p.generation_id=g.id))
        ) THEN RAISE EXCEPTION 'Retained generation is not a complete validated backup'; END IF;
      DELETE FROM osm_staging.generations WHERE id=oldest AND status='retired';
      IF NOT FOUND THEN RAISE EXCEPTION 'Retired generation changed during rotation'; END IF;
    END IF;
    INSERT INTO osm_staging.generations
      (source_timestamp,source_sha256,importer_version,status,expected_count)
    VALUES (cfg.source_time,cfg.source_hash,'refresh-512-v1','building',cfg.expected_count)
    RETURNING id INTO next_id;
    RETURN;
    END IF;
    IF next_id IS NULL THEN RAISE EXCEPTION 'No matching building generation'; END IF;
    IF cfg.action='append' THEN

    WITH source AS (
      SELECT r.* FROM jsonb_to_recordset(
        convert_from(decode('__PAYLOAD__','base64'),'UTF8')::jsonb
      ) AS r(osm_type text,osm_id bigint,name text,amenity text,shop text,
             cuisine_raw text,source_tags jsonb,geometry_json jsonb)
    ), shapes AS (
      SELECT *,extensions.st_geomfromgeojson(geometry_json::text) AS geom FROM source
    ), valid AS (
      SELECT *,extensions.st_pointonsurface(geom) AS point FROM shapes
      WHERE geom IS NOT NULL AND NOT extensions.st_isempty(geom)
        AND extensions.st_isvalid(geom) AND extensions.st_srid(geom)=4326
        AND (amenity IN ('restaurant','fast_food','cafe','pub','bar','food_court',
                         'biergarten','ice_cream') OR shop='bakery')
    )
    INSERT INTO osm_staging.places
      (generation_id,osm_type,osm_id,name,amenity,shop,cuisine_raw,cuisine_tokens,
       source_tags,geometry_approximate,location)
    SELECT next_id,osm_type,osm_id,name,amenity,shop,cuisine_raw,
      ARRAY(SELECT DISTINCT replace(trim(lower(token)),' ','_')
        FROM unnest(string_to_array(coalesce(cuisine_raw,''),';')) AS token
        WHERE trim(token)<>''),
      source_tags,(geometry_json->>'type') NOT IN ('Point','Polygon','MultiPolygon'),
      point::extensions.geography
    FROM valid
    WHERE extensions.st_x(point) BETWEEN 10 AND 25
      AND extensions.st_y(point) BETWEEN 55 AND 70
    ON CONFLICT (generation_id,osm_type,osm_id) DO NOTHING;
    IF (SELECT count(*) FROM osm_staging.places WHERE generation_id=next_id)>cfg.expected_count THEN
      RAISE EXCEPTION 'Building generation exceeds expected count';
    END IF;
    IF pg_database_size(current_database())>=400000000 THEN
      RAISE EXCEPTION 'Conservative database capacity guard failed';
    END IF;
    RETURN;
    END IF;

    SELECT count(*) INTO new_count FROM osm_staging.places WHERE generation_id=next_id;
    IF new_count<>cfg.expected_count THEN
      RAISE EXCEPTION 'Incomplete import: % of %',new_count,cfg.expected_count;
    END IF;
    IF (SELECT count(*) FROM osm_staging.places a
        JOIN osm_staging.places b USING(osm_type,osm_id)
        WHERE a.generation_id=cfg.expected_active AND b.generation_id=next_id)
       < old_count*0.65 THEN
      RAISE EXCEPTION 'Unexpected national identity loss';
    END IF;
    -- Evolving quality gates, not fixed restaurant IDs. Compare large category
    -- and geographic cohorts; tolerate legitimate small/local changes.
    IF EXISTS (
      WITH cohorts AS (
        SELECT generation_id,'category:'||coalesce(nullif(amenity,''),'shop:'||shop) AS key,
          count(*) AS n FROM osm_staging.places
          WHERE generation_id IN (cfg.expected_active,next_id) GROUP BY 1,2
        UNION ALL
        SELECT generation_id,'cell:'||floor(extensions.st_x(location::extensions.geometry)/2)
          ||':'||floor(extensions.st_y(location::extensions.geometry)/2),
          count(*) FROM osm_staging.places
          WHERE generation_id IN (cfg.expected_active,next_id) GROUP BY 1,2
        UNION ALL
        SELECT generation_id,'named',count(*) FROM osm_staging.places
          WHERE generation_id IN (cfg.expected_active,next_id) AND btrim(name)<>''
          GROUP BY 1
        UNION ALL
        SELECT generation_id,'cuisine',count(*) FROM osm_staging.places
          WHERE generation_id IN (cfg.expected_active,next_id) AND cardinality(cuisine_tokens)>0
          GROUP BY 1
        UNION ALL
        SELECT generation_id,'token:'||token.value,count(*) FROM osm_staging.places
          CROSS JOIN LATERAL unnest(cuisine_tokens) AS token(value)
          WHERE generation_id IN (cfg.expected_active,next_id) GROUP BY 1,2
        UNION ALL
        SELECT generation_id,'vegan-only',count(*) FROM osm_staging.places
          WHERE generation_id IN (cfg.expected_active,next_id)
            AND source_tags->>'diet:vegan'='only' GROUP BY 1
        UNION ALL
        SELECT generation_id,'vegetarian-only',count(*) FROM osm_staging.places
          WHERE generation_id IN (cfg.expected_active,next_id)
            AND source_tags->>'diet:vegetarian'='only' GROUP BY 1
      )
      SELECT 1 FROM cohorts a LEFT JOIN cohorts b ON b.key=a.key AND b.generation_id=next_id
      WHERE a.generation_id=cfg.expected_active
        AND (a.n>=100 OR (a.key LIKE 'token:%' AND a.n>=20)
          OR (a.key IN ('vegan-only','vegetarian-only') AND a.n>=10))
        AND coalesce(b.n,0)<a.n*0.75
    ) THEN RAISE EXCEPTION 'Category, geography or tag coverage loss'; END IF;
    IF pg_database_size(current_database())>=400000000 THEN
      RAISE EXCEPTION 'Conservative database capacity guard failed';
    END IF;
  ELSIF cfg.action='discard' THEN
    IF NOT EXISTS (SELECT 1 FROM osm_staging.generations
      WHERE id=cfg.target AND status='building') THEN
      RAISE EXCEPTION 'Only an unfinished building generation may be discarded';
    END IF;
    DELETE FROM osm_staging.generations WHERE id=cfg.target AND status='building';
    RETURN;
  ELSIF cfg.action='rollback' THEN
    IF EXISTS (SELECT 1 FROM osm_staging.generations WHERE status='building') THEN
      RAISE EXCEPTION 'Review unfinished generation before rollback';
    END IF;
    next_id:=cfg.target;
    SELECT status,expected_count INTO target_status,target_expected
      FROM osm_staging.generations WHERE id=next_id AND validated_at IS NOT NULL;
    SELECT count(*) INTO new_count FROM osm_staging.places WHERE generation_id=next_id;
    IF target_status IS DISTINCT FROM 'retired' OR new_count<15000
      OR (target_expected IS NOT NULL AND new_count<>target_expected) THEN
      RAISE EXCEPTION 'Rollback target is not a complete retained generation';
    END IF;
  ELSIF cfg.action='prune' THEN
    -- Separate explicit operator action. Keep active + most recent retained
    -- generation, and allow at least seven days since the last switch.
    IF active_validated>now()-interval '7 days'
      OR (SELECT count(*) FROM osm_staging.generations WHERE status='retired')<>2 THEN
      RAISE EXCEPTION 'Retention grace or retained generation count prevents pruning';
    END IF;
    SELECT id INTO oldest FROM osm_staging.generations WHERE status='retired'
      ORDER BY validated_at,id LIMIT 1;
    IF oldest IS DISTINCT FROM cfg.target THEN
      RAISE EXCEPTION 'Only the oldest retired generation may be pruned';
    END IF;
    DELETE FROM osm_staging.generations WHERE id=oldest AND status='retired';
    RETURN;
  ELSE
    RAISE EXCEPTION 'Unknown index maintenance operation';
  END IF;

  -- Validation and pointer switch are atomic. Existing cursors can keep using
  -- the retired snapshot. Update validated_at to record the most recent switch.
  UPDATE osm_staging.generations SET status='retired' WHERE id=cfg.expected_active;
  UPDATE osm_staging.generations SET status='active',validated_at=now() WHERE id=next_id;
  IF cfg.bootstrap IS TRUE THEN
    INSERT INTO osm_staging.current_generation(singleton,generation_id) VALUES(true,next_id);
  ELSE
    UPDATE osm_staging.current_generation SET generation_id=next_id WHERE singleton;
  END IF;
  -- Verify the actual read contract before committing the new pointer.
  -- No real user identity, group or private data is involved.
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  probe := public.osm_staging_search_v2(
    '[{"id":"stockholm-smoke","mode":"point","lat":59.3,"lng":18.0}]'::jsonb,10,
    '[{"conceptId":"category:restaurang","cuisineTokens":[],"amenities":["restaurant"],"shops":[]}]'::jsonb,
    '[]'::jsonb,20,NULL);
  IF probe->>'status' IS DISTINCT FROM 'ok'
    OR (probe->>'generation')::bigint IS DISTINCT FROM next_id
    OR coalesce(jsonb_array_length(probe->'results'),0)=0 THEN
    RAISE EXCEPTION 'Search smoke failed; pointer switch rolled back';
  END IF;
END;
$maintenance$;

