-- H3 synthetic contract. Run after the v1 disposable smoke; never on a live DB.
\set ON_ERROR_STOP on
BEGIN;
-- Distinct geographic fixture away from v1's dense Stockholm rows.
INSERT INTO osm_staging.places (
  generation_id,osm_type,osm_id,name,amenity,shop,cuisine_raw,cuisine_tokens,source_tags,location
) SELECT 1,'node',v.id,v.name,v.amenity,v.shop,v.cuisine,v.tokens,v.tags::jsonb,
  extensions.st_setsrid(extensions.st_makepoint(v.lng,v.lat),4326)::extensions.geography
FROM (VALUES
 (900001,'Exact','restaurant',NULL,'pasta',ARRAY['pasta'],'{}',18.50,59.50),
 (900002,'Related','restaurant',NULL,'italian',ARRAY['italian'],'{}',18.501,59.50),
 (900003,'Bakery',NULL,'bakery',NULL,ARRAY[]::text[],'{}',18.505,59.50),
 (900004,'Hole','cafe',NULL,NULL,ARRAY[]::text[],'{}',18.52,59.52),
 (900005,'Vegan only','restaurant',NULL,NULL,ARRAY[]::text[],'{"diet:vegan":"only"}',18.51,59.50),
 (900006,'Vegan options','restaurant',NULL,NULL,ARRAY[]::text[],'{"diet:vegan":"yes"}',18.512,59.50),
 (900007,'Island','cafe',NULL,NULL,ARRAY[]::text[],'{}',18.59,59.59)
) AS v(id,name,amenity,shop,cuisine,tokens,tags,lng,lat);

DO $$
BEGIN
  IF has_schema_privilege('authenticated','osm_staging','USAGE')
    OR has_table_privilege('authenticated','osm_staging.places','SELECT')
    OR has_function_privilege('anon',
      'public.osm_staging_search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)','EXECUTE')
    OR has_function_privilege('anon',
      'osm_search_api.search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)','EXECUTE')
  THEN RAISE EXCEPTION 'H3 ACL leak'; END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
DO $$
DECLARE
  areas jsonb := '[
    {"id":"a","mode":"point","lat":59.5,"lng":18.5},
    {"id":"b","mode":"boundary","lat":59.5,"lng":18.5,"geometry":{
      "type":"MultiPolygon","coordinates":[
        [[[18.48,59.48],[18.55,59.48],[18.55,59.55],[18.48,59.55],[18.48,59.48]],
         [[18.515,59.515],[18.515,59.525],[18.525,59.525],[18.525,59.515],[18.515,59.515]]],
        [[[18.58,59.58],[18.60,59.58],[18.60,59.60],[18.58,59.60],[18.58,59.58]]]
      ]}}
  ]';
  pasta jsonb := '[{"conceptId":"pasta","cuisineTokens":["pasta"],"amenities":[],"shops":[]}]';
  italian jsonb := '[{"conceptId":"italian","cuisineTokens":["italian"],"amenities":[],"shops":[]}]';
  cafe jsonb := '[{"conceptId":"cafe","cuisineTokens":[],"amenities":["cafe"],"shops":[]}]';
  bakery jsonb := '[{"conceptId":"bakery","cuisineTokens":[],"amenities":[],"shops":["bakery"]}]';
  vegan jsonb := '[{"conceptId":"vegan","cuisineTokens":[],"amenities":[],"shops":[],"dietOnly":"vegan"}]';
  r jsonb;
  c jsonb;
BEGIN
  r := public.osm_staging_search_v2(areas,1,pasta,italian,1);
  IF r->'results'->0->>'osmId' <> '900001'
    OR r->'results'->0->>'matchPhase' <> 'direct'
    OR jsonb_array_length(r->'results'->0->'matchingAreaIds') <> 2
    OR r->>'hasMore' <> 'true' OR r->'results'->0->>'nearestAreaId' <> 'a'
  THEN RAISE EXCEPTION 'Mixed area/direct page invalid: %',r; END IF;
  c := r->'cursor';
  r := public.osm_staging_search_v2(areas,1,pasta,italian,1,c);
  IF r->'results'->0->>'osmId' <> '900002'
    OR r->'results'->0->>'matchConceptId' <> 'italian' OR r->>'hasMore' <> 'false'
  THEN RAISE EXCEPTION 'Related page invalid: %',r; END IF;
  BEGIN
    PERFORM public.osm_staging_search_v2(areas,2,pasta,italian,1,c);
    RAISE EXCEPTION 'Changed scope unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%cursor scope mismatch%' THEN RAISE; END IF;
  END;
  r := public.osm_staging_search_v2(areas,1,cafe);
  IF jsonb_array_length(r->'results') <> 1 OR r->'results'->0->>'osmId' <> '900007'
    OR r->'results'->0->>'distanceM' IS NOT NULL
  THEN RAISE EXCEPTION 'Hole/island/boundary distance invalid: %',r; END IF;
  r := public.osm_staging_search_v2(areas,1,bakery);
  IF jsonb_array_length(r->'results') <> 1 OR r->'results'->0->>'osmId' <> '900003'
  THEN RAISE EXCEPTION 'Shop match invalid: %',r; END IF;
  r := public.osm_staging_search_v2(areas,1,vegan);
  IF jsonb_array_length(r->'results') <> 1 OR r->'results'->0->>'osmId' <> '900005'
  THEN RAISE EXCEPTION 'Diet only match invalid: %',r; END IF;
  BEGIN
    PERFORM public.osm_staging_search_v2(areas,1,
      '[{"conceptId":"empty","cuisineTokens":[],"amenities":[],"shops":[]}]');
    RAISE EXCEPTION 'Empty predicate unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Invalid OSM criterion%' THEN RAISE; END IF;
  END;
END $$;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$
BEGIN
  BEGIN
    PERFORM public.osm_staging_search_v2('[]',1,'[]');
    RAISE EXCEPTION 'Missing auth unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Authentication required%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;
ROLLBACK;
\echo 'H3 isolated mixed geography, predicates, cursor and ACL contract OK'
