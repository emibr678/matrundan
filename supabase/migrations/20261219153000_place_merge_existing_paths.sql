-- #158. Preserve signatures, ACLs and existing search / visit validations.

BEGIN;

CREATE OR REPLACE FUNCTION public.find_reusable_manual_place_candidates_v1(_group_id uuid, _name text, _address text, _city text, _lat double precision, _lng double precision, _category text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _name_normalized text := public.normalize_place_match_text_v1(_name);
  _address_normalized text := public.normalize_place_match_text_v1(_address);
  _city_normalized text := public.normalize_place_match_text_v1(_city);
  _result jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.group_is_active(_group_id) THEN
    RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas';
  END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte aktiv medlem i gruppen';
  END IF;
  IF length(_name_normalized) < 2 THEN
    RETURN '[]'::jsonb;
  END IF;
  IF _lat IS NULL OR _lng IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  IF _lat NOT BETWEEN -90 AND 90 OR _lng NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'Ogiltig kartposition';
  END IF;
  IF _category IS NOT NULL
     AND _category NOT IN ('restaurang','café','bageri','snabbmat','pub','matvagn') THEN
    RAISE EXCEPTION 'Ogiltig kategori';
  END IF;

  WITH nearby AS (
    SELECT
      p.id,
      p.name,
      p.category,
      COALESCE(p.address, '') AS address,
      COALESCE(p.area, '') AS area,
      COALESCE(p.city, '') AS city,
      p.lat,
      p.lng,
      target_gp.collection_status AS target_collection_status,
      public.normalize_place_match_text_v1(p.name) AS candidate_name,
      public.normalize_place_match_text_v1(p.address) AS candidate_address,
      public.normalize_place_match_text_v1(p.city) AS candidate_city,
      2 * 6371 * asin(
        sqrt(
          least(
            1::double precision,
            greatest(
              0::double precision,
              power(sin(radians(_lat - p.lat) / 2), 2)
              + cos(radians(p.lat))
                * cos(radians(_lat))
                * power(sin(radians(_lng - p.lng) / 2), 2)
            )
          )
        )
      ) AS distance_km
    FROM public.places p
    LEFT JOIN public.group_places target_gp
      ON target_gp.group_id = _group_id
     AND target_gp.place_id = p.id
    WHERE NOT EXISTS(SELECT 1 FROM private.place_merges m WHERE m.manual_id=p.id)
      AND p.lat IS NOT NULL
      AND p.lng IS NOT NULL
      -- Billig bounding-box före Haversine. Slutgränsen sätts fortfarande av
      -- distance_km nedan, så boxen avgör aldrig en match i sig.
      AND p.lat BETWEEN _lat - 0.003 AND _lat + 0.003
      AND p.lng BETWEEN _lng - 0.006 AND _lng + 0.006
      AND NOT EXISTS (
        SELECT 1
        FROM public.place_sources ps
        WHERE ps.place_id = p.id
          AND ps.status = 'active'
      )
  ), matched AS (
    SELECT
      n.*,
      (n.candidate_name = _name_normalized) AS same_name,
      (
        _address_normalized <> ''
        AND n.candidate_address <> ''
        AND n.candidate_address = _address_normalized
        AND (
          _city_normalized = ''
          OR n.candidate_city = ''
          OR n.candidate_city = _city_normalized
        )
      ) AS same_address,
      (
        length(n.candidate_name) >= 4
        AND length(_name_normalized) >= 4
        AND (
          n.candidate_name = _name_normalized
          OR n.candidate_name LIKE _name_normalized || ' %'
          OR _name_normalized LIKE n.candidate_name || ' %'
        )
      ) AS related_name
    FROM nearby n
    WHERE n.distance_km <= 0.15
  ), ranked AS (
    SELECT
      m.*,
      CASE
        WHEN m.same_name AND (m.same_address OR m.distance_km <= 0.05) THEN 'exact'
        ELSE 'similar'
      END AS match_kind
    FROM matched m
    WHERE
      (
        m.same_name
        AND (m.same_address OR m.distance_km <= 0.10)
      )
      OR (
        m.related_name
        AND m.distance_km <= 0.10
        AND (m.same_address OR m.distance_km <= 0.05)
      )
    ORDER BY
      CASE WHEN m.same_name AND (m.same_address OR m.distance_km <= 0.05) THEN 0 ELSE 1 END,
      m.distance_km,
      m.name
    LIMIT 5
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'placeId', r.id,
        'name', r.name,
        'category', r.category,
        'address', r.address,
        'area', NULLIF(r.area, ''),
        'city', r.city,
        'lat', r.lat,
        'lng', r.lng,
        'distanceKm', round(r.distance_km::numeric, 3),
        'matchKind', r.match_kind,
        'groupStatus', COALESCE(r.target_collection_status, 'not_linked')
      )
      ORDER BY
        CASE r.match_kind WHEN 'exact' THEN 0 ELSE 1 END,
        r.distance_km,
        r.name
    ),
    '[]'::jsonb
  )
  INTO _result
  FROM ranked r;

  RETURN _result;
