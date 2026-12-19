-- #508. Keep the existing RPC signatures, owners and grants. No historical writes.
-- The review trigger derives overall for every detailed model. A null overall
-- distinguishes a saved comment from both modern and legacy ratings.
BEGIN;

CREATE OR REPLACE FUNCTION public.create_visit_with_review_v5(_group_id uuid, _place_id uuid, _visited_on date, _meal_type text, _participant_ids uuid[], _is_takeaway boolean DEFAULT false, _taste smallint DEFAULT NULL::smallint, _value smallint DEFAULT NULL::smallint, _service smallint DEFAULT NULL::smallint, _atmosphere smallint DEFAULT NULL::smallint, _comment text DEFAULT NULL::text, _guest_names text[] DEFAULT '{}'::text[], _review_occasions text[] DEFAULT NULL::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _vid uuid;
  _rid uuid;
  _place_name text;
  _actor_name text;
  _participant_count integer := 0;
  _guest_count integer := 0;
  _normalized_comment text := NULLIF(trim(COALESCE(_comment, '')), '');
  _scoreless boolean := _meal_type = 'dryck';
  _has_review boolean;
  _review_model text;
  _overall numeric(4,2);
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.group_is_active(_group_id) THEN
    RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas';
  END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte aktiv medlem i gruppen';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.group_places
    WHERE group_id = _group_id
      AND place_id = _place_id
      AND collection_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Matstället finns inte i gruppens aktiva lista';
  END IF;
  IF _meal_type NOT IN ('frukost', 'lunch', 'fika', 'middag', 'dryck') THEN
    RAISE EXCEPTION 'Ogiltigt tillfälle';
  END IF;
  IF NOT (_uid = ANY(COALESCE(_participant_ids, '{}'::uuid[]))) THEN
    RAISE EXCEPTION 'Den som registrerar besöket måste vara deltagare';
  END IF;

  _has_review := NOT _scoreless AND (
    _taste IS NOT NULL OR _value IS NOT NULL OR _service IS NOT NULL OR _atmosphere IS NOT NULL
  );

  IF _scoreless THEN
    IF _taste IS NOT NULL OR _value IS NOT NULL OR _service IS NOT NULL OR _atmosphere IS NOT NULL THEN
      RAISE EXCEPTION 'Något att dricka ska inte ha stjärnbetyg';
    END IF;
  ELSIF _has_review THEN
    _review_model := public.resolve_new_review_model_v1(
      _group_id,
      _place_id,
      COALESCE(_is_takeaway, false),
      _review_occasions
    );
    _overall := public.derive_review_overall_v1(
      _review_model,
      _taste,
      _value,
      _service,
      _atmosphere
    );
  END IF;

  SELECT count(*) INTO _guest_count
  FROM unnest(COALESCE(_guest_names, '{}'::text[])) AS guest(name)
  WHERE NULLIF(regexp_replace(trim(guest.name), '[[:space:]]+', ' ', 'g'), '') IS NOT NULL;
  IF _guest_count > 10 THEN RAISE EXCEPTION 'Högst 10 gäster kan läggas till på ett besök'; END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(COALESCE(_guest_names, '{}'::text[])) AS guest(name)
    WHERE length(regexp_replace(trim(guest.name), '[[:space:]]+', ' ', 'g')) > 60
  ) THEN
    RAISE EXCEPTION 'Gästnamn får vara högst 60 tecken';
  END IF;

  SELECT name INTO _place_name FROM public.places WHERE id = _place_id;

  INSERT INTO public.visits (place_id, visited_on, meal_type, is_takeaway, created_by)
  VALUES (
    _place_id,
    _visited_on,
    _meal_type,
    CASE WHEN _scoreless THEN false ELSE COALESCE(_is_takeaway, false) END,
    _uid
  ) RETURNING id INTO _vid;

  INSERT INTO public.visit_group_links (visit_id, group_id, link_type, linked_by)
  VALUES (_vid, _group_id, 'original', _uid);

  INSERT INTO public.visit_participants (visit_id, user_id)
  SELECT _vid, participant.user_id
  FROM (
    SELECT DISTINCT unnest(COALESCE(_participant_ids, '{}'::uuid[])) AS user_id
  ) AS participant
  WHERE public.has_membership(_group_id, participant.user_id);
  GET DIAGNOSTICS _participant_count = ROW_COUNT;

  IF _participant_count = 0 OR NOT EXISTS (
    SELECT 1 FROM public.visit_participants WHERE visit_id = _vid AND user_id = _uid
  ) THEN
    RAISE EXCEPTION 'Den som registrerar besöket måste vara deltagare';
  END IF;

  INSERT INTO public.visit_guests (visit_id, display_name, sort_order)
  SELECT
    _vid,
    normalized.display_name,
    row_number() OVER (ORDER BY normalized.input_order)::smallint
  FROM (
    SELECT
      guest.ordinality AS input_order,
      NULLIF(regexp_replace(trim(guest.name), '[[:space:]]+', ' ', 'g'), '') AS display_name
    FROM unnest(COALESCE(_guest_names, '{}'::text[])) WITH ORDINALITY AS guest(name, ordinality)
  ) AS normalized
  WHERE normalized.display_name IS NOT NULL;

  IF _normalized_comment IS NOT NULL OR _has_review THEN
    INSERT INTO public.reviews (
      visit_id, user_id, overall, taste, value, service, atmosphere, review_model, comment
    ) VALUES (
      _vid,
      _uid,
      CASE WHEN _scoreless THEN NULL ELSE _overall END,
      CASE WHEN _scoreless THEN NULL ELSE _taste END,
      CASE WHEN _scoreless THEN NULL ELSE _value END,
      CASE WHEN _scoreless THEN NULL ELSE _service END,
      CASE WHEN _scoreless THEN NULL ELSE _atmosphere END,
      CASE WHEN _scoreless THEN NULL ELSE _review_model END,
      _normalized_comment
    ) RETURNING id INTO _rid;

    INSERT INTO public.review_group_visibility (
      review_id, group_id, rating_visible, comment_visible
    ) VALUES (
      _rid,
      _group_id,
      _has_review,
      true
    );
  END IF;

  -- Bara explicit registrering från Nästa stopp får konsumera kön.
  -- close_next_stop_v2_on_original_visit hanterar det atomiskt.

  SELECT display_name INTO _actor_name FROM public.profiles WHERE id = _uid;
  INSERT INTO public.activity (group_id, kind, actor_id, place_id, visit_id, payload)
  VALUES (
    _group_id,
    'visited',
    _uid,
    _place_id,
    _vid,
    jsonb_build_object(
      'text',
      COALESCE(_actor_name, 'Någon') || ' registrerade ett besök på ' ||
        COALESCE(_place_name, 'ett ställe')
    )
  );

  RETURN _vid;
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_own_review_for_visit_v2(_group_id uuid, _visit_id uuid, _taste smallint DEFAULT NULL::smallint, _value smallint DEFAULT NULL::smallint, _service smallint DEFAULT NULL::smallint, _atmosphere smallint DEFAULT NULL::smallint, _comment text DEFAULT NULL::text, _review_occasions text[] DEFAULT NULL::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _review_id uuid;
  _existing_review_id uuid;
  _existing_model text;
  _existing_overall numeric;
  _place_id uuid;
  _place_name text;
  _author_name text;
  _recipient record;
  _meal_type text;
  _is_takeaway boolean;
  _scoreless boolean;
  _review_model text;
  _overall numeric(4,2);
  _normalized_comment text := NULLIF(trim(COALESCE(_comment, '')), '');
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.group_is_active(_group_id) THEN
    RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas';
  END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte aktiv medlem i gruppen';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.visit_group_links
    WHERE visit_id = _visit_id AND group_id = _group_id
  ) THEN
    RAISE EXCEPTION 'Besöket är inte synligt i gruppen';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.visit_participants
    WHERE visit_id = _visit_id AND user_id = _uid
  ) THEN
    RAISE EXCEPTION 'Endast faktiska deltagare kan lämna ett omdöme eller en kommentar';
  END IF;

  SELECT visit.place_id, visit.meal_type, visit.is_takeaway
  INTO _place_id, _meal_type, _is_takeaway
  FROM public.visits visit
  WHERE visit.id = _visit_id
  FOR UPDATE; -- Serialize first ratings, including the case without a review row.
  IF _place_id IS NULL THEN RAISE EXCEPTION 'Besök saknas'; END IF;
  _scoreless := _meal_type = 'dryck';

  SELECT review.id, review.review_model, review.overall
  INTO _existing_review_id, _existing_model, _existing_overall
  FROM public.reviews review
  WHERE review.visit_id = _visit_id AND review.user_id = _uid FOR UPDATE;

  IF _scoreless THEN
    IF _taste IS NOT NULL OR _value IS NOT NULL OR _service IS NOT NULL OR _atmosphere IS NOT NULL THEN
      RAISE EXCEPTION 'Något att dricka ska inte ha stjärnbetyg';
    END IF;
    IF _normalized_comment IS NULL THEN RAISE EXCEPTION 'Skriv en kommentar först'; END IF;
  ELSE
    IF _existing_review_id IS NOT NULL AND _existing_model IS NULL AND _existing_overall IS NOT NULL THEN
      RAISE EXCEPTION 'Det befintliga omdömet använder den äldre betygsmodellen och ska redigeras i stället';
    END IF;
    _review_model := COALESCE(
      _existing_model,
      public.resolve_new_review_model_v1(
        _group_id,
        _place_id,
        COALESCE(_is_takeaway, false),
        _review_occasions
      )
    );
    _overall := public.derive_review_overall_v1(
      _review_model,
      _taste,
      _value,
      _service,
      _atmosphere
    );
  END IF;

  INSERT INTO public.reviews (
    visit_id, user_id, overall, taste, value, service, atmosphere, review_model, comment
  ) VALUES (
    _visit_id,
    _uid,
    CASE WHEN _scoreless THEN NULL ELSE _overall END,
    CASE WHEN _scoreless THEN NULL ELSE _taste END,
    CASE WHEN _scoreless THEN NULL ELSE _value END,
    CASE WHEN _scoreless THEN NULL ELSE _service END,
    CASE WHEN _scoreless THEN NULL ELSE _atmosphere END,
    CASE WHEN _scoreless THEN NULL ELSE _review_model END,
    _normalized_comment
  )
  ON CONFLICT (visit_id, user_id) DO UPDATE
  SET overall = EXCLUDED.overall,
      taste = EXCLUDED.taste,
      value = EXCLUDED.value,
      service = EXCLUDED.service,
      atmosphere = EXCLUDED.atmosphere,
      review_model = CASE
        WHEN reviews.review_model IS NULL THEN EXCLUDED.review_model
        ELSE reviews.review_model
      END,
      -- Existing text is edited separately, never replaced by a stale rating form.
      comment = CASE WHEN _scoreless THEN EXCLUDED.comment
                     ELSE COALESCE(reviews.comment, EXCLUDED.comment) END,
      updated_at = now()
  RETURNING id INTO _review_id;

  INSERT INTO public.review_group_visibility (
    review_id, group_id, rating_visible, comment_visible
  ) VALUES (
    _review_id, _group_id, NOT _scoreless, _existing_review_id IS NULL
  )
  ON CONFLICT (review_id, group_id) DO UPDATE
  SET rating_visible = CASE WHEN _scoreless THEN false ELSE true END,
      comment_visible = review_group_visibility.comment_visible,
      updated_at = now();

  INSERT INTO public.review_group_visibility (
    review_id, group_id, rating_visible, comment_visible
  )
  SELECT
    _review_id,
    link.group_id,
    NOT _scoreless,
    false
  FROM public.visit_group_links link
  JOIN public.memberships membership
    ON membership.group_id = link.group_id
   AND membership.user_id = _uid
   AND membership.status = 'active'
  WHERE link.visit_id = _visit_id
    AND link.group_id <> _group_id
    AND public.group_is_active(link.group_id)
  ON CONFLICT (review_id, group_id) DO UPDATE
  SET rating_visible = CASE WHEN _scoreless THEN false
                            WHEN _existing_overall IS NULL THEN true
                            ELSE review_group_visibility.rating_visible END,
      updated_at = now();

  IF _existing_overall IS NULL AND NOT _scoreless THEN
    SELECT place.name INTO _place_name
    FROM public.places place WHERE place.id = _place_id;
    SELECT profile.display_name INTO _author_name
    FROM public.profiles profile WHERE profile.id = _uid;

    FOR _recipient IN
      SELECT
        visibility.group_id,
        membership.user_id,
        group_row.name AS group_name
      FROM public.review_group_visibility visibility
      JOIN public.visit_group_links link
        ON link.visit_id = _visit_id AND link.group_id = visibility.group_id
      JOIN public.groups group_row
        ON group_row.id = visibility.group_id AND group_row.lifecycle_status = 'active'
      JOIN public.memberships membership
        ON membership.group_id = visibility.group_id AND membership.status = 'active'
      WHERE visibility.review_id = _review_id
        AND visibility.rating_visible = true
        AND membership.user_id <> _uid
    LOOP
      PERFORM public.queue_notification(
        _recipient.user_id,
        _recipient.group_id,
        'review_added',
        COALESCE(_recipient.group_name, 'Matrundan'),
        COALESCE(NULLIF(trim(_author_name), ''), 'Någon')
          || ' har lämnat sitt omdöme om '
          || COALESCE(NULLIF(trim(_place_name), ''), 'ett matställe') || '.',
        '/besok?group=' || _recipient.group_id::text
          || '&visit=' || _visit_id::text
          || '&review=' || _review_id::text,
        'review_added:' || _review_id::text
          || ':' || _recipient.group_id::text
          || ':' || _recipient.user_id::text
      );
    END LOOP;
  END IF;

  RETURN _review_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.share_visit_to_group(_visit_id uuid, _target_group_id uuid, _share_own_comment boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _place_id uuid;
  _place_name text;
  _source_group uuid;
  _actor_name text;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.group_is_active(_target_group_id) THEN
    RAISE EXCEPTION 'Målgruppen är arkiverad och kan bara läsas';
  END IF;
  IF NOT public.has_membership(_target_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte medlem i målgruppen';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.visit_participants
    WHERE visit_id = _visit_id
      AND user_id = _uid
  ) THEN
    RAISE EXCEPTION 'Du deltog inte i besöket';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.visit_group_links
    WHERE visit_id = _visit_id
      AND group_id = _target_group_id
  ) THEN
    RAISE EXCEPTION 'Besöket är redan tillagt i denna grupp'
      USING ERRCODE = 'unique_violation';
  END IF;

  SELECT v.place_id, p.name
  INTO _place_id, _place_name
  FROM public.visits v
  JOIN public.places p ON p.id = v.place_id
  WHERE v.id = _visit_id;

  IF _place_id IS NULL THEN
    RAISE EXCEPTION 'Besök saknas';
  END IF;

  SELECT group_id
  INTO _source_group
  FROM public.visit_group_links
  WHERE visit_id = _visit_id
    AND link_type = 'original'
  LIMIT 1;

  INSERT INTO public.group_places (
    group_id,
    place_id,
    added_by,
    origin,
    source_group_id
  )
  VALUES (
    _target_group_id,
    _place_id,
    _uid,
    'shared_visit',
    _source_group
  )
  ON CONFLICT (group_id, place_id) DO UPDATE
  SET collection_status = 'active',
      archived_at = NULL,
      archived_by = NULL,
      updated_at = now();

  INSERT INTO public.visit_group_links (
    visit_id,
    group_id,
    link_type,
    linked_by,
    source_group_id
  )
  VALUES (
    _visit_id,
    _target_group_id,
    'shared',
    _uid,
    _source_group
  );

  INSERT INTO public.review_group_visibility (
    review_id,
    group_id,
    rating_visible,
    comment_visible
  )
  SELECT
    r.id,
    _target_group_id,
    r.overall IS NOT NULL,
    CASE WHEN r.user_id = _uid THEN _share_own_comment ELSE false END
  FROM public.reviews r
  WHERE r.visit_id = _visit_id
    AND EXISTS (
      SELECT 1
      FROM public.memberships mm
      WHERE mm.group_id = _target_group_id
        AND mm.user_id = r.user_id
    )
  ON CONFLICT (review_id, group_id) DO NOTHING;

  SELECT display_name
  INTO _actor_name
  FROM public.profiles
  WHERE id = _uid;

  INSERT INTO public.activity (
    group_id,
    kind,
    actor_id,
    place_id,
    visit_id,
    payload
  )
  VALUES (
    _target_group_id,
    'visited',
    _uid,
    _place_id,
    _visit_id,
    jsonb_build_object(
      'text',
      coalesce(_actor_name, 'Någon') || ' lade till ett besök på ' ||
        coalesce(_place_name, 'ett ställe') || ' i gruppen',
      'shared',
      true
    )
  );

  RETURN _target_group_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.share_visit_to_group_v5(_visit_id uuid, _target_group_id uuid, _share_own_comment boolean DEFAULT false, _allow_strong_duplicate boolean DEFAULT false, _share_own_photo boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _linked boolean;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  -- Lock the real visit to serialize all new clients, without new lock tables.
  PERFORM 1 FROM public.visits WHERE id = _visit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Besök saknas'; END IF;
  PERFORM 1 FROM public.groups
    WHERE id = _target_group_id AND lifecycle_status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Målgruppen är inte aktiv'; END IF;
  PERFORM 1 FROM public.memberships
    WHERE group_id = _target_group_id AND user_id = _uid AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Du är inte aktiv medlem i målgruppen'; END IF;
  PERFORM 1 FROM public.visit_participants
    WHERE visit_id = _visit_id AND user_id = _uid FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Endast faktiska deltagare kan lägga till besöket'; END IF;

  SELECT EXISTS(SELECT 1 FROM public.visit_group_links
    WHERE visit_id = _visit_id AND group_id = _target_group_id) INTO _linked;
  IF NOT _linked THEN
    BEGIN
      PERFORM public.share_visit_to_group_v4(
        _visit_id, _target_group_id, _share_own_comment,
        _allow_strong_duplicate, _share_own_photo
      );
      RETURN _target_group_id;
    EXCEPTION WHEN unique_violation THEN
      -- A legacy client may race this transaction. Only the same visit link
      -- counts as success; unrelated constraint failures must remain errors.
      IF NOT EXISTS(SELECT 1 FROM public.visit_group_links
        WHERE visit_id = _visit_id AND group_id = _target_group_id) THEN RAISE; END IF;
    END;
  END IF;

  -- Existing link: only the caller's content can gain visibility. No activity,
  -- place metadata, rating/model edits, reactions or new visit are created.
  IF _share_own_comment THEN
    INSERT INTO public.review_group_visibility(review_id, group_id, rating_visible, comment_visible)
    SELECT review.id, _target_group_id, visit.meal_type <> 'dryck' AND review.overall IS NOT NULL, true
    FROM public.reviews review JOIN public.visits visit ON visit.id = review.visit_id
    WHERE review.visit_id = _visit_id AND review.user_id = _uid
      AND NULLIF(trim(COALESCE(review.comment, '')), '') IS NOT NULL
    ON CONFLICT(review_id, group_id) DO UPDATE
      SET comment_visible = true, updated_at = now();
  END IF;
  IF _share_own_photo THEN
    PERFORM public.grant_own_visit_photo_visibility_v1(_visit_id, _target_group_id);
  END IF;
  RETURN _target_group_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_own_review_v3(_group_id uuid, _review_id uuid, _overall numeric DEFAULT NULL::numeric, _taste smallint DEFAULT NULL::smallint, _value smallint DEFAULT NULL::smallint, _service smallint DEFAULT NULL::smallint, _atmosphere smallint DEFAULT NULL::smallint, _comment text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _visit_id uuid;
  _author_id uuid;
  _previous_comment text;
  _stored_overall numeric;
  _meal_type text;
  _review_model text;
  _scoreless boolean;
  _derived_overall numeric(4,2);
  _normalized_comment text := NULLIF(trim(COALESCE(_comment, '')), '');
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.group_is_active(_group_id) THEN RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas'; END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN RAISE EXCEPTION 'Du är inte medlem i gruppen'; END IF;

  SELECT review_row.visit_id, review_row.user_id, review_row.comment, review_row.overall, review_row.review_model, visit.meal_type
  INTO _visit_id, _author_id, _previous_comment, _stored_overall, _review_model, _meal_type
  FROM public.reviews review_row
  JOIN public.visits visit ON visit.id = review_row.visit_id
  WHERE review_row.id = _review_id FOR UPDATE OF review_row;

  IF _visit_id IS NULL THEN RAISE EXCEPTION 'Omdömet finns inte'; END IF;
  IF _author_id <> _uid THEN RAISE EXCEPTION 'Du kan bara redigera ditt eget omdöme'; END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.visit_group_links
    WHERE visit_id = _visit_id AND group_id = _group_id
  ) THEN
    RAISE EXCEPTION 'Besöket är inte synligt i gruppen';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.visit_participants
    WHERE visit_id = _visit_id AND user_id = _uid
  ) THEN
    RAISE EXCEPTION 'Endast faktiska deltagare kan ha ett omdöme eller en kommentar';
  END IF;

  _scoreless := _meal_type = 'dryck';
  IF _scoreless OR (_stored_overall IS NULL AND _review_model IS NULL) THEN
    IF _overall IS NOT NULL OR _taste IS NOT NULL OR _value IS NOT NULL OR _service IS NOT NULL OR _atmosphere IS NOT NULL THEN
      RAISE EXCEPTION 'Lämna betyget separat från kommentaren';
    END IF;
    IF _normalized_comment IS NULL THEN RAISE EXCEPTION 'Kommentaren kan inte vara tom'; END IF;

    UPDATE public.reviews
    SET comment = _normalized_comment,
        updated_at = now()
    WHERE id = _review_id AND user_id = _uid;
  ELSIF _review_model = 'food_v0_overall' THEN
    IF _overall IS NULL
       OR _overall < 1
       OR _overall > 5
       OR _overall <> trunc(_overall) THEN
      RAISE EXCEPTION 'Helhetsbetyg måste vara ett heltal 1–5 för äldre omdömen';
    END IF;
    IF _taste IS NOT NULL
       OR _value IS NOT NULL
       OR _service IS NOT NULL
       OR _atmosphere IS NOT NULL THEN
      RAISE EXCEPTION 'Historiskt helhetsbetyg saknar detaljbetyg';
    END IF;

    UPDATE public.reviews
    SET overall = _overall,
        comment = _normalized_comment,
        updated_at = now()
    WHERE id = _review_id AND user_id = _uid;
  ELSE
    IF _review_model IS NULL THEN
      RAISE EXCEPTION 'Omdömets betygsmodell saknas';
    END IF;
    IF _overall IS NOT NULL THEN
      RAISE EXCEPTION 'Helhetsbetyget härleds automatiskt för det här omdömet';
    END IF;

    _derived_overall := public.derive_review_overall_v1(
      _review_model,
      _taste,
      _value,
      _service,
      _atmosphere
    );

    UPDATE public.reviews
    SET overall = _derived_overall,
        taste = _taste,
        value = _value,
        service = _service,
        atmosphere = _atmosphere,
        comment = _normalized_comment,
        updated_at = now()
    WHERE id = _review_id AND user_id = _uid;
  END IF;

  IF NULLIF(trim(COALESCE(_previous_comment, '')), '') IS NULL
     AND _normalized_comment IS NOT NULL THEN
    UPDATE public.review_group_visibility
    SET comment_visible = true,
        updated_at = now()
    WHERE review_id = _review_id
      AND group_id = _group_id
      AND (rating_visible = true OR _scoreless)
      AND comment_visible = false;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_review_group_visibility(_review_id uuid, _group_id uuid, _rating_visible boolean, _comment_visible boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _r record;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte medlem i gruppen';
  END IF;
  SELECT r.id, r.user_id, r.visit_id, r.overall INTO _r
  FROM public.reviews r WHERE r.id = _review_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Betyget finns inte'; END IF;
  IF _r.user_id <> _uid THEN
    RAISE EXCEPTION 'Endast recensionens författare kan ändra synligheten';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.visit_group_links
                 WHERE visit_id = _r.visit_id AND group_id = _group_id) THEN
    RAISE EXCEPTION 'Besöket är inte kopplat till gruppen';
  END IF;
  IF _r.overall IS NULL AND _rating_visible THEN
    RAISE EXCEPTION 'Det finns inget betyg att visa';
  END IF;
  IF _r.overall IS NOT NULL AND _comment_visible AND NOT _rating_visible THEN
    RAISE EXCEPTION 'Kommentaren kan bara vara synlig när betyget också är synligt';
  END IF;

  INSERT INTO public.review_group_visibility (review_id, group_id, rating_visible, comment_visible)
  VALUES (_review_id, _group_id, _rating_visible, _comment_visible)
  ON CONFLICT (review_id, group_id) DO UPDATE
    SET rating_visible = EXCLUDED.rating_visible,
        comment_visible = EXCLUDED.comment_visible,
        updated_at = now();
