-- Issue #629, PR 2.
--
-- 1. Gruppen kan välja de symboler som tidigare bara kunde väljas automatiskt.
--    Nya val sparas med motivets namn. De 26 äldre värdena är oförändrade.
-- 2. Listorna i Min matresa får ställets gemensamma kök och inriktning, så att
--    symbolen visar vad man äter där. Gruppernas egna taggar och symbolval
--    skickas inte, eftersom vyn blandar flera grupper.
--
-- Funktionerna har samma signatur, rättigheter och urval som tidigare. Äldre
-- klienter läser inte det nya fältet.
BEGIN;

ALTER TABLE public.group_places
  DROP CONSTRAINT IF EXISTS group_places_symbol_override_check;

ALTER TABLE public.group_places
  ADD CONSTRAINT group_places_symbol_override_check
  CHECK (
    symbol_override IS NULL
    OR symbol_override IN (
      '🍽️','🍕','🍣','🍜','🍛','🍝','🍔','🌮','🥙','🧆','🥟','🥗','🥘',
      '🍲','🍤','🐟','🥩','🌭','🥐','🍞','☕','🍰','🍦','🌿','🔥','🫒',
      'thai','vietnamesiskt','koreanskt','japanskt','asiatiskt','mellanostern',
      'persiskt','grekiskt','spanskt','husman','pub'
    )
  );