END;
$function$;

REVOKE ALL ON FUNCTION public.find_reusable_manual_place_candidates_v1(uuid, text, text, text, double precision, double precision, text) FROM PUBLIC,anon,authenticated;

GRANT EXECUTE ON FUNCTION public.find_reusable_manual_place_candidates_v1(uuid, text, text, text, double precision, double precision, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_visit_v1(_group_id uuid, _visit_id uuid, _visited_on date, _meal_type text, _participant_ids uuid[], _is_takeaway boolean DEFAULT false, _guests jsonb DEFAULT '[]'::jsonb, _removed_guest_ids uuid[] DEFAULT '{}'::uuid[], _update_own_review boolean DEFAULT false, _review_id uuid DEFAULT NULL::uuid, _review_overall numeric DEFAULT NULL::numeric, _review_taste smallint DEFAULT NULL::smallint, _review_value smallint DEFAULT NULL::smallint, _review_service smallint DEFAULT NULL::smallint, _review_atmosphere smallint DEFAULT NULL::smallint, _review_comment text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _place_id uuid;
  _old_meal_type text;
  _normalized_takeaway boolean;
  _guest_count integer;
  _old_scoreless boolean;
  _new_scoreless boolean;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.group_is_active(_group_id) THEN RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas'; END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN RAISE EXCEPTION 'Du är inte aktiv medlem i gruppen'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('visit-edit:' || _visit_id::text, 0));

  SELECT visit.place_id, visit.meal_type INTO _place_id, _old_meal_type
  FROM public.visits visit
  WHERE visit.id = _visit_id
  FOR UPDATE;

  IF _place_id IS NULL THEN RAISE EXCEPTION 'Besök saknas'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.visits visit WHERE visit.id = _visit_id AND visit.created_by = _uid) THEN
    RAISE EXCEPTION 'Bara den som registrerade besöket kan redigera det';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.visit_group_links link
    WHERE link.visit_id = _visit_id AND link.group_id = _group_id
  ) THEN
    RAISE EXCEPTION 'Besöket finns inte i gruppen';
  END IF;

  -- Shared groups must not enumerate or mutate the original group's private guests.
  IF NOT EXISTS (
    SELECT 1 FROM public.visit_group_links link
    WHERE link.visit_id = _visit_id AND link.group_id = _group_id AND link.link_type = 'original'
  ) AND (COALESCE(_guests, '[]'::jsonb) <> '[]'::jsonb
         OR cardinality(COALESCE(_removed_guest_ids, '{}'::uuid[])) > 0) THEN
    RAISE EXCEPTION 'Gäster kan bara redigeras från originalgruppen';
  END IF;

  IF _meal_type NOT IN ('frukost', 'lunch', 'fika', 'middag', 'dryck', 'kväll')
     OR (_meal_type = 'kväll' AND _old_meal_type <> 'kväll') THEN
    RAISE EXCEPTION 'Ogiltigt tillfälle';
  END IF;

  _normalized_takeaway := CASE WHEN _meal_type = 'dryck' THEN false ELSE COALESCE(_is_takeaway, false) END;
  _old_scoreless := _old_meal_type = 'dryck';
  _new_scoreless := _meal_type = 'dryck';

  IF NOT (_uid = ANY(COALESCE(_participant_ids, '{}'::uuid[]))) THEN
    RAISE EXCEPTION 'Den som registrerade besöket måste vara deltagare';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(_participant_ids, '{}'::uuid[])) AS participant(user_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.memberships membership
      WHERE membership.group_id = _group_id
        AND membership.user_id = participant.user_id
        AND membership.status IN ('active', 'left')
    )
  ) THEN
    RAISE EXCEPTION 'Deltagarlistan innehåller en person som inte hör till gruppen';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(_participant_ids, '{}'::uuid[])) AS participant(user_id)
    JOIN public.visit_participation_self_corrections correction
      ON correction.visit_id = _visit_id
     AND correction.user_id = participant.user_id
     AND correction.status = 'declined'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.visit_participants current_participant
      WHERE current_participant.visit_id = _visit_id AND current_participant.user_id = participant.user_id
    )
  ) THEN
    RAISE EXCEPTION 'En vald deltagare har själv markerat att hen inte var med';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.visits candidate
    WHERE candidate.id <> _visit_id
      AND NOT EXISTS (
        SELECT 1 FROM private.place_merge_visit_pairs pair
        JOIN public.visits current_visit ON current_visit.id=_visit_id
        WHERE ((pair.moved=_visit_id AND pair.retained=candidate.id)
            OR (pair.retained=_visit_id AND pair.moved=candidate.id))
          AND (current_visit.visited_on,current_visit.meal_type,current_visit.is_takeaway)
            = (pair.visited_on,pair.meal_type,pair.takeaway)
          AND (pair.visited_on,pair.meal_type,pair.takeaway)
            = (_visited_on,_meal_type,_normalized_takeaway)
      )
      AND candidate.place_id = _place_id
      AND candidate.visited_on = _visited_on
      AND candidate.meal_type = _meal_type
      AND candidate.is_takeaway = _normalized_takeaway
      AND EXISTS (
        SELECT 1 FROM public.visit_participants participant
        WHERE participant.visit_id = candidate.id AND participant.user_id = _uid
      )
      AND EXISTS (
        SELECT 1
        FROM public.visit_group_links access_link
        JOIN public.groups access_group ON access_group.id = access_link.group_id AND access_group.lifecycle_status = 'active'
        JOIN public.memberships access_membership
          ON access_membership.group_id = access_link.group_id
         AND access_membership.user_id = _uid
         AND access_membership.status = 'active'
        WHERE access_link.visit_id = candidate.id
      )
  ) THEN
    RAISE EXCEPTION 'Det finns redan ett annat besök med samma datum, tillfälle och besökskontext';
  END IF;

  IF jsonb_typeof(COALESCE(_guests, '[]'::jsonb)) <> 'array' THEN RAISE EXCEPTION 'Ogiltig gästlista'; END IF;
  _guest_count := jsonb_array_length(COALESCE(_guests, '[]'::jsonb));
  IF _guest_count > 10 THEN RAISE EXCEPTION 'Högst 10 gäster kan finnas på ett besök'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(_guests, '[]'::jsonb)) AS entry(item)
    WHERE NULLIF(regexp_replace(trim(COALESCE(entry.item->>'name', '')), '[[:space:]]+', ' ', 'g'), '') IS NULL
  ) THEN RAISE EXCEPTION 'Gästnamn kan inte vara tomt'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(_guests, '[]'::jsonb)) AS entry(item)
    WHERE length(regexp_replace(trim(COALESCE(entry.item->>'name', '')), '[[:space:]]+', ' ', 'g')) > 60
  ) THEN RAISE EXCEPTION 'Gästnamn får vara högst 60 tecken'; END IF;
  IF EXISTS (
    SELECT 1 FROM (
      SELECT NULLIF(entry.item->>'id', '')::uuid AS guest_id, count(*) AS occurrences
      FROM jsonb_array_elements(COALESCE(_guests, '[]'::jsonb)) AS entry(item)
      WHERE NULLIF(entry.item->>'id', '') IS NOT NULL
      GROUP BY NULLIF(entry.item->>'id', '')::uuid
    ) duplicate
    WHERE duplicate.occurrences > 1
  ) THEN RAISE EXCEPTION 'Samma gäst kan bara förekomma en gång'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(_guests, '[]'::jsonb)) AS entry(item)
    WHERE NULLIF(entry.item->>'id', '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.visit_guests guest
        WHERE guest.id = NULLIF(entry.item->>'id', '')::uuid AND guest.visit_id = _visit_id
      )
  ) THEN RAISE EXCEPTION 'Gästlistan innehåller en okänd gäst'; END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(_removed_guest_ids, '{}'::uuid[])) AS removed(guest_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.visit_guests guest
      WHERE guest.id = removed.guest_id
        AND guest.visit_id = _visit_id
    )
  ) THEN
    RAISE EXCEPTION 'Listan över borttagna gäster innehåller en okänd gäst';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(_removed_guest_ids, '{}'::uuid[])) AS removed(guest_id)
    JOIN public.visit_guest_member_proposals proposal
      ON proposal.guest_id = removed.guest_id
     AND proposal.status IN ('pending', 'deferred', 'accepted')
  ) THEN
    RAISE EXCEPTION 'En gäst med pågående eller bekräftad medlemskoppling kan inte tas bort här';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(_removed_guest_ids, '{}'::uuid[])) AS removed(guest_id)
    JOIN jsonb_array_elements(COALESCE(_guests, '[]'::jsonb)) AS entry(item)
      ON NULLIF(entry.item->>'id', '')::uuid = removed.guest_id
  ) THEN
    RAISE EXCEPTION 'Samma gäst kan inte både behållas och tas bort';
  END IF;

  IF _update_own_review THEN
    IF _review_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.reviews review
      WHERE review.id = _review_id AND review.visit_id = _visit_id AND review.user_id = _uid
    ) THEN RAISE EXCEPTION 'Ditt omdöme hittades inte'; END IF;
    IF _old_scoreless IS DISTINCT FROM _new_scoreless THEN
      RAISE EXCEPTION 'Omdömet kan inte redigeras samtidigt som besöket byter mellan mat och Något att dricka';
    END IF;
  END IF;

  UPDATE public.visits
  SET visited_on = _visited_on,
      meal_type = _meal_type,
      is_takeaway = _normalized_takeaway
  WHERE id = _visit_id AND created_by = _uid;

  DELETE FROM public.visit_participants participant
  USING public.memberships membership
  WHERE participant.visit_id = _visit_id
    AND membership.group_id = _group_id
    AND membership.user_id = participant.user_id
    AND membership.status IN ('active', 'left')
    AND NOT (participant.user_id = ANY(COALESCE(_participant_ids, '{}'::uuid[])));

  INSERT INTO public.visit_participants (visit_id, user_id)
  SELECT _visit_id, participant.user_id
  FROM (SELECT DISTINCT unnest(COALESCE(_participant_ids, '{}'::uuid[])) AS user_id) participant
  WHERE EXISTS (
    SELECT 1 FROM public.memberships membership
    WHERE membership.group_id = _group_id
      AND membership.user_id = participant.user_id
      AND membership.status IN ('active', 'left')
  )
  ON CONFLICT (visit_id, user_id) DO NOTHING;

  WITH desired AS (
    SELECT
      NULLIF(entry.item->>'id', '')::uuid AS guest_id,
      regexp_replace(trim(entry.item->>'name'), '[[:space:]]+', ' ', 'g') AS display_name,
      entry.ordinality::smallint AS sort_order
    FROM jsonb_array_elements(COALESCE(_guests, '[]'::jsonb)) WITH ORDINALITY AS entry(item, ordinality)
  )
  UPDATE public.visit_guests guest
  SET display_name = desired.display_name,
      sort_order = desired.sort_order
  FROM desired
  WHERE desired.guest_id IS NOT NULL AND guest.id = desired.guest_id AND guest.visit_id = _visit_id;

  DELETE FROM public.visit_guests guest
  WHERE guest.visit_id = _visit_id
    AND guest.id = ANY(COALESCE(_removed_guest_ids, '{}'::uuid[]));

  INSERT INTO public.visit_guests (visit_id, display_name, sort_order)
  SELECT _visit_id, desired.display_name, desired.sort_order
  FROM (
    SELECT
      NULLIF(entry.item->>'id', '')::uuid AS guest_id,
      regexp_replace(trim(entry.item->>'name'), '[[:space:]]+', ' ', 'g') AS display_name,
      entry.ordinality::smallint AS sort_order
    FROM jsonb_array_elements(COALESCE(_guests, '[]'::jsonb)) WITH ORDINALITY AS entry(item, ordinality)
  ) desired
  WHERE desired.guest_id IS NULL;

  IF _update_own_review THEN
    PERFORM public.update_own_review_v3(
      _group_id, _review_id, _review_overall, _review_taste, _review_value,
      _review_service, _review_atmosphere, _review_comment
    );
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_visit_v1(uuid, uuid, date, text, uuid[], boolean, jsonb, uuid[], boolean, uuid, numeric, smallint, smallint, smallint, smallint, text) FROM PUBLIC,anon,authenticated;