END $function$;

CREATE OR REPLACE FUNCTION public.get_group_app_state(_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _result jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Not a member of group';
  END IF;

  WITH
  grp AS (
    SELECT g.*,
      (SELECT user_id FROM public.memberships
        WHERE group_id = g.id AND role='owner' AND status='active' LIMIT 1) AS owner_id
    FROM public.groups g WHERE g.id = _group_id
  ),
  members AS (
    SELECT m.user_id, m.role, p.display_name, p.avatar_url, p.avatar_emoji
    FROM public.memberships m LEFT JOIN public.profiles p ON p.id = m.user_id
    WHERE m.group_id = _group_id AND m.status='active'
  ),
  places_agg AS (
    SELECT gp.place_id, p.name, p.category, p.cuisines, p.address, p.area, p.city,
           p.lat, p.lng, p.photo_url,
           gp.occasions, gp.notes, gp.added_by, gp.origin, gp.created_at AS linked_at
    FROM public.group_places gp JOIN public.places p ON p.id = gp.place_id
    WHERE gp.group_id = _group_id
  ),
  visits_in_group AS (
    SELECT v.id AS visit_id, v.place_id, v.visited_on, v.meal_type, v.created_by,
           vgl.link_type, vgl.linked_by, vgl.linked_at
    FROM public.visit_group_links vgl JOIN public.visits v ON v.id = vgl.visit_id
    WHERE vgl.group_id = _group_id
  ),
  vp_relevant AS (
    SELECT vp.visit_id, vp.user_id, mm.status AS membership_status
    FROM public.visit_participants vp
    JOIN public.memberships mm
      ON mm.group_id = _group_id AND mm.user_id = vp.user_id
  ),
  vp_external AS (
    SELECT vp.visit_id, count(*)::int AS ext_count
    FROM public.visit_participants vp
    WHERE NOT EXISTS (
      SELECT 1 FROM public.memberships mm
      WHERE mm.group_id = _group_id AND mm.user_id = vp.user_id
    )
    GROUP BY vp.visit_id
  ),
  reviews_scoped AS (
    SELECT r.id AS review_id, r.visit_id, r.user_id, r.overall, r.taste, r.value, r.service,
           CASE WHEN rgv.comment_visible OR r.user_id = _uid THEN r.comment ELSE NULL END AS comment,
           rgv.rating_visible, rgv.comment_visible
    FROM public.reviews r
    JOIN public.review_group_visibility rgv
      ON rgv.review_id = r.id AND rgv.group_id = _group_id
    WHERE (
      ((rgv.rating_visible = true OR (r.overall IS NULL AND rgv.comment_visible AND r.comment IS NOT NULL))
        AND EXISTS (SELECT 1 FROM public.memberships mm
                    WHERE mm.group_id = _group_id AND mm.user_id = r.user_id))
      OR r.user_id = _uid
    )
  ),
  visits_json AS (
    SELECT jsonb_agg(jsonb_build_object(
      'id', vg.visit_id, 'placeId', vg.place_id, 'date', vg.visited_on,
      'meal', vg.meal_type, 'createdBy', vg.created_by,
      'linkType', vg.link_type, 'linkedBy', vg.linked_by, 'linkedAt', vg.linked_at,
      'countsForProgression',
        CASE WHEN vg.link_type = 'original' THEN true
             ELSE COALESCE((SELECT shared_visits_count_for_progression FROM grp), true) END,
      'externalParticipantCount', COALESCE(vpx.ext_count, 0),
      'participantIds', COALESCE(
        (SELECT jsonb_agg(vpr.user_id) FROM vp_relevant vpr WHERE vpr.visit_id = vg.visit_id),
        '[]'::jsonb),
      'participants', COALESCE(
        (SELECT jsonb_agg(jsonb_build_object(
           'id', vpr.user_id,
           'name', COALESCE(NULLIF(trim(p.display_name),''),'Medlem'),
           'avatar', p.avatar_emoji,
           'avatarImage', p.avatar_url,
           'status', vpr.membership_status
         ))
         FROM vp_relevant vpr
         LEFT JOIN public.profiles p ON p.id = vpr.user_id
         WHERE vpr.visit_id = vg.visit_id),
        '[]'::jsonb),
      'reviews', COALESCE(
        (SELECT jsonb_agg(jsonb_build_object(
          'id', rv.review_id, 'userId', rv.user_id, 'overall', rv.overall,
          'taste', rv.taste, 'value', rv.value, 'service', rv.service,
          'comment', rv.comment,
          'ratingVisible', rv.rating_visible, 'commentVisible', rv.comment_visible
        )) FROM reviews_scoped rv WHERE rv.visit_id = vg.visit_id),
        '[]'::jsonb)
    )) AS arr
    FROM visits_in_group vg LEFT JOIN vp_external vpx ON vpx.visit_id = vg.visit_id
  ),
  favs_json AS (
    SELECT jsonb_agg(jsonb_build_object('memberId', user_id, 'placeId', place_id)) AS arr
    FROM public.favorites WHERE group_id = _group_id
  ),
  act_src AS (
    SELECT * FROM public.activity WHERE group_id = _group_id
    ORDER BY created_at DESC LIMIT 50
  ),
  act_json AS (
    SELECT jsonb_agg(jsonb_build_object(
      'id', id, 'kind', kind, 'memberId', COALESCE(actor_id, _uid),
      'placeId', place_id, 'visitId', visit_id, 'at', created_at,
      'text', COALESCE(payload->>'text','Aktivitet')
    )) AS arr FROM act_src
  ),
  members_json AS (
    SELECT jsonb_agg(jsonb_build_object(
      'id', user_id, 'name', COALESCE(NULLIF(trim(display_name),''),'Medlem'),
      'avatar', avatar_emoji, 'avatarImage', avatar_url, 'role', role
    )) AS arr FROM members
  ),
  places_json AS (
    SELECT jsonb_agg(jsonb_build_object(
      'id', place_id, 'name', name, 'category', category, 'cuisines', cuisines,
      'occasions', occasions, 'address', address, 'area', area, 'city', city,
      'lat', lat, 'lng', lng, 'photo', photo_url, 'notes', notes,
      'addedBy', added_by, 'addedAt', linked_at, 'origin', origin
    )) AS arr FROM places_agg
  )
  SELECT jsonb_build_object(
    'currentUserId', _uid,
    'group', jsonb_build_object(
      'id', grp.id, 'name', grp.name, 'emoji', COALESCE(grp.emoji,'🍽️'),
      'city', COALESCE(grp.home_location_label,''),
      'createdAt', grp.created_at, 'ownerId', COALESCE(grp.owner_id, grp.created_by),
      'sharedVisitsCountForProgression', grp.shared_visits_count_for_progression,
      'homeLocation', CASE
        WHEN grp.home_location_provider IS NOT NULL
             AND grp.home_location_place_id IS NOT NULL
             AND grp.home_lat IS NOT NULL
             AND grp.home_lng IS NOT NULL
             AND grp.home_location_label IS NOT NULL
        THEN jsonb_build_object(
          'label', grp.home_location_label,
          'lat', grp.home_lat,
          'lng', grp.home_lng,
          'provider', grp.home_location_provider,
          'placeId', grp.home_location_place_id,
          'verified', true
        )
        WHEN grp.home_location_label IS NOT NULL
        THEN jsonb_build_object(
          'label', grp.home_location_label,
          'verified', false
        )
        ELSE NULL
      END
    ),
    'members', COALESCE(members_json.arr, '[]'::jsonb),
    'places', COALESCE(places_json.arr, '[]'::jsonb),
    'visits', COALESCE(visits_json.arr, '[]'::jsonb),
    'favorites', COALESCE(favs_json.arr, '[]'::jsonb),
    'activity', COALESCE(act_json.arr, '[]'::jsonb),
    'nextPlaceId', (SELECT place_id FROM public.group_next_place WHERE group_id = _group_id)
  ) INTO _result
  FROM grp, members_json, places_json, visits_json, favs_json, act_json;
  RETURN _result;
END $function$;

CREATE OR REPLACE FUNCTION public.get_personal_journey_overview_v1()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _attended_visits integer;
  _attended_places integer;
  _readable_groups integer;
  _active_groups integer;
  _pending_reviews jsonb;
  _favorite_places jsonb;
  _recent_visits jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  WITH readable_groups AS (
    SELECT group_row.id, group_row.lifecycle_status
    FROM public.memberships membership
    JOIN public.groups group_row ON group_row.id = membership.group_id
     AND group_row.lifecycle_status = 'active'
    WHERE membership.user_id = _uid
      AND membership.status = 'active'
  ),
  accessible_own_visits AS (
    SELECT DISTINCT visit.id, visit.place_id
    FROM public.visit_participants participant
    JOIN public.visits visit ON visit.id = participant.visit_id
    JOIN public.visit_group_links link ON link.visit_id = visit.id
    JOIN readable_groups readable_group ON readable_group.id = link.group_id
    WHERE participant.user_id = _uid
  )
  SELECT
    (SELECT count(*)::integer FROM accessible_own_visits),
    (SELECT count(DISTINCT place_id)::integer FROM accessible_own_visits),
    (SELECT count(*)::integer FROM readable_groups),
    (SELECT count(*)::integer FROM readable_groups WHERE lifecycle_status = 'active')
  INTO _attended_visits, _attended_places, _readable_groups, _active_groups;

  WITH readable_groups AS (
    SELECT group_row.id, group_row.name, group_row.lifecycle_status
    FROM public.memberships membership
    JOIN public.groups group_row ON group_row.id = membership.group_id
     AND group_row.lifecycle_status = 'active'
    WHERE membership.user_id = _uid
      AND membership.status = 'active'
  ),
  pending AS (
    SELECT DISTINCT
      visit.id,
      visit.place_id,
      place.name AS place_name,
      visit.visited_on,
      visit.meal_type,
      visit.is_takeaway
    FROM public.visit_participants participant
    JOIN public.visits visit ON visit.id = participant.visit_id
    JOIN public.places place ON place.id = visit.place_id
    JOIN public.visit_group_links link ON link.visit_id = visit.id
    JOIN readable_groups readable_group ON readable_group.id = link.group_id
    WHERE participant.user_id = _uid
      AND visit.meal_type <> 'dryck'
      AND visit.visited_on BETWEEN current_date - 45 AND current_date
      AND NOT EXISTS (
        SELECT 1 FROM public.reviews own_review
        WHERE own_review.visit_id = visit.id
          AND own_review.user_id = _uid
          AND own_review.overall IS NOT NULL
      )
    ORDER BY visit.visited_on DESC, visit.id DESC
    LIMIT 5
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'visitId', pending.id,
      'placeId', pending.place_id,
      'placeName', pending.place_name,
      'visitedOn', pending.visited_on,
      'mealType', pending.meal_type,
      'isTakeaway', pending.is_takeaway,
      'groups', (
        SELECT jsonb_agg(
          jsonb_build_object(
            'groupId', readable_group.id,
            'groupName', readable_group.name,
            'isArchived', readable_group.lifecycle_status = 'archived',
            'isWritable', readable_group.lifecycle_status = 'active'
          )
          ORDER BY readable_group.lifecycle_status = 'archived', lower(readable_group.name), readable_group.id
        )
        FROM public.visit_group_links link
        JOIN readable_groups readable_group ON readable_group.id = link.group_id
        WHERE link.visit_id = pending.id
      )
    )
    ORDER BY pending.visited_on DESC, pending.id DESC
  ), '[]'::jsonb)
  INTO _pending_reviews
  FROM pending;

  _favorite_places := public.list_personal_journey_places_v1(
    NULL, true, false, NULL, NULL, 4
  )->'items';
  _recent_visits := public.list_personal_journey_visits_v1(
    false, NULL, NULL, 4
  )->'items';

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'attendedVisitCount', _attended_visits,
      'attendedPlaceCount', _attended_places,
      'readableGroupCount', _readable_groups,
      'activeGroupCount', _active_groups
    ),
    'pendingReviews', _pending_reviews,
    'favoritePlaces', _favorite_places,
    'recentVisits', _recent_visits
  );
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