CREATE OR REPLACE FUNCTION public.update_group_place_metadata_v2(
  _group_id uuid,
  _place_id uuid,
  _category_override text DEFAULT NULL,
  _cuisines_override text[] DEFAULT NULL,
  _symbol_override text DEFAULT NULL,
  _occasions text[] DEFAULT '{}',
  _notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _occasion text;
  _normalized_cuisines text[];
  _normalized_symbol text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.group_is_active(_group_id) THEN
    RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas';
  END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte medlem i gruppen';
  END IF;

  IF _category_override IS NOT NULL
     AND _category_override NOT IN ('restaurang','café','bageri','snabbmat','pub','matvagn') THEN
    RAISE EXCEPTION 'Ogiltig kategori';
  END IF;

  _normalized_cuisines := CASE
    WHEN _cuisines_override IS NULL THEN NULL
    ELSE public.normalize_food_tags(_cuisines_override)
  END;

  IF COALESCE(cardinality(_normalized_cuisines), 0) > 20 THEN
    RAISE EXCEPTION 'Högst 20 val för kök och inriktning kan anges';
  END IF;
  IF COALESCE(cardinality(_occasions), 0) > 2 THEN
    RAISE EXCEPTION 'Högst två val för Typ av upplevelse kan anges';
  END IF;

  FOREACH _occasion IN ARRAY COALESCE(_occasions, ARRAY[]::text[])
  LOOP
    IF _occasion NOT IN ('snabbt','avslappnat','middag') THEN
      RAISE EXCEPTION 'Ogiltig etikett för Typ av upplevelse';
    END IF;
  END LOOP;

  _normalized_symbol := NULLIF(trim(COALESCE(_symbol_override, '')), '');
  IF _normalized_symbol IS NOT NULL
     AND _normalized_symbol NOT IN (
       '🍽️','🍕','🍣','🍜','🍛','🍝','🍔','🌮','🥙','🧆','🥟','🥗','🥘',
       '🍲','🍤','🐟','🥩','🌭','🥐','🍞','☕','🍰','🍦','🌿','🔥','🫒',
       'thai','vietnamesiskt','koreanskt','japanskt','asiatiskt','mellanostern',
       'persiskt','grekiskt','spanskt','husman','pub'
     ) THEN
    RAISE EXCEPTION 'Ogiltig symbol';
  END IF;

  UPDATE public.group_places
  SET category_override = _category_override,
      cuisines_override = _normalized_cuisines,
      symbol_override = _normalized_symbol,
      occasions = COALESCE(_occasions, ARRAY[]::text[]),
      notes = NULLIF(trim(COALESCE(_notes, '')), ''),
      updated_at = now()
  WHERE group_id = _group_id AND place_id = _place_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Matstället finns inte i gruppen'; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_personal_journey_places_v2(_query text DEFAULT NULL::text, _favorites_only boolean DEFAULT false, _visited_by_me_only boolean DEFAULT false, _sort text DEFAULT 'rating'::text, _cursor jsonb DEFAULT NULL::jsonb, _limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _page_size integer := LEAST(GREATEST(COALESCE(_limit, 20), 1), 50);
  _normalized_query text := NULLIF(trim(COALESCE(_query, '')), '');
  _normalized_sort text := COALESCE(NULLIF(trim(_sort), ''), 'rating');
  _cursor_rating numeric := NULLIF(_cursor->>'rating', '')::numeric;
  _cursor_review_count integer := COALESCE(NULLIF(_cursor->>'reviewCount', '')::integer, 0);
  _cursor_visited_on date := NULLIF(_cursor->>'visitedOn', '')::date;
  _cursor_name text := _cursor->>'name';
  _cursor_id uuid := NULLIF(_cursor->>'id', '')::uuid;
  _items jsonb;
  _next_cursor jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _normalized_sort NOT IN ('rating', 'recent', 'name') THEN
    RAISE EXCEPTION 'Ogiltig sortering';
  END IF;
  IF _cursor IS NOT NULL AND (_cursor_name IS NULL OR _cursor_id IS NULL) THEN
    RAISE EXCEPTION 'Ogiltig cursor';
  END IF;

  WITH readable_groups AS (
    SELECT group_row.id, group_row.name, group_row.lifecycle_status
    FROM public.memberships membership
    JOIN public.groups group_row ON group_row.id = membership.group_id
     AND group_row.lifecycle_status = 'active'
    WHERE membership.user_id = _uid
      AND membership.status = 'active'
  ),
  place_contexts AS (
    SELECT
      group_place.place_id,
      bool_or(favorite.user_id IS NOT NULL) AS is_favorite,
      jsonb_agg(
        jsonb_build_object(
          'groupId', readable_group.id,
          'groupName', readable_group.name,
          'isArchived', readable_group.lifecycle_status = 'archived',
          'isWritable', readable_group.lifecycle_status = 'active',
          'isFavorite', favorite.user_id IS NOT NULL
        )
        ORDER BY readable_group.lifecycle_status = 'archived', lower(readable_group.name), readable_group.id
      ) AS group_contexts
    FROM public.group_places group_place
    JOIN readable_groups readable_group ON readable_group.id = group_place.group_id
    LEFT JOIN public.favorites favorite
      ON favorite.group_id = group_place.group_id
     AND favorite.place_id = group_place.place_id
     AND favorite.user_id = _uid
    WHERE group_place.collection_status = 'active'
    GROUP BY group_place.place_id
  ),
  own_visits AS (
    SELECT DISTINCT visit.place_id
    FROM public.visit_participants participant
    JOIN public.visits visit ON visit.id = participant.visit_id
    JOIN public.visit_group_links link ON link.visit_id = visit.id
    JOIN readable_groups readable_group ON readable_group.id = link.group_id
    WHERE participant.user_id = _uid
  ),
  visible_visits AS (
    SELECT DISTINCT visit.id, visit.place_id, visit.visited_on
    FROM public.visits visit
    JOIN public.visit_group_links link ON link.visit_id = visit.id
    JOIN readable_groups readable_group ON readable_group.id = link.group_id
  ),
  last_visits AS (
    SELECT place_id, max(visited_on) AS last_visited_on
    FROM visible_visits
    GROUP BY place_id
  ),
  visible_review_scores AS (
    SELECT DISTINCT
      visit.place_id,
      review.id,
      public.personal_journey_effective_review_overall_v1(review.id) AS score
    FROM public.reviews review
    JOIN public.visits visit ON visit.id = review.visit_id
    JOIN public.review_group_visibility visibility ON visibility.review_id = review.id
    JOIN readable_groups readable_group ON readable_group.id = visibility.group_id
    WHERE visibility.rating_visible
      AND visit.meal_type <> 'dryck'
  ),
  review_aggregates AS (
    SELECT place_id, round(avg(score), 2) AS rating, count(score)::integer AS review_count
    FROM visible_review_scores
    WHERE score IS NOT NULL
    GROUP BY place_id
  ),
  candidate_rows AS (
    SELECT
      place.id,
      place.name,
      place.category,
      place.cuisines,
      place.address,
      place.area,
      place.city,
      context.is_favorite,
      own_visit.place_id IS NOT NULL AS visited_by_me,
      aggregate.rating,
      COALESCE(aggregate.review_count, 0) AS review_count,
      last_visit.last_visited_on,
      context.group_contexts
    FROM place_contexts context
    JOIN public.places place ON place.id = context.place_id
    LEFT JOIN own_visits own_visit ON own_visit.place_id = place.id
    LEFT JOIN review_aggregates aggregate ON aggregate.place_id = place.id
    LEFT JOIN last_visits last_visit ON last_visit.place_id = place.id
    WHERE (NOT COALESCE(_favorites_only, false) OR context.is_favorite)
      AND (NOT COALESCE(_visited_by_me_only, false) OR own_visit.place_id IS NOT NULL)
      AND (
        _normalized_query IS NULL
        OR place.name ILIKE '%' || _normalized_query || '%'
        OR place.address ILIKE '%' || _normalized_query || '%'
        OR place.area ILIKE '%' || _normalized_query || '%'
        OR place.city ILIKE '%' || _normalized_query || '%'
      )
      AND (
        _cursor IS NULL
        OR CASE _normalized_sort
          WHEN 'rating' THEN
            CASE
              WHEN _cursor_rating IS NULL THEN
                aggregate.rating IS NULL
                AND (lower(place.name), place.id) > (lower(_cursor_name), _cursor_id)
              ELSE
                aggregate.rating IS NULL
                OR aggregate.rating < _cursor_rating
                OR (
                  aggregate.rating = _cursor_rating
                  AND COALESCE(aggregate.review_count, 0) < _cursor_review_count
                )
                OR (
                  aggregate.rating = _cursor_rating
                  AND COALESCE(aggregate.review_count, 0) = _cursor_review_count
                  AND (lower(place.name), place.id) > (lower(_cursor_name), _cursor_id)
                )
            END
          WHEN 'recent' THEN
            CASE
              WHEN _cursor_visited_on IS NULL THEN
                last_visit.last_visited_on IS NULL
                AND (lower(place.name), place.id) > (lower(_cursor_name), _cursor_id)
              ELSE
                last_visit.last_visited_on IS NULL
                OR last_visit.last_visited_on < _cursor_visited_on
                OR (
                  last_visit.last_visited_on = _cursor_visited_on
                  AND (lower(place.name), place.id) > (lower(_cursor_name), _cursor_id)
                )
            END
          ELSE (lower(place.name), place.id) > (lower(_cursor_name), _cursor_id)
        END
      )
  ),
  page_rows AS (
    SELECT candidate.*
    FROM candidate_rows candidate
    ORDER BY
      CASE WHEN _normalized_sort = 'rating' THEN candidate.rating END DESC NULLS LAST,
      CASE WHEN _normalized_sort = 'rating' THEN candidate.review_count END DESC,
      CASE WHEN _normalized_sort = 'recent' THEN candidate.last_visited_on END DESC NULLS LAST,
      lower(candidate.name),
      candidate.id
    LIMIT _page_size + 1
  ),
  numbered_rows AS (
    SELECT
      page.*,
      row_number() OVER (
        ORDER BY
          CASE WHEN _normalized_sort = 'rating' THEN page.rating END DESC NULLS LAST,
          CASE WHEN _normalized_sort = 'rating' THEN page.review_count END DESC,
          CASE WHEN _normalized_sort = 'recent' THEN page.last_visited_on END DESC NULLS LAST,
          lower(page.name),
          page.id
      ) AS page_row_number
    FROM page_rows page
  )
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', id,
          'name', name,
          'category', category,
          'cuisines', COALESCE(to_jsonb(cuisines), '[]'::jsonb),
          'address', address,
          'area', area,
          'city', city,
          'isFavorite', is_favorite,
          'visitedByMe', visited_by_me,
          'rating', rating,
          'reviewCount', review_count,
          'groups', group_contexts
        )
        ORDER BY page_row_number
      ) FILTER (WHERE page_row_number <= _page_size),
      '[]'::jsonb
    ),
    CASE WHEN max(page_row_number) > _page_size THEN (
      SELECT jsonb_build_object(
        'rating', cursor_row.rating,
        'reviewCount', cursor_row.review_count,
        'visitedOn', cursor_row.last_visited_on,
        'name', cursor_row.name,
        'id', cursor_row.id
      )
      FROM numbered_rows cursor_row
      WHERE cursor_row.page_row_number = _page_size
    ) ELSE NULL END
  INTO _items, _next_cursor
  FROM numbered_rows;

  RETURN jsonb_build_object('items', _items, 'nextCursor', _next_cursor);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_personal_journey_toplist_v1(_query text DEFAULT NULL::text, _occasions text[] DEFAULT ARRAY[]::text[], _meal_types text[] DEFAULT ARRAY[]::text[], _takeaway_only boolean DEFAULT false, _cursor jsonb DEFAULT NULL::jsonb, _limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _selected_occasions text[] := COALESCE(_occasions, ARRAY[]::text[]);
  _selected_meals text[] := COALESCE(_meal_types, ARRAY[]::text[]);
  _normalized_query text := NULLIF(trim(COALESCE(_query, '')), '');
  _page_size integer := LEAST(GREATEST(COALESCE(_limit, 20), 1), 50);
  _cursor_rating numeric := NULLIF(_cursor->>'rating', '')::numeric;
  _cursor_review_count integer := COALESCE(NULLIF(_cursor->>'reviewCount', '')::integer, 0);
  _cursor_name text := _cursor->>'name';
  _cursor_id uuid := NULLIF(_cursor->>'id', '')::uuid;
  _items jsonb;
  _next_cursor jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(_selected_occasions) value
    WHERE value NOT IN ('snabbt', 'avslappnat', 'middag')
  ) THEN
    RAISE EXCEPTION 'Ogiltig typ av upplevelse';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(_selected_meals) value
    WHERE value NOT IN ('frukost', 'lunch', 'fika', 'middag')
  ) THEN
    RAISE EXCEPTION 'Ogiltigt tillfälle';
  END IF;

  IF _cursor IS NOT NULL AND (
    _cursor_rating IS NULL
    OR _cursor_name IS NULL
    OR _cursor_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Ogiltig cursor';
  END IF;

  WITH readable_groups AS (
    SELECT group_row.id, group_row.name, group_row.lifecycle_status
    FROM public.memberships membership
    JOIN public.groups group_row ON group_row.id = membership.group_id
     AND group_row.lifecycle_status = 'active'
    WHERE membership.user_id = _uid
      AND membership.status = 'active'
  ),
  place_contexts AS (
    SELECT
      group_place.place_id,
      bool_or(favorite.user_id IS NOT NULL) AS is_favorite,
      jsonb_agg(
        jsonb_build_object(
          'groupId', readable_group.id,
          'groupName', readable_group.name,
          'isArchived', readable_group.lifecycle_status = 'archived',
          'isWritable', readable_group.lifecycle_status = 'active',
          'isFavorite', favorite.user_id IS NOT NULL
        )
        ORDER BY readable_group.lifecycle_status = 'archived', lower(readable_group.name), readable_group.id
      ) AS group_contexts
    FROM public.group_places group_place
    JOIN readable_groups readable_group ON readable_group.id = group_place.group_id
    LEFT JOIN public.favorites favorite
      ON favorite.group_id = group_place.group_id
     AND favorite.place_id = group_place.place_id
     AND favorite.user_id = _uid
    WHERE group_place.collection_status = 'active'
    GROUP BY group_place.place_id
  ),
  eligible_places AS (
    SELECT DISTINCT group_place.place_id
    FROM public.group_places group_place
    JOIN readable_groups readable_group ON readable_group.id = group_place.group_id
    WHERE group_place.collection_status = 'active'
      AND (
        cardinality(_selected_occasions) = 0
        OR COALESCE(group_place.occasions, ARRAY[]::text[]) && _selected_occasions
      )
  ),
  visible_scores AS (
    SELECT DISTINCT
      visit.place_id,
      visit.id AS visit_id,
      review.id AS review_id,
      public.personal_journey_effective_review_overall_v1(review.id) AS score
    FROM public.reviews review
    JOIN public.visits visit ON visit.id = review.visit_id
    JOIN public.review_group_visibility visibility ON visibility.review_id = review.id
    JOIN readable_groups readable_group ON readable_group.id = visibility.group_id
    WHERE visibility.rating_visible
      AND visit.meal_type <> 'dryck'
      AND (cardinality(_selected_meals) = 0 OR visit.meal_type = ANY(_selected_meals))
      AND (NOT COALESCE(_takeaway_only, false) OR visit.is_takeaway)
  ),
  review_aggregates AS (
    SELECT
      place_id,
      round(avg(score), 2) AS rating,
      count(review_id)::integer AS review_count,
      count(DISTINCT visit_id)::integer AS visit_count
    FROM visible_scores
    WHERE score IS NOT NULL
    GROUP BY place_id
  ),
  candidate_rows AS (
    SELECT
      place.id,
      place.name,
      place.category,
      place.cuisines,
      place.address,
      place.area,
      place.city,
      context.is_favorite,
      aggregate.rating,
      aggregate.review_count,
      aggregate.visit_count,
      context.group_contexts
    FROM eligible_places eligible
    JOIN place_contexts context ON context.place_id = eligible.place_id
    JOIN public.places place ON place.id = eligible.place_id
    JOIN review_aggregates aggregate ON aggregate.place_id = eligible.place_id
    WHERE (
      _normalized_query IS NULL
      OR place.name ILIKE '%' || _normalized_query || '%'
      OR place.address ILIKE '%' || _normalized_query || '%'
      OR place.area ILIKE '%' || _normalized_query || '%'
      OR place.city ILIKE '%' || _normalized_query || '%'
    )
  ),
  ranked_rows AS (
    SELECT
      candidate.*,
      row_number() OVER (
        ORDER BY candidate.rating DESC, candidate.review_count DESC, lower(candidate.name), candidate.id
      )::integer AS rank
    FROM candidate_rows candidate
  ),
  page_rows AS (
    SELECT ranked.*
    FROM ranked_rows ranked
    WHERE _cursor IS NULL
      OR ranked.rating < _cursor_rating
      OR (
        ranked.rating = _cursor_rating
        AND ranked.review_count < _cursor_review_count
      )
      OR (
        ranked.rating = _cursor_rating
        AND ranked.review_count = _cursor_review_count
        AND (lower(ranked.name), ranked.id) > (lower(_cursor_name), _cursor_id)
      )
    ORDER BY ranked.rating DESC, ranked.review_count DESC, lower(ranked.name), ranked.id
    LIMIT _page_size + 1
  ),
  numbered_page AS (
    SELECT page.*, row_number() OVER (
      ORDER BY page.rating DESC, page.review_count DESC, lower(page.name), page.id
    ) AS page_row_number
    FROM page_rows page
  )
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', id,
          'name', name,
          'category', category,
          'cuisines', COALESCE(to_jsonb(cuisines), '[]'::jsonb),
          'address', address,
          'area', area,
          'city', city,
          'isFavorite', is_favorite,
          'visitedByMe', false,
          'rating', rating,
          'reviewCount', review_count,
          'visitCount', visit_count,
          'rank', rank,
          'groups', group_contexts
        )
        ORDER BY page_row_number
      ) FILTER (WHERE page_row_number <= _page_size),
      '[]'::jsonb
    ),
    CASE WHEN max(page_row_number) > _page_size THEN (
      SELECT jsonb_build_object(
        'rating', cursor_row.rating,
        'reviewCount', cursor_row.review_count,
        'name', cursor_row.name,
        'id', cursor_row.id
      )
      FROM numbered_page cursor_row
      WHERE cursor_row.page_row_number = _page_size
    ) ELSE NULL END
  INTO _items, _next_cursor
  FROM numbered_page;

  RETURN jsonb_build_object('items', _items, 'nextCursor', _next_cursor);
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_personal_journey_visits_v1(_participated_only boolean DEFAULT false, _cursor_visited_on date DEFAULT NULL::date, _cursor_id uuid DEFAULT NULL::uuid, _limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _page_size integer := LEAST(GREATEST(COALESCE(_limit, 20), 1), 50);
  _items jsonb;
  _next_cursor jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF (_cursor_visited_on IS NULL) <> (_cursor_id IS NULL) THEN
    RAISE EXCEPTION 'Ogiltig cursor';
  END IF;

  WITH readable_groups AS (
    SELECT group_row.id, group_row.name, group_row.lifecycle_status
    FROM public.memberships membership
    JOIN public.groups group_row ON group_row.id = membership.group_id
     AND group_row.lifecycle_status = 'active'
    WHERE membership.user_id = _uid
      AND membership.status = 'active'
  ),
  accessible_visits AS (
    SELECT
      visit.id,
      visit.place_id,
      visit.visited_on,
      visit.meal_type,
      visit.is_takeaway,
      jsonb_agg(
        jsonb_build_object(
          'groupId', readable_group.id,
          'groupName', readable_group.name,
          'isArchived', readable_group.lifecycle_status = 'archived',
          'isWritable', readable_group.lifecycle_status = 'active'
        )
        ORDER BY readable_group.lifecycle_status = 'archived', lower(readable_group.name), readable_group.id
      ) AS group_contexts
    FROM public.visits visit
    JOIN public.visit_group_links link ON link.visit_id = visit.id
    JOIN readable_groups readable_group ON readable_group.id = link.group_id
    GROUP BY visit.id, visit.place_id, visit.visited_on, visit.meal_type, visit.is_takeaway
  ),
  visible_review_scores AS (
    SELECT DISTINCT
      review.visit_id,
      review.id,
      public.personal_journey_effective_review_overall_v1(review.id) AS score
    FROM public.reviews review
    JOIN public.review_group_visibility visibility ON visibility.review_id = review.id
    JOIN readable_groups readable_group ON readable_group.id = visibility.group_id
    WHERE visibility.rating_visible
  ),
  review_aggregates AS (
    SELECT visit_id, round(avg(score), 2) AS rating, count(score)::integer AS review_count
    FROM visible_review_scores
    WHERE score IS NOT NULL
    GROUP BY visit_id
  ),
  candidate_rows AS (
    SELECT
      visit.id,
      visit.place_id,
      place.name AS place_name,
      place.category,
      place.cuisines,
      place.address,
      place.area,
      place.city,
      visit.visited_on,
      visit.meal_type,
      visit.is_takeaway,
      participant.user_id IS NOT NULL AS participated,
      own_review.id AS own_review_id,
      participant.user_id IS NOT NULL
        AND visit.meal_type <> 'dryck'
        AND own_review.overall IS NULL AS review_pending,
      aggregate.rating,
      COALESCE(aggregate.review_count, 0) AS review_count,
      visit.group_contexts,
      photo.delivery_token AS photo_delivery_token
    FROM accessible_visits visit
    JOIN public.places place ON place.id = visit.place_id
    LEFT JOIN public.visit_participants participant
      ON participant.visit_id = visit.id
     AND participant.user_id = _uid
    LEFT JOIN public.reviews own_review
      ON own_review.visit_id = visit.id
     AND own_review.user_id = _uid
    LEFT JOIN review_aggregates aggregate ON aggregate.visit_id = visit.id
    LEFT JOIN LATERAL (
      SELECT visibility.delivery_token
      FROM public.visit_media_group_visibility visibility
      JOIN readable_groups readable_group ON readable_group.id = visibility.group_id
      WHERE visibility.visit_id = visit.id
      ORDER BY visibility.created_at, visibility.delivery_token
      LIMIT 1
    ) photo ON true
    WHERE (NOT COALESCE(_participated_only, false) OR participant.user_id IS NOT NULL)
      AND (
        _cursor_visited_on IS NULL
        OR (visit.visited_on, visit.id) < (_cursor_visited_on, _cursor_id)
      )
    ORDER BY visit.visited_on DESC, visit.id DESC
    LIMIT _page_size + 1
  ),
  numbered_rows AS (
    SELECT candidate.*, row_number() OVER (ORDER BY candidate.visited_on DESC, candidate.id DESC) AS row_number
    FROM candidate_rows candidate
  )
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', id,
          'placeId', place_id,
          'placeName', place_name,
          'category', category,
          'cuisines', COALESCE(to_jsonb(cuisines), '[]'::jsonb),
          'address', address,
          'area', area,
          'city', city,
          'visitedOn', visited_on,
          'mealType', meal_type,
          'isTakeaway', is_takeaway,
          'participated', participated,
          'ownReviewId', own_review_id,
          'reviewPending', review_pending,
          'rating', rating,
          'reviewCount', review_count,
          'groups', group_contexts,
          'photoDeliveryToken', photo_delivery_token
        )
        ORDER BY visited_on DESC, id DESC
      ) FILTER (WHERE row_number <= _page_size),
      '[]'::jsonb
    ),
    (
      jsonb_agg(
        jsonb_build_object('visitedOn', lag_visited_on, 'id', lag_id)
      ) FILTER (WHERE row_number = _page_size + 1)
    )->0
  INTO _items, _next_cursor
  FROM (
    SELECT
      numbered_rows.*,
      lag(visited_on) OVER (ORDER BY visited_on DESC, id DESC) AS lag_visited_on,
      lag(id) OVER (ORDER BY visited_on DESC, id DESC) AS lag_id
    FROM numbered_rows
  ) page;

  RETURN jsonb_build_object('items', _items, 'nextCursor', _next_cursor);
END;
$function$;

-- Samma rättigheter som förut.
REVOKE ALL ON FUNCTION public.update_group_place_metadata_v2(uuid, uuid, text, text[], text, text[], text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_group_place_metadata_v2(uuid, uuid, text, text[], text, text[], text)
  TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.list_personal_journey_places_v2(text, boolean, boolean, text, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_personal_journey_places_v2(text, boolean, boolean, text, jsonb, integer)
  TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_personal_journey_toplist_v1(text, text[], text[], boolean, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_personal_journey_toplist_v1(text, text[], text[], boolean, jsonb, integer)
  TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.list_personal_journey_visits_v1(boolean, date, uuid, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_personal_journey_visits_v1(boolean, date, uuid, integer)
  TO authenticated, service_role;

COMMIT;