GRANT EXECUTE ON FUNCTION public.update_visit_v1(uuid, uuid, date, text, uuid[], boolean, jsonb, uuid[], boolean, uuid, numeric, smallint, smallint, smallint, smallint, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.manual_place_eligible_v1(_place uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT EXISTS(SELECT 1 FROM public.places p WHERE p.id=_place
    AND NOT EXISTS(SELECT 1 FROM private.place_merges m WHERE m.manual_id=p.id)
    AND p.lat BETWEEN -90 AND 90 AND p.lng BETWEEN -180 AND 180
    AND NOT EXISTS(SELECT 1 FROM public.place_sources s
      WHERE s.place_id=p.id AND s.status='active')
    AND EXISTS(SELECT 1 FROM public.place_improvement_candidates c
      WHERE c.place_id=p.id AND c.reason='unmatched_verified_manual'
        AND c.status IN ('open','needs_osm')));
$function$;

REVOKE ALL ON FUNCTION private.manual_place_eligible_v1(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.create_manual_place_v2(_actor uuid, _group uuid, _data jsonb, _decisions jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE _place uuid; _linked jsonb; _occasions text[];
  _lat double precision := (_data->>'lat')::double precision;
  _lng double precision := (_data->>'lng')::double precision;
BEGIN
  PERFORM private.assert_place_group_v1(_actor,_group);
  IF COALESCE(jsonb_typeof(_data),'null')<>'object' OR octet_length(_data::text)>40000
    OR length(COALESCE(_data->>'address',''))>500 OR length(COALESCE(_data->>'area',''))>200
    OR length(COALESCE(_data->>'city',''))>200 OR length(COALESCE(_data->>'notes',''))>2000
    OR jsonb_typeof(COALESCE(_data->'cuisines','[]'))<>'array'
    OR jsonb_array_length(COALESCE(_data->'cuisines','[]'))>20
    OR length(trim(COALESCE(_data->>'name',''))) NOT BETWEEN 2 AND 300
    OR COALESCE(_data->>'category','') NOT IN ('restaurang','café','bageri','snabbmat','pub','matvagn')
    OR (_lat IS NULL)<>(_lng IS NULL)
    OR (_lat IS NOT NULL AND (_lat NOT BETWEEN -90 AND 90 OR _lng NOT BETWEEN -180 AND 180))
    OR COALESCE(jsonb_typeof(_decisions),'null')<>'array' OR jsonb_array_length(_decisions)>100 THEN
    RAISE EXCEPTION 'Ogiltigt matställe';
  END IF;
  PERFORM private.lock_place_identity_v1();
  PERFORM private.lock_place_group_v1(_actor,_group);
  IF EXISTS(SELECT 1 FROM public.places p WHERE NOT EXISTS(SELECT 1 FROM private.place_merges m WHERE m.manual_id=p.id)
      AND p.lat IS NOT NULL AND p.lng IS NOT NULL
    AND private.normalize_place_identity_v1(p.name)=private.normalize_place_identity_v1(_data->>'name')
    AND private.place_distance_km_v1(_lat,_lng,p.lat,p.lng)<=0.15
    -- Two known different addresses/cities are counterevidence. Missing values
    -- remain conservative and do not justify creating another identity.
    AND private.place_address_relation_v1(p.address,_data->>'address')<>'conflict'
    AND (private.normalize_place_identity_v1(p.city)=''
      OR private.normalize_place_identity_v1(_data->>'city')=''
      OR private.normalize_place_identity_v1(p.city)=private.normalize_place_identity_v1(_data->>'city'))
    AND EXISTS(SELECT 1 FROM public.place_sources ps WHERE ps.place_id=p.id AND ps.status='active')) THEN
    RAISE EXCEPTION 'Kartstället finns redan. Sök efter stället igen innan du lägger till det.';
  END IF;
  IF EXISTS(SELECT 1 FROM private.place_identity_candidates_v1(_group,_data) c
    WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_decisions) d
      WHERE d->>'placeId'=c.place_id::text AND d->>'version'=c.projection->>'version')) THEN
    RAISE EXCEPTION 'REUSABLE_PLACE_FOUND';
  END IF;
  _occasions := ARRAY(SELECT jsonb_array_elements_text(COALESCE(_data->'occasions','[]')));
  IF cardinality(_occasions)>2 OR NOT _occasions <@ ARRAY['snabbt','avslappnat','middag'] THEN
    RAISE EXCEPTION 'Ogiltig Typ av upplevelse';
  END IF;
  SELECT p.id INTO _place FROM public.places p JOIN public.group_places gp ON gp.place_id=p.id
    WHERE gp.group_id=_group
      AND private.normalize_place_identity_v1(p.name)=private.normalize_place_identity_v1(_data->>'name')
      AND private.normalize_place_identity_v1(p.address)=private.normalize_place_identity_v1(_data->>'address')
    ORDER BY p.id LIMIT 1;
  IF _place IS NOT NULL THEN
    PERFORM private.link_place_group_v1(_actor,_group,_place,_occasions,_data->>'notes','manual');
    RETURN jsonb_build_object('placeId',_place,'improvementCandidate',false);
  END IF;
  INSERT INTO public.places(name,category,cuisines,address,area,city,lat,lng,photo_url,added_by)
    VALUES(trim(_data->>'name'),_data->>'category',public.normalize_food_tags(
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(_data->'cuisines','[]')))),
      COALESCE(_data->>'address',''),NULLIF(_data->>'area',''),COALESCE(_data->>'city',''),
      _lat,_lng,_data->>'photo',_actor) RETURNING id INTO _place;
  _linked := private.link_place_group_v1(_actor,_group,_place,_occasions,_data->>'notes','manual');
  IF _lat IS NOT NULL THEN
    INSERT INTO public.place_improvement_candidates(group_id,place_id,reason,status,created_by)
      VALUES(_group,_place,'unmatched_verified_manual','open',_actor);
  END IF;
  RETURN jsonb_build_object('placeId',_place,'improvementCandidate',_lat IS NOT NULL);