CREATE OR REPLACE FUNCTION public.get_personal_journey_visit_v1(_visit_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _result jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  WITH readable_groups AS (
    SELECT group_row.id, group_row.name, group_row.lifecycle_status
    FROM public.memberships membership
    JOIN public.groups group_row ON group_row.id = membership.group_id
     AND group_row.lifecycle_status = 'active'
    WHERE membership.user_id = _uid
      AND membership.status = 'active'
  ),
  contexts AS (
    SELECT jsonb_agg(
      jsonb_build_object(
        'groupId', readable_group.id,
        'groupName', readable_group.name,
        'isArchived', readable_group.lifecycle_status = 'archived',
        'isWritable', readable_group.lifecycle_status = 'active'
      )
      ORDER BY readable_group.lifecycle_status = 'archived', lower(readable_group.name), readable_group.id
    ) AS groups
    FROM public.visit_group_links link
    JOIN readable_groups readable_group ON readable_group.id = link.group_id
    WHERE link.visit_id = _visit_id
  ),
  visible_reviews AS (
    SELECT
      review.id,
      review.user_id,
      CASE
        WHEN review.user_id = _uid OR bool_or(visibility.rating_visible)
          THEN public.personal_journey_effective_review_overall_v1(review.id)
        ELSE NULL
      END AS overall,
      CASE WHEN review.user_id = _uid OR bool_or(visibility.rating_visible) THEN review.taste ELSE NULL END AS taste,
      CASE WHEN review.user_id = _uid OR bool_or(visibility.rating_visible) THEN review.value ELSE NULL END AS value,
      CASE WHEN review.user_id = _uid OR bool_or(visibility.rating_visible) THEN review.service ELSE NULL END AS service,
      CASE WHEN review.user_id = _uid OR bool_or(visibility.rating_visible) THEN review.atmosphere ELSE NULL END AS atmosphere,
      CASE WHEN review.user_id = _uid OR bool_or(visibility.rating_visible) THEN review.review_model ELSE NULL END AS review_model,
      CASE WHEN review.user_id = _uid OR bool_or(visibility.comment_visible) THEN review.comment ELSE NULL END AS comment,
      review.overall IS NOT NULL AND (review.user_id = _uid OR bool_or(visibility.rating_visible)) AS rating_visible,
      review.user_id = _uid OR bool_or(visibility.comment_visible) AS comment_visible
    FROM public.reviews review
    LEFT JOIN public.review_group_visibility visibility
      ON visibility.review_id = review.id
     AND EXISTS (
       SELECT 1
       FROM readable_groups readable_group
       WHERE readable_group.id = visibility.group_id
     )
    WHERE review.visit_id = _visit_id
    GROUP BY review.id, review.user_id, review.taste, review.value, review.service,
      review.atmosphere, review.review_model, review.comment
    HAVING review.user_id = _uid
      OR bool_or(COALESCE(visibility.rating_visible, false))
      OR bool_or(COALESCE(visibility.comment_visible, false))
  ),
  review_payload AS (
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', visible_review.id,
        'authorId', visible_review.user_id,
        'authorName', CASE
          WHEN visible_review.user_id = _uid THEN 'Du'
          WHEN public.shares_group(_uid, visible_review.user_id)
            THEN COALESCE(profile.display_name, 'Medlem')
          ELSE 'Gäst'
        END,
        'overall', visible_review.overall,
        'taste', visible_review.taste,
        'value', visible_review.value,
        'service', visible_review.service,
        'atmosphere', visible_review.atmosphere,
        'reviewModel', visible_review.review_model,
        'comment', visible_review.comment,
        'ratingVisible', visible_review.rating_visible,
        'commentVisible', visible_review.comment_visible,
        'isOwn', visible_review.user_id = _uid
      )
      ORDER BY visible_review.user_id = _uid DESC, lower(COALESCE(profile.display_name, '')), visible_review.id
    ), '[]'::jsonb) AS reviews
    FROM visible_reviews visible_review
    LEFT JOIN public.profiles profile ON profile.id = visible_review.user_id
  ),
  visible_photos AS (
    SELECT DISTINCT ON (media.id)
      media.id,
      visibility.delivery_token,
      media.mime_type,
      media.byte_size,
      media.width,
      media.height,
      media.created_at,
      media.uploaded_by = _uid AS is_own
    FROM public.visit_media_group_visibility visibility
    JOIN public.visit_media media
      ON media.id = visibility.media_id
     AND media.visit_id = visibility.visit_id
    WHERE visibility.visit_id = _visit_id
      AND EXISTS (
        SELECT 1
        FROM readable_groups readable_group
        WHERE readable_group.id = visibility.group_id
      )
    ORDER BY media.id, visibility.created_at, visibility.delivery_token
  ),
  photo_payload AS (
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'deliveryToken', visible_photo.delivery_token,
        'mimeType', visible_photo.mime_type,
        'byteSize', visible_photo.byte_size,
        'width', visible_photo.width,
        'height', visible_photo.height,
        'createdAt', visible_photo.created_at,
        'isOwn', visible_photo.is_own
      )
      ORDER BY visible_photo.created_at, visible_photo.id
    ), '[]'::jsonb) AS photos
    FROM visible_photos visible_photo
  )
  SELECT jsonb_build_object(
    'id', visit.id,
    'placeId', place.id,
    'placeName', place.name,
    'address', place.address,
    'area', place.area,
    'city', place.city,
    'visitedOn', visit.visited_on,
    'mealType', visit.meal_type,
    'isTakeaway', visit.is_takeaway,
    'participated', participant.user_id IS NOT NULL,
    'ownReviewId', own_review.id,
    'reviewPending', participant.user_id IS NOT NULL
      AND visit.meal_type <> 'dryck'
      AND own_review.overall IS NULL,
    'groups', context.groups,
    'reviews', review_payload.reviews,
    'photos', photo_payload.photos
  )
  INTO _result
  FROM public.visits visit
  JOIN public.places place ON place.id = visit.place_id
  CROSS JOIN contexts context
  CROSS JOIN review_payload
  CROSS JOIN photo_payload
  LEFT JOIN public.visit_participants participant
    ON participant.visit_id = visit.id
   AND participant.user_id = _uid
  LEFT JOIN public.reviews own_review
    ON own_review.visit_id = visit.id
   AND own_review.user_id = _uid
  WHERE visit.id = _visit_id
    AND context.groups IS NOT NULL;

  RETURN _result;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_visit_with_review_v5(uuid, uuid, date, text, uuid[], boolean, smallint, smallint, smallint, smallint, text, text[], text[]) FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.create_visit_with_review_v5(uuid, uuid, date, text, uuid[], boolean, smallint, smallint, smallint, smallint, text, text[], text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.save_own_review_for_visit_v2(uuid, uuid, smallint, smallint, smallint, smallint, text, text[]) FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.save_own_review_for_visit_v2(uuid, uuid, smallint, smallint, smallint, smallint, text, text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.share_visit_to_group(uuid, uuid, boolean) FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.share_visit_to_group(uuid, uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.share_visit_to_group_v5(uuid, uuid, boolean, boolean, boolean) FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.share_visit_to_group_v5(uuid, uuid, boolean, boolean, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.update_own_review_v3(uuid, uuid, numeric, smallint, smallint, smallint, smallint, text) FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.update_own_review_v3(uuid, uuid, numeric, smallint, smallint, smallint, smallint, text) TO authenticated;

REVOKE ALL ON FUNCTION public.set_review_group_visibility(uuid, uuid, boolean, boolean) FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.set_review_group_visibility(uuid, uuid, boolean, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.get_group_app_state(uuid) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_personal_journey_overview_v1() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_personal_journey_overview_v1() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.list_personal_journey_visits_v1(boolean, date, uuid, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.list_personal_journey_visits_v1(boolean, date, uuid, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_personal_journey_visit_v1(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_personal_journey_visit_v1(uuid) TO authenticated, service_role;

COMMIT;