END;
$function$;

REVOKE ALL ON FUNCTION private.create_manual_place_v2(uuid, uuid, jsonb, jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.place_identity_candidates_v1(_group uuid, _data jsonb)
 RETURNS TABLE(place_id uuid, projection jsonb, eligible boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  WITH request AS (
    SELECT private.normalize_place_identity_v1(_data->>'name') AS name,
      private.normalize_place_identity_v1(_data->>'address') AS address,
      private.normalize_place_identity_v1(_data->>'city') AS city,
      (_data->>'lat')::double precision AS lat, (_data->>'lng')::double precision AS lng
  ), pool AS (
    SELECT p.*, r.name AS requested_name, r.address AS requested_address,
      r.city AS requested_city, private.place_address_relation_v1(p.address,_data->>'address') AS address_relation,
      private.normalize_place_identity_v1(p.name) AS match_name,
      private.normalize_place_identity_v1(p.address) AS match_address,
      private.normalize_place_identity_v1(p.city) AS match_city,
      private.place_distance_km_v1(r.lat,r.lng,p.lat,p.lng) AS distance
    FROM public.places p CROSS JOIN request r
    WHERE NOT EXISTS(SELECT 1 FROM private.place_merges m WHERE m.manual_id=p.id)
      AND length(r.name)>=2 AND r.lat BETWEEN -90 AND 90 AND r.lng BETWEEN -180 AND 180
      AND p.lat BETWEEN r.lat-0.002 AND r.lat+0.002
      AND abs(p.lng-r.lng) <= 0.002 / greatest(0.001,abs(cos(radians(r.lat))))
      AND p.lat BETWEEN -90 AND 90 AND p.lng BETWEEN -180 AND 180
      AND NOT EXISTS(SELECT 1 FROM public.place_sources s
        WHERE s.place_id=p.id AND s.status='active')
  ), candidates AS (
  SELECT id AS place_id, private.canonical_place_projection_v1(id,_group) || jsonb_build_object(
    'distanceKm',distance,
    'matchKind', CASE WHEN match_name=requested_name
      AND address_relation<>'conflict'
      AND (match_city='' OR requested_city='' OR match_city=requested_city)
      AND ((match_address<>'' AND match_address=requested_address) OR distance<=0.05)
      THEN 'strong' ELSE 'possible' END
    ) AS projection, private.manual_place_eligible_v1(id) AS eligible
  FROM pool WHERE distance<=0.15 AND (
    match_name=requested_name OR (distance<=0.1 AND least(length(match_name),length(requested_name))>=4
      AND (starts_with(match_name,requested_name||' ') OR starts_with(requested_name,match_name||' '))))
  )
  SELECT place_id, projection || jsonb_build_object(
    'canConfirmSource',count(*) OVER ()=1 AND eligible AND projection->>'matchKind'='strong'
  ), eligible FROM candidates ORDER BY (projection->>'distanceKm')::double precision,place_id;
$function$;

REVOKE ALL ON FUNCTION private.place_identity_candidates_v1(uuid, jsonb) FROM PUBLIC,anon,authenticated;

COMMIT;
