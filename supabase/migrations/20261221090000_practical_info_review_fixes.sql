BEGIN;

-- Rättningar efter oberoende granskning av PR #560 (Issue #133, #557, #558).
-- Migrationerna 20261220120000–20261220122000 finns redan i staging; allt här
-- är additivt eller ersätter funktionskroppar. Inga produktionsdata raderas.
--
-- 1. Delning av öppettider kräver en uttryckligen angiven offentlig källa.
--    Ingen tidigare privat grupplänk återanvänds.
-- 2. Sparningen skriver bara de fält användaren ändrat, med en tid per fält.
-- 3. Delning serialiseras per ställe och fält. Självrättning kräver känd
--    författare. Beslut binds till den version som visades.
-- 4. Ett äldre eller sämre källsvar ersätter inte ett nyare eller bättre.
-- 5. Ärendens fingeravtryck bortser från tidsstämplar. Konflikter avslutas
--    när källan börjar visa det föreslagna värdet.
-- 6. Rapporters fritext stannar i gruppen (neutral standard enligt planen).
-- 7. Återverifieringens räknare för förbättringar räknar ställen.

-- ---------------------------------------------------------------------------
-- Tid per fält för gruppens egna uppgifter
-- ---------------------------------------------------------------------------

ALTER TABLE public.group_places
  ADD COLUMN IF NOT EXISTS website_override_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS opening_hours_override_updated_at timestamptz;

UPDATE public.group_places
SET website_override_updated_at = CASE
      WHEN website_override IS NOT NULL THEN COALESCE(website_override_updated_at, practical_info_updated_at)
    END,
    opening_hours_override_updated_at = CASE
      WHEN opening_hours_override IS NOT NULL
        THEN COALESCE(opening_hours_override_updated_at, practical_info_updated_at)
    END
WHERE (website_override IS NOT NULL AND website_override_updated_at IS NULL)
   OR (opening_hours_override IS NOT NULL AND opening_hours_override_updated_at IS NULL);

-- ---------------------------------------------------------------------------
-- Stabila fingeravtryck för ärenden
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.place_quality_stable_json_v1(_value jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $function$
DECLARE
  _result jsonb;
  _key text;
  _item jsonb;
BEGIN
  IF _value IS NULL THEN RETURN NULL; END IF;
  IF jsonb_typeof(_value) = 'object' THEN
    _result := '{}'::jsonb;
    FOR _key, _item IN SELECT key, value FROM jsonb_each(_value) LOOP
      CONTINUE WHEN _key IN (
        'enteredAt', 'verifiedAt', 'fetchedAt', 'checkedAt', 'expiresAt',
        'partiallyParsed', 'publicSourceUrl'
      );
      _result := _result || jsonb_build_object(_key, public.place_quality_stable_json_v1(_item));
    END LOOP;
    RETURN _result;
  ELSIF jsonb_typeof(_value) = 'array' THEN
    SELECT COALESCE(jsonb_agg(public.place_quality_stable_json_v1(e) ORDER BY o), '[]'::jsonb)
    INTO _result
    FROM jsonb_array_elements(_value) WITH ORDINALITY AS t(e, o);
    RETURN _result;
  ELSIF jsonb_typeof(_value) = 'string' AND _value #>> '{}' ~* '^https?://' THEN
    RETURN to_jsonb(lower(_value #>> '{}'));
  END IF;
  RETURN _value;
END;
$function$;
REVOKE ALL ON FUNCTION public.place_quality_stable_json_v1(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.place_quality_details_fingerprint_v1(_details jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT md5(COALESCE(public.place_quality_stable_json_v1(_details), '{}'::jsonb)::text);
$function$;
REVOKE ALL ON FUNCTION public.place_quality_details_fingerprint_v1(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.upsert_place_quality_candidate_v1(
  _place_id uuid,
  _reason text,
  _field text,
  _details jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _fingerprint text := public.place_quality_details_fingerprint_v1(_details);
  _id uuid;
  _current_fingerprint text;
BEGIN
  SELECT id, details_fingerprint INTO _id, _current_fingerprint
  FROM public.place_improvement_candidates
  WHERE group_id IS NULL
    AND place_id = _place_id
    AND reason = _reason
    AND COALESCE(field, '') = COALESCE(_field, '')
    AND status IN ('open', 'needs_osm')
  FOR UPDATE;

  IF FOUND THEN
    -- Samma sakuppgifter med nya tidsstämplar ändrar inte ärendet: den frysta
    -- jämförelsebasen och versionen som visas för förvaltaren ligger kvar.
    IF _current_fingerprint IS DISTINCT FROM _fingerprint THEN
      UPDATE public.place_improvement_candidates
      SET details = COALESCE(_details, '{}'::jsonb),
          details_fingerprint = _fingerprint,
          updated_at = now()
      WHERE id = _id;
      INSERT INTO public.place_improvement_candidate_events(candidate_id, action)
      VALUES (_id, 'updated');
    END IF;
    RETURN _id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.place_improvement_candidates
    WHERE group_id IS NULL
      AND place_id = _place_id
      AND reason = _reason
      AND COALESCE(field, '') = COALESCE(_field, '')
      AND status = 'dismissed'
      AND details_fingerprint = _fingerprint
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.place_improvement_candidates(
    group_id, place_id, reason, status, field, details, details_fingerprint, updated_at
  ) VALUES (
    NULL, _place_id, _reason, 'open', _field, COALESCE(_details, '{}'::jsonb), _fingerprint, now()
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO _id;

  IF _id IS NOT NULL THEN
    INSERT INTO public.place_improvement_candidate_events(candidate_id, action)
    VALUES (_id, 'detected');
  END IF;
  RETURN _id;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_place_quality_candidate_v1(uuid, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;

UPDATE public.place_improvement_candidates
SET details_fingerprint = public.place_quality_details_fingerprint_v1(details)
WHERE group_id IS NULL
  AND details IS NOT NULL
  AND reason IN ('source_conflict', 'shared_fact_conflict', 'missing_in_source',
                 'source_value_removed', 'source_unavailable');

-- ---------------------------------------------------------------------------
-- Avsluta konflikter när källan visar just det föreslagna värdet
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.auto_resolve_matching_source_conflicts_v1(
  _place_id uuid,
  _field text,
  _source_fp text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _count integer := 0;
BEGIN
  IF _source_fp IS NULL THEN RETURN 0; END IF;
  WITH matching AS (
    SELECT c.id
    FROM public.place_improvement_candidates c
    WHERE c.group_id IS NULL
      AND c.place_id = _place_id
      AND c.reason = 'source_conflict'
      AND c.field = _field
      AND c.status IN ('open', 'needs_osm')
      AND public.place_fact_fingerprint_v1(
        _field,
        public.normalize_place_website(c.details->'matrundan'->>'website'),
        CASE WHEN jsonb_typeof(c.details->'matrundan'->'openingHours') = 'object'
          THEN c.details->'matrundan'->'openingHours' END
      ) = _source_fp
    FOR UPDATE
  ), resolved AS (
    UPDATE public.place_improvement_candidates c
    SET status = 'resolved', resolved_at = now(), dismissal_reason = NULL,
        resolution = 'Den externa källan visar nu samma uppgift som Matrundan.',
        updated_at = now()
    FROM matching m
    WHERE c.id = m.id
    RETURNING c.id
  ), events AS (
    INSERT INTO public.place_improvement_candidate_events(candidate_id, action, metadata)
    SELECT id, 'auto_resolved',
      jsonb_build_object('resolution', 'Den externa källan visar nu samma uppgift som Matrundan.')
    FROM resolved
    RETURNING candidate_id
  ), maintenance AS (
    INSERT INTO public.place_maintenance_events(work_item_kind, work_item_id, place_id, action, metadata)
    SELECT 'improvement_candidate', candidate_id, _place_id, 'auto_resolved', '{}'::jsonb FROM events
    RETURNING 1
  )
  SELECT count(*) INTO _count FROM maintenance;
  RETURN _count;
END;
$function$;
REVOKE ALL ON FUNCTION public.auto_resolve_matching_source_conflicts_v1(uuid, text, text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reconcile_place_shared_fact_v1(
  _place_id uuid,
  _field text,
  _source_website text,
  _source_hours jsonb,
  _source_verified_at timestamptz
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _fact public.place_shared_facts;
  _source_fp text := public.place_fact_fingerprint_v1(_field, _source_website, _source_hours);
  _fact_fp text;
BEGIN
  IF _source_fp IS NULL THEN RETURN 'no_source_value'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('matrundan.place_fact:' || _place_id::text || ':' || _field, 0));
  -- Ett ärende vars förslag nu syns i källan är löst, även om ingen giltig
  -- delad uppgift finns (lokal avvikelse eller utgången uppgift).
  PERFORM public.auto_resolve_matching_source_conflicts_v1(_place_id, _field, _source_fp);
  SELECT * INTO _fact FROM public.active_place_shared_fact_v1(_place_id, _field);

  IF _fact.id IS NULL THEN
    PERFORM public.auto_resolve_place_quality_candidates_v1(
      _place_id, ARRAY['missing_in_source', 'source_value_removed'], _field,
      'Den externa källan har nu uppgiften.'
    );
    RETURN 'no_shared_fact';
  END IF;

  _fact_fp := public.place_fact_fingerprint_v1(_field, _fact.website, _fact.opening_hours);
  IF _fact_fp = _source_fp THEN
    UPDATE public.place_shared_facts
    SET superseded_at = now(), superseded_reason = 'provider_confirmed'
    WHERE id = _fact.id;
    PERFORM public.auto_resolve_place_quality_candidates_v1(
      _place_id, ARRAY['missing_in_source', 'source_conflict', 'source_value_removed'], _field,
      'Den externa källan visar nu samma uppgift som Matrundan.'
    );
    RETURN 'confirmed';
  END IF;

  -- Ett redan avgjort val omprövas bara när källan visar något nytt.
  IF _fact.maintainer_confirmed_at IS NOT NULL
     AND _fact.confirmed_source_fingerprint IS NOT DISTINCT FROM _source_fp THEN
    RETURN 'decided';
  END IF;

  PERFORM public.auto_resolve_place_quality_candidates_v1(
    _place_id, ARRAY['missing_in_source', 'source_value_removed'], _field,
    'Den externa källan har nu en uppgift.'
  );
  PERFORM public.upsert_place_quality_candidate_v1(
    _place_id, 'source_conflict', _field,
    jsonb_build_object(
      'matrundan', jsonb_build_object(
        'website', _fact.website,
        'openingHours', _fact.opening_hours,
        'enteredAt', _fact.entered_at,
        'publicSourceUrl', _fact.public_source_url
      ),
      'source', jsonb_build_object(
        'website', _source_website,
        'openingHours', _source_hours,
        'verifiedAt', _source_verified_at
      )
    )
  );
  RETURN 'conflict';
END;
$function$;

REVOKE ALL ON FUNCTION public.reconcile_place_shared_fact_v1(uuid, text, text, jsonb, timestamptz)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.share_place_fact_from_group_v1(
  _actor uuid,
  _place_id uuid,
  _field text,
  _website text,
  _hours jsonb,
  _public_source_url text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _snapshot public.place_external_info_snapshots%ROWTYPE;
  _place_website text;
  _has_source boolean;
  _source_website text;
  _source_hours jsonb;
  _source_verified timestamptz;
  _source_fp text;
  _value_fp text := public.place_fact_fingerprint_v1(_field, _website, _hours);
  _fact public.place_shared_facts;
  _source_url text := public.normalize_place_website(_public_source_url);
BEGIN
  IF _value_fp IS NULL THEN RETURN 'local'; END IF;
  IF _field = 'website' THEN
    IF NOT public.safe_shared_url_v1(_website) THEN RETURN 'local_insufficient'; END IF;
    _source_url := _website;
  ELSE
    IF _source_url IS NULL OR NOT public.safe_shared_url_v1(_source_url) THEN
      RETURN 'local_insufficient';
    END IF;
  END IF;

  -- Serialisera per ställe och fält så att två grupper inte samtidigt skapar
  -- den första delade uppgiften och kolliderar.
  PERFORM pg_advisory_xact_lock(hashtextextended('matrundan.place_fact:' || _place_id::text || ':' || _field, 0));

  SELECT website INTO _place_website FROM public.places WHERE id = _place_id;
  SELECT * INTO _snapshot FROM public.place_external_info_snapshots WHERE place_id = _place_id;
  _has_source := EXISTS (
    SELECT 1 FROM public.place_sources
    WHERE place_id = _place_id AND status = 'active' AND provider IN ('geoapify', 'openstreetmap')
  );
  IF _field = 'website' THEN
    _source_website := COALESCE(_snapshot.website, public.normalize_place_website(_place_website));
    _source_verified := _snapshot.website_verified_at;
  ELSE
    _source_hours := _snapshot.opening_hours;
    _source_verified := _snapshot.opening_hours_verified_at;
  END IF;
  _source_fp := public.place_fact_fingerprint_v1(_field, _source_website, _source_hours);

  IF _source_fp IS NOT NULL THEN
    IF _source_fp = _value_fp THEN RETURN 'already_known'; END IF;
    PERFORM public.upsert_place_quality_candidate_v1(
      _place_id, 'source_conflict', _field,
      jsonb_build_object(
        'matrundan', jsonb_build_object(
          'website', _website, 'openingHours', _hours,
          'enteredAt', now(), 'publicSourceUrl', _source_url
        ),
        'source', jsonb_build_object(
          'website', _source_website, 'openingHours', _source_hours,
          'verifiedAt', _source_verified
        )
      )
    );
    RETURN 'local_conflict';
  END IF;

  SELECT * INTO _fact FROM public.place_shared_facts
  WHERE place_id = _place_id AND field = _field AND superseded_at IS NULL
  FOR UPDATE;

  IF _fact.id IS NOT NULL THEN
    IF public.place_fact_fingerprint_v1(_field, _fact.website, _fact.opening_hours) = _value_fp
       AND (_fact.expires_at IS NULL OR _fact.expires_at > now()) THEN
      RETURN 'already_known';
    END IF;
    -- En annan giltig uppgift ersätts inte tyst. Undantag: samma medlem rättar
    -- sig själv inom ett dygn, eller den tidigare uppgiften har gått ut.
    IF (_fact.expires_at IS NULL OR _fact.expires_at > now())
       AND NOT COALESCE(
         _fact.created_by IS NOT NULL AND _actor IS NOT NULL AND _fact.created_by = _actor
           AND _fact.entered_at > now() - interval '24 hours'
           AND _fact.maintainer_confirmed_at IS NULL,
         false
       ) THEN
      PERFORM public.upsert_place_quality_candidate_v1(
        _place_id, 'shared_fact_conflict', _field,
        jsonb_build_object(
          'current', jsonb_build_object(
            'website', _fact.website, 'openingHours', _fact.opening_hours,
            'enteredAt', _fact.entered_at, 'publicSourceUrl', _fact.public_source_url
          ),
          'proposed', jsonb_build_object(
            'website', _website, 'openingHours', _hours,
            'enteredAt', now(), 'publicSourceUrl', _source_url
          )
        )
      );
      RETURN 'local_conflict';
    END IF;
  END IF;

  BEGIN
    IF _fact.id IS NOT NULL THEN
      UPDATE public.place_shared_facts
      SET superseded_at = now(), superseded_reason = 'replaced'
      WHERE id = _fact.id;
    END IF;
    INSERT INTO public.place_shared_facts(
      place_id, field, website, opening_hours, public_source_url, entered_at, expires_at, created_by
    ) VALUES (
      _place_id, _field,
      CASE WHEN _field = 'website' THEN _website END,
      CASE WHEN _field = 'opening_hours' THEN _hours END,
      _source_url, now(),
      CASE WHEN _field = 'opening_hours' THEN now() + interval '6 months' END,
      _actor
    );
  EXCEPTION WHEN unique_violation THEN
    -- Gruppens egen sparning ska aldrig rullas tillbaka av en delningskollision.
    RETURN 'local_conflict';
  END;

  PERFORM public.auto_resolve_place_quality_candidates_v1(
    _place_id, ARRAY['shared_fact_conflict'], _field, 'En ny gemensam uppgift har ersatt den tidigare.'
  );
  IF _has_source THEN
    PERFORM public.upsert_place_quality_candidate_v1(
      _place_id, 'missing_in_source', _field,
      jsonb_build_object('matrundan', jsonb_build_object(
        'website', CASE WHEN _field = 'website' THEN _website END,
        'openingHours', CASE WHEN _field = 'opening_hours' THEN _hours END,
        'enteredAt', now(), 'publicSourceUrl', _source_url
      ))
    );
  END IF;
  RETURN 'shared';
END;
$function$;

REVOKE ALL ON FUNCTION public.share_place_fact_from_group_v1(uuid, uuid, text, text, jsonb, text)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Gruppens praktiska uppgifter: bara ändrade fält, uttrycklig delningskälla
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_group_place_practical_info_v3(
  _group_id uuid,
  _place_id uuid,
  _fields text[],
  _website_override text,
  _opening_hours_override jsonb,
  _source_url text,
  _source_note text,
  _share_fields text[],
  _share_source_url text,
  _expected_updated_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _fields_n text[] := COALESCE(_fields, '{}');
  _write_website boolean;
  _write_hours boolean;
  _write_source boolean;
  _website text := public.normalize_place_website(_website_override);
  _source_website text := public.normalize_place_website(_source_url);
  _share_source text := public.normalize_place_website(_share_source_url);
  _source_note_normalized text := NULLIF(
    regexp_replace(trim(COALESCE(_source_note, '')), '[[:space:]]+', ' ', 'g'), ''
  );
  _share text[] := COALESCE(_share_fields, '{}');
  _current public.group_places%ROWTYPE;
  _website_changed boolean := false;
  _hours_changed boolean := false;
  _source_changed boolean := false;
  _website_outcome text := 'unchanged';
  _hours_outcome text := 'unchanged';
  _next_website text;
  _next_hours jsonb;
  _next_source_url text;
  _next_source_note text;
  _next_website_at timestamptz;
  _next_hours_at timestamptz;
  _shared text[] := '{}';
  _now timestamptz := now();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.group_is_active(_group_id) THEN
    RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas';
  END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte aktiv medlem i gruppen';
  END IF;
  IF NOT _fields_n <@ ARRAY['website', 'opening_hours', 'source'] THEN
    RAISE EXCEPTION 'Okänt fält att spara';
  END IF;
  IF NOT _share <@ ARRAY['website', 'opening_hours'] OR NOT _share <@ _fields_n THEN
    RAISE EXCEPTION 'Okänt fält att dela';
  END IF;
  _write_website := 'website' = ANY(_fields_n);
  _write_hours := 'opening_hours' = ANY(_fields_n);
  _write_source := 'source' = ANY(_fields_n);
  IF _write_website AND _website_override IS NOT NULL AND trim(_website_override) <> ''
     AND _website IS NULL THEN
    RAISE EXCEPTION 'Ange en giltig webbplats';
  END IF;
  IF _write_source AND _source_url IS NOT NULL AND trim(_source_url) <> ''
     AND _source_website IS NULL THEN
    RAISE EXCEPTION 'Ange en giltig källänk';
  END IF;
  IF _share_source_url IS NOT NULL AND trim(_share_source_url) <> '' AND _share_source IS NULL THEN
    RAISE EXCEPTION 'Ange en giltig offentlig källa';
  END IF;
  IF _write_hours AND NOT public.valid_opening_hours_schedule_v1(_opening_hours_override) THEN
    RAISE EXCEPTION 'Öppettiderna har ett ogiltigt format';
  END IF;
  IF _write_source AND _source_note_normalized IS NOT NULL AND length(_source_note_normalized) > 1000 THEN
    RAISE EXCEPTION 'Källanteckningen får vara högst 1000 tecken';
  END IF;

  SELECT * INTO _current FROM public.group_places
  WHERE group_id = _group_id AND place_id = _place_id AND collection_status = 'active'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Matstället finns inte i gruppen'; END IF;

  -- Ett äldre formulär får aldrig skriva över eller dela en nyare ändring.
  IF _current.practical_info_updated_at IS DISTINCT FROM _expected_updated_at THEN
    RAISE EXCEPTION 'Uppgifterna har just ändrats av någon annan i gruppen. Öppna dem igen och försök på nytt.';
  END IF;

  _next_website := _current.website_override;
  _next_hours := _current.opening_hours_override;
  _next_source_url := _current.practical_info_source_url;
  _next_source_note := _current.practical_info_source_note;
  _next_website_at := _current.website_override_updated_at;
  _next_hours_at := _current.opening_hours_override_updated_at;

  IF _write_website AND _current.website_override IS DISTINCT FROM _website THEN
    _website_changed := true;
    _next_website := _website;
    _website_outcome := CASE WHEN _website IS NULL THEN 'cleared' ELSE 'local' END;
    IF _website IS NOT NULL AND 'website' = ANY(_share) THEN
      -- En webbplats är sin egen offentliga källa.
      _website_outcome := public.share_place_fact_from_group_v1(
        _uid, _place_id, 'website', _website, NULL, NULL
      );
      IF _website_outcome IN ('shared', 'already_known') THEN
        _next_website := NULL;
        _shared := array_append(_shared, 'website'::text);
      END IF;
    END IF;
    _next_website_at := CASE WHEN _next_website IS NULL THEN NULL ELSE _now END;
  END IF;

  IF _write_hours AND _current.opening_hours_override IS DISTINCT FROM _opening_hours_override THEN
    _hours_changed := true;
    _next_hours := _opening_hours_override;
    _hours_outcome := CASE WHEN _opening_hours_override IS NULL THEN 'cleared' ELSE 'local' END;
    IF _opening_hours_override IS NOT NULL AND 'opening_hours' = ANY(_share) THEN
      -- Endast den källa användaren uttryckligen angett för delningen används.
      -- Gruppens privata webbplats eller tidigare källänk återanvänds aldrig.
      _hours_outcome := public.share_place_fact_from_group_v1(
        _uid, _place_id, 'opening_hours', NULL, _opening_hours_override, _share_source
      );
      IF _hours_outcome IN ('shared', 'already_known') THEN
        _next_hours := NULL;
        _shared := array_append(_shared, 'opening_hours'::text);
      END IF;
    END IF;
    _next_hours_at := CASE WHEN _next_hours IS NULL THEN NULL ELSE _now END;
  END IF;

  IF _write_source AND (
    _current.practical_info_source_url IS DISTINCT FROM _source_website
    OR _current.practical_info_source_note IS DISTINCT FROM _source_note_normalized
  ) THEN
    _source_changed := true;
    _next_source_url := _source_website;
    _next_source_note := _source_note_normalized;
  END IF;

  IF NOT _website_changed AND NOT _hours_changed AND NOT _source_changed THEN
    RETURN jsonb_build_object(
      'website', 'unchanged', 'openingHours', 'unchanged',
      'updatedAt', _current.practical_info_updated_at,
      'websiteUpdatedAt', _current.website_override_updated_at,
      'openingHoursUpdatedAt', _current.opening_hours_override_updated_at
    );
  END IF;

  IF _next_website IS NULL AND _next_hours IS NULL THEN
    _next_source_url := NULL;
    _next_source_note := NULL;
  END IF;

  UPDATE public.group_places
  SET website_override = _next_website,
      opening_hours_override = _next_hours,
      website_override_updated_at = _next_website_at,
      opening_hours_override_updated_at = _next_hours_at,
      practical_info_source_url = _next_source_url,
      practical_info_source_note = _next_source_note,
      practical_info_updated_by = _uid,
      practical_info_updated_at = _now,
      website_cross_group_proposal_at = CASE WHEN _website_changed THEN NULL
        ELSE website_cross_group_proposal_at END,
      opening_hours_cross_group_proposal_at = CASE WHEN _hours_changed THEN NULL
        ELSE opening_hours_cross_group_proposal_at END,
      updated_at = _now
  WHERE group_id = _group_id AND place_id = _place_id;

  INSERT INTO public.group_place_practical_info_history (
    group_id, place_id, website_override, opening_hours_override,
    source_url, source_note, changed_by, changed_at, shared_fields
  ) VALUES (
    _group_id, _place_id,
    CASE WHEN _write_website THEN _website ELSE _current.website_override END,
    CASE WHEN _write_hours THEN _opening_hours_override ELSE _current.opening_hours_override END,
    _next_source_url, _next_source_note, _uid, _now, _shared
  );

  RETURN jsonb_build_object(
    'website', _website_outcome,
    'openingHours', _hours_outcome,
    'updatedAt', _now,
    'websiteUpdatedAt', _next_website_at,
    'openingHoursUpdatedAt', _next_hours_at
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.update_group_place_practical_info_v3(
  uuid, uuid, text[], text, jsonb, text, text, text[], text, timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_group_place_practical_info_v3(
  uuid, uuid, text[], text, jsonb, text, text, text[], text, timestamptz
) TO authenticated;

-- v2 fanns bara i staging. Den behålls som tunn väg utan implicit källa:
-- en delning av öppettider utan uttrycklig källa sparas lokalt.
CREATE OR REPLACE FUNCTION public.update_group_place_practical_info_v2(
  _group_id uuid,
  _place_id uuid,
  _website_override text,
  _opening_hours_override jsonb,
  _source_url text,
  _source_note text,
  _share_fields text[],
  _expected_updated_at timestamptz
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.update_group_place_practical_info_v3(
    _group_id, _place_id, ARRAY['website', 'opening_hours', 'source'],
    _website_override, _opening_hours_override, _source_url, _source_note,
    _share_fields, NULL, _expected_updated_at
  );
$function$;
REVOKE ALL ON FUNCTION public.update_group_place_practical_info_v2(
  uuid, uuid, text, jsonb, text, text, text[], timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_group_place_practical_info_v2(
  uuid, uuid, text, jsonb, text, text, text[], timestamptz
) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_group_place_practical_info_v2(
  _group_id uuid,
  _place_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _result jsonb;
  _website public.place_shared_facts;
  _hours public.place_shared_facts;
  _row public.group_places%ROWTYPE;
BEGIN
  _result := public.get_group_place_practical_info_v1(_group_id, _place_id);
  -- v1 kontrollerar medlemskap och kastar annars; raden läses först därefter.
  SELECT * INTO _row FROM public.group_places WHERE group_id = _group_id AND place_id = _place_id;
  SELECT * INTO _website FROM public.active_place_shared_fact_v1(_place_id, 'website');
  SELECT * INTO _hours FROM public.active_place_shared_fact_v1(_place_id, 'opening_hours');
  RETURN _result || jsonb_build_object(
    'websiteUpdatedAt', _row.website_override_updated_at,
    'openingHoursUpdatedAt', _row.opening_hours_override_updated_at,
    'sharedFacts', jsonb_build_object(
      'website', CASE WHEN _website.id IS NULL THEN NULL ELSE jsonb_build_object(
        'value', _website.website,
        'enteredAt', _website.entered_at,
        'confirmed', _website.maintainer_confirmed_at IS NOT NULL
      ) END,
      'openingHours', CASE WHEN _hours.id IS NULL THEN NULL ELSE jsonb_build_object(
        'value', _hours.opening_hours,
        'enteredAt', _hours.entered_at,
        'expiresAt', _hours.expires_at,
        'confirmed', _hours.maintainer_confirmed_at IS NOT NULL
      ) END
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_group_place_practical_info_v2(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_group_place_practical_info_v2(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Skydd vid omkontroll: äldre eller sämre källsvar ersätter inte bättre data
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.opening_hours_quality_v1(_value jsonb)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN _value IS NULL OR jsonb_typeof(_value->'days') <> 'array' THEN 0 ELSE
    2 * (SELECT count(*)::integer FROM jsonb_array_elements(_value->'days') d
         WHERE COALESCE((d->>'known')::boolean, false))
    + CASE WHEN COALESCE((_value->>'partiallyParsed')::boolean, false) THEN 0 ELSE 1 END
  END;
$function$;
REVOKE ALL ON FUNCTION public.opening_hours_quality_v1(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.merge_place_external_info_snapshot_v1(
  _place_id uuid,
  _provider_place_id text,
  _website text,
  _website_absent boolean,
  _opening_hours jsonb,
  _opening_hours_absent boolean,
  _opening_hours_check_date date,
  _timezone text,
  _address text,
  _area text,
  _city text,
  _lat double precision,
  _lng double precision,
  _osm_type text,
  _osm_id text,
  _cuisines text[],
  _fetched_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _current public.place_external_info_snapshots%ROWTYPE;
  _website_normalized text := public.normalize_place_website(_website);
  _address_normalized text := NULLIF(regexp_replace(trim(COALESCE(_address, '')), '[[:space:]]+', ' ', 'g'), '');
  _area_normalized text := NULLIF(regexp_replace(trim(COALESCE(_area, '')), '[[:space:]]+', ' ', 'g'), '');
  _city_normalized text := NULLIF(regexp_replace(trim(COALESCE(_city, '')), '[[:space:]]+', ' ', 'g'), '');
  _osm_type_normalized text := NULLIF(lower(trim(COALESCE(_osm_type, ''))), '');
  _osm_id_normalized text := NULLIF(trim(COALESCE(_osm_id, '')), '');
  _cuisines_normalized text[];
  _has_location boolean;
  _next_website text;
  _next_website_verified timestamptz;
  _next_website_missing timestamptz;
  _next_hours jsonb;
  _next_hours_verified timestamptz;
  _next_hours_missing timestamptz;
  _next_check_date date;
  _improved text[] := '{}';
  _removed text[] := '{}';
  _place_cuisines text[];
  _cuisines_filled boolean := false;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.place_sources ps
    WHERE ps.place_id = _place_id
      AND ps.provider = 'geoapify'
      AND ps.provider_place_id = trim(_provider_place_id)
      AND ps.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Matställets externa källa kunde inte verifieras';
  END IF;
  IF NOT public.valid_opening_hours_schedule_v1(_opening_hours) THEN
    RAISE EXCEPTION 'Öppettiderna har ett ogiltigt format';
  END IF;
  IF _fetched_at IS NULL OR _fetched_at > now() + interval '5 minutes'
     OR _fetched_at < now() - interval '1 day' THEN
    RAISE EXCEPTION 'Ogiltig hämtningstid';
  END IF;
  IF length(COALESCE(_address_normalized, '')) > 500
     OR length(COALESCE(_area_normalized, '')) > 200
     OR length(COALESCE(_city_normalized, '')) > 200 THEN
    RAISE EXCEPTION 'Kartdatan innehåller för långa platsfält';
  END IF;
  IF ((_lat IS NULL) <> (_lng IS NULL))
     OR (_lat IS NOT NULL AND (_lat < -90 OR _lat > 90 OR _lng < -180 OR _lng > 180)) THEN
    RAISE EXCEPTION 'Kartdatan innehåller en ogiltig position';
  END IF;
  IF ((_osm_type_normalized IS NULL) <> (_osm_id_normalized IS NULL))
     OR (_osm_type_normalized IS NOT NULL AND (
       _osm_type_normalized NOT IN ('node','way','relation')
       OR _osm_id_normalized !~ '^[0-9]+$'
     )) THEN
    RAISE EXCEPTION 'Kartdatan innehåller en ogiltig OpenStreetMap-identitet';
  END IF;

  -- Etiketterna normaliseras av serverns befintliga kökstolkning; här kontrolleras form.
  SELECT COALESCE(array_agg(DISTINCT c ORDER BY c), '{}')
  INTO _cuisines_normalized
  FROM (
    SELECT regexp_replace(trim(value), '[[:space:]]+', ' ', 'g') AS c
    FROM unnest(COALESCE(_cuisines, '{}')) AS value
  ) items
  WHERE c ~ '^[[:alpha:]][[:alpha:] /&-]{1,39}$';
  _cuisines_normalized := _cuisines_normalized[1:8];
  _has_location := _address_normalized IS NOT NULL AND _city_normalized IS NOT NULL
    AND _lat IS NOT NULL;

  SELECT * INTO _current FROM public.place_external_info_snapshots
  WHERE place_id = _place_id FOR UPDATE;

  -- En ny källidentitet börjar om; gamla värden hör till en annan källa.
  IF _current.place_id IS NOT NULL AND _current.provider_place_id <> trim(_provider_place_id) THEN
    DELETE FROM public.place_external_info_snapshots WHERE place_id = _place_id;
    _current := NULL;
  END IF;

  -- Ett svar som hämtades före det sparade får inte ersätta nyare data
  -- (två omkontroller som avslutas i omvänd ordning).
  IF _current.place_id IS NOT NULL AND _current.fetched_at IS NOT NULL
     AND _fetched_at < _current.fetched_at THEN
    RETURN jsonb_build_object(
      'improved', '[]'::jsonb, 'removed', '[]'::jsonb, 'cuisinesFilled', false, 'stale', true
    );
  END IF;

  -- Webbplats
  IF _website_normalized IS NOT NULL THEN
    _next_website := _website_normalized;
    _next_website_verified := _fetched_at;
    _next_website_missing := NULL;
    IF _current.website IS DISTINCT FROM _website_normalized THEN
      _improved := array_append(_improved, 'website'::text);
    END IF;
  ELSE
    _next_website := _current.website;
    _next_website_verified := _current.website_verified_at;
    _next_website_missing := _current.website_missing_since;
    IF _website_absent AND _current.website IS NOT NULL AND _current.website_missing_since IS NULL THEN
      _next_website_missing := now();
      _removed := array_append(_removed, 'website'::text);
    END IF;
  END IF;

  -- Öppettider
  -- Ett nytt schema ersätter det sparade om det inte uttryckligen är äldre och
  -- antingen har ett strikt nyare kontrolldatum eller minst samma kvalitet.
  -- Ett sämre tolkat svar ersätter alltså inte ett bättre tolkat.
  IF _opening_hours IS NOT NULL
     AND (
       _current.opening_hours IS NULL
       OR (
         NOT (
           _current.opening_hours_check_date IS NOT NULL
           AND _opening_hours_check_date IS NOT NULL
           AND _opening_hours_check_date < _current.opening_hours_check_date
         )
         AND (
           (_opening_hours_check_date IS NOT NULL
             AND (_current.opening_hours_check_date IS NULL
               OR _opening_hours_check_date > _current.opening_hours_check_date))
           OR public.opening_hours_quality_v1(_opening_hours)
             >= public.opening_hours_quality_v1(_current.opening_hours)
         )
       )
     ) THEN
    _next_hours := _opening_hours;
    _next_hours_verified := _fetched_at;
    _next_hours_missing := NULL;
    _next_check_date := _opening_hours_check_date;
    IF public.place_fact_fingerprint_v1('opening_hours', NULL, _current.opening_hours)
       IS DISTINCT FROM public.place_fact_fingerprint_v1('opening_hours', NULL, _opening_hours) THEN
      _improved := array_append(_improved, 'opening_hours'::text);
    END IF;
  ELSE
    _next_hours := _current.opening_hours;
    _next_hours_verified := _current.opening_hours_verified_at;
    _next_hours_missing := _current.opening_hours_missing_since;
    _next_check_date := _current.opening_hours_check_date;
    IF _opening_hours IS NULL AND _opening_hours_absent
       AND _current.opening_hours IS NOT NULL AND _current.opening_hours_missing_since IS NULL THEN
      _next_hours_missing := now();
      _removed := array_append(_removed, 'opening_hours'::text);
    END IF;
  END IF;

  INSERT INTO public.place_external_info_snapshots (
    place_id, provider, provider_place_id, website, opening_hours, timezone,
    address, area, city, lat, lng, osm_type, osm_id,
    fetched_at, fingerprint, updated_at,
    website_verified_at, opening_hours_verified_at,
    website_missing_since, opening_hours_missing_since,
    opening_hours_check_date, cuisines
  ) VALUES (
    _place_id, 'geoapify', trim(_provider_place_id), _next_website, _next_hours,
    COALESCE(NULLIF(trim(COALESCE(_timezone, '')), ''), _current.timezone),
    CASE WHEN _has_location THEN _address_normalized ELSE _current.address END,
    CASE WHEN _has_location THEN _area_normalized ELSE _current.area END,
    CASE WHEN _has_location THEN _city_normalized ELSE _current.city END,
    CASE WHEN _has_location THEN _lat ELSE _current.lat END,
    CASE WHEN _has_location THEN _lng ELSE _current.lng END,
    COALESCE(_osm_type_normalized, _current.osm_type),
    COALESCE(_osm_id_normalized, _current.osm_id),
    _fetched_at,
    md5(jsonb_build_object('website', _next_website, 'openingHours', _next_hours)::text),
    now(),
    _next_website_verified, _next_hours_verified,
    _next_website_missing, _next_hours_missing,
    _next_check_date,
    CASE WHEN cardinality(_cuisines_normalized) > 0 THEN _cuisines_normalized ELSE _current.cuisines END
  )
  ON CONFLICT (place_id) DO UPDATE
  SET provider = EXCLUDED.provider,
      provider_place_id = EXCLUDED.provider_place_id,
      website = EXCLUDED.website,
      opening_hours = EXCLUDED.opening_hours,
      timezone = EXCLUDED.timezone,
      address = EXCLUDED.address,
      area = EXCLUDED.area,
      city = EXCLUDED.city,
      lat = EXCLUDED.lat,
      lng = EXCLUDED.lng,
      osm_type = EXCLUDED.osm_type,
      osm_id = EXCLUDED.osm_id,
      fetched_at = EXCLUDED.fetched_at,
      fingerprint = EXCLUDED.fingerprint,
      updated_at = now(),
      website_verified_at = EXCLUDED.website_verified_at,
      opening_hours_verified_at = EXCLUDED.opening_hours_verified_at,
      website_missing_since = EXCLUDED.website_missing_since,
      opening_hours_missing_since = EXCLUDED.opening_hours_missing_since,
      opening_hours_check_date = EXCLUDED.opening_hours_check_date,
      cuisines = EXCLUDED.cuisines;

  -- Kök fylls endast i när stället helt saknar kök. Befintliga värden ersätts aldrig.
  IF cardinality(_cuisines_normalized) > 0 THEN
    SELECT cuisines INTO _place_cuisines FROM public.places WHERE id = _place_id FOR UPDATE;
    IF cardinality(COALESCE(_place_cuisines, '{}')) = 0 THEN
      UPDATE public.places SET cuisines = _cuisines_normalized, updated_at = now()
      WHERE id = _place_id;
      _cuisines_filled := true;
    END IF;
  END IF;

  -- Avstämning mot delade uppgifter och ärenden per fält.
  IF _website_normalized IS NOT NULL THEN
    PERFORM public.reconcile_place_shared_fact_v1(_place_id, 'website', _website_normalized, NULL, _fetched_at);
  END IF;
  IF _next_hours IS NOT NULL AND _next_hours_verified = _fetched_at THEN
    PERFORM public.reconcile_place_shared_fact_v1(_place_id, 'opening_hours', NULL, _next_hours, _fetched_at);
  END IF;
  IF 'website' = ANY(_removed) THEN
    PERFORM public.upsert_place_quality_candidate_v1(_place_id, 'source_value_removed', 'website',
      jsonb_build_object('source', jsonb_build_object(
        'website', _current.website, 'verifiedAt', _current.website_verified_at)));
  END IF;
  IF 'opening_hours' = ANY(_removed) THEN
    PERFORM public.upsert_place_quality_candidate_v1(_place_id, 'source_value_removed', 'opening_hours',
      jsonb_build_object('source', jsonb_build_object(
        'openingHours', _current.opening_hours, 'verifiedAt', _current.opening_hours_verified_at)));
  END IF;
  PERFORM public.auto_resolve_place_quality_candidates_v1(
    _place_id, ARRAY['source_unavailable'], NULL, 'Källan svarar igen.'
  );

  RETURN jsonb_build_object(
    'improved', to_jsonb(_improved),
    'removed', to_jsonb(_removed),
    'cuisinesFilled', _cuisines_filled
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.merge_place_external_info_snapshot_v1(
  uuid, text, text, boolean, jsonb, boolean, date, text, text, text, text,
  double precision, double precision, text, text, text[], timestamptz
) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.decide_place_fact_conflict_v2(
  _work_item_id uuid,
  _decision text,
  _expected_updated_at timestamptz
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _candidate public.place_improvement_candidates%ROWTYPE;
  _value jsonb;
  _source jsonb;
  _website text;
  _hours jsonb;
  _source_fp text;
  _snapshot public.place_external_info_snapshots%ROWTYPE;
  _place_website text;
  _live_source_fp text;
  _frozen_source_fp text;
  _fact public.place_shared_facts;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.place_maintainers pm WHERE pm.user_id = _uid) THEN
    RAISE EXCEPTION 'Du har inte behörighet till Platsunderhåll';
  END IF;
  -- Samma låsordning som delning och avstämning: fältlås före radlås.
  SELECT * INTO _candidate FROM public.place_improvement_candidates WHERE id = _work_item_id;
  IF _candidate.id IS NULL THEN RAISE EXCEPTION 'Underhållsärendet finns inte'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'matrundan.place_fact:' || _candidate.place_id::text || ':' || COALESCE(_candidate.field, ''), 0));
  SELECT * INTO _candidate FROM public.place_improvement_candidates
  WHERE id = _work_item_id FOR UPDATE;
  IF _candidate.id IS NULL THEN RAISE EXCEPTION 'Underhållsärendet finns inte'; END IF;
  IF _candidate.status NOT IN ('open', 'needs_osm') THEN
    RAISE EXCEPTION 'Underhållsärendet är redan avslutat';
  END IF;
  IF NOT (
    (_candidate.reason = 'source_conflict' AND _decision IN ('use_matrundan', 'use_source'))
    OR (_candidate.reason = 'shared_fact_conflict' AND _decision IN ('use_matrundan', 'keep_current'))
  ) THEN
    RAISE EXCEPTION 'Beslutet passar inte ärendet';
  END IF;

  -- Beslutet gäller den version som visades. Har ärendet eller jämförelsen
  -- ändrats sedan dess måste underhållaren se det nya läget först.
  IF _expected_updated_at IS NULL
     OR date_trunc('milliseconds', COALESCE(_candidate.updated_at, _candidate.created_at))
        IS DISTINCT FROM date_trunc('milliseconds', _expected_updated_at) THEN
    RAISE EXCEPTION 'Ärendet har ändrats sedan du öppnade det. Läs om och försök igen.';
  END IF;
  IF _candidate.reason = 'source_conflict' THEN
    SELECT * INTO _snapshot FROM public.place_external_info_snapshots WHERE place_id = _candidate.place_id;
    SELECT website INTO _place_website FROM public.places WHERE id = _candidate.place_id;
    _live_source_fp := public.place_fact_fingerprint_v1(
      _candidate.field,
      CASE WHEN _candidate.field = 'website'
        THEN COALESCE(_snapshot.website, public.normalize_place_website(_place_website)) END,
      CASE WHEN _candidate.field = 'opening_hours' THEN _snapshot.opening_hours END
    );
    _frozen_source_fp := public.place_fact_fingerprint_v1(
      _candidate.field,
      public.normalize_place_website(_candidate.details->'source'->>'website'),
      CASE WHEN jsonb_typeof(_candidate.details->'source'->'openingHours') = 'object'
        THEN _candidate.details->'source'->'openingHours' END
    );
    IF _live_source_fp IS DISTINCT FROM _frozen_source_fp THEN
      RAISE EXCEPTION 'Källans uppgift har ändrats sedan du öppnade ärendet. Läs om och försök igen.';
    END IF;
  ELSE
    SELECT * INTO _fact FROM public.active_place_shared_fact_v1(_candidate.place_id, _candidate.field);
    IF public.place_fact_fingerprint_v1(_candidate.field, _fact.website, _fact.opening_hours)
       IS DISTINCT FROM public.place_fact_fingerprint_v1(
         _candidate.field,
         public.normalize_place_website(_candidate.details->'current'->>'website'),
         CASE WHEN jsonb_typeof(_candidate.details->'current'->'openingHours') = 'object'
           THEN _candidate.details->'current'->'openingHours' END
       ) THEN
      RAISE EXCEPTION 'Den gemensamma uppgiften har ändrats sedan du öppnade ärendet. Läs om och försök igen.';
    END IF;
  END IF;

  IF _decision = 'use_matrundan' THEN
    _value := CASE WHEN _candidate.reason = 'source_conflict'
      THEN _candidate.details->'matrundan' ELSE _candidate.details->'proposed' END;
    _website := public.normalize_place_website(_value->>'website');
    _hours := CASE WHEN jsonb_typeof(_value->'openingHours') = 'object' THEN _value->'openingHours' END;
    IF public.place_fact_fingerprint_v1(_candidate.field, _website, _hours) IS NULL
       OR (_candidate.field = 'opening_hours' AND NOT public.valid_opening_hours_schedule_v1(_hours)) THEN
      RAISE EXCEPTION 'Ärendet saknar en användbar uppgift';
    END IF;
    _source := _candidate.details->'source';
    _source_fp := CASE WHEN _candidate.reason = 'source_conflict' THEN public.place_fact_fingerprint_v1(
      _candidate.field, public.normalize_place_website(_source->>'website'),
      CASE WHEN jsonb_typeof(_source->'openingHours') = 'object' THEN _source->'openingHours' END) END;
    UPDATE public.place_shared_facts SET superseded_at = now(), superseded_reason = 'replaced'
    WHERE place_id = _candidate.place_id AND field = _candidate.field AND superseded_at IS NULL;
    INSERT INTO public.place_shared_facts(
      place_id, field, website, opening_hours, public_source_url, entered_at, expires_at,
      maintainer_confirmed_at, confirmed_source_fingerprint
    ) VALUES (
      _candidate.place_id, _candidate.field,
      CASE WHEN _candidate.field = 'website' THEN _website END,
      CASE WHEN _candidate.field = 'opening_hours' THEN _hours END,
      public.normalize_place_website(_value->>'publicSourceUrl'),
      COALESCE((_value->>'enteredAt')::timestamptz, now()),
      CASE WHEN _candidate.field = 'opening_hours'
        THEN COALESCE((_value->>'enteredAt')::timestamptz, now()) + interval '6 months' END,
      CASE WHEN _candidate.reason = 'source_conflict' THEN now() END,
      _source_fp
    );
  ELSIF _decision = 'use_source' THEN
    UPDATE public.place_shared_facts SET superseded_at = now(), superseded_reason = 'maintainer_rejected'
    WHERE place_id = _candidate.place_id AND field = _candidate.field AND superseded_at IS NULL;
  END IF;

  UPDATE public.place_improvement_candidates
  SET status = 'resolved', resolved_at = now(), dismissal_reason = NULL, updated_at = now(),
      resolution = CASE _decision
        WHEN 'use_matrundan' THEN 'Matrundans uppgift gäller.'
        WHEN 'use_source' THEN 'Källans uppgift gäller.'
        ELSE 'Den befintliga gemensamma uppgiften gäller.' END
  WHERE id = _candidate.id;
  INSERT INTO public.place_improvement_candidate_events(candidate_id, action, actor_id, metadata)
  VALUES (_candidate.id, 'decided', _uid, jsonb_build_object('decision', _decision));
  INSERT INTO public.place_maintenance_events(work_item_kind, work_item_id, place_id, action, actor_id, metadata)
  VALUES ('improvement_candidate', _candidate.id, _candidate.place_id, 'decided', _uid,
    jsonb_build_object('decision', _decision));
  RETURN 'resolved';
END;
$function$;

REVOKE ALL ON FUNCTION public.decide_place_fact_conflict_v2(uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_place_fact_conflict_v2(uuid, text, timestamptz) TO authenticated;

-- Den versionslösa vägen stängs: en äldre klient ombeds läsa om.
CREATE OR REPLACE FUNCTION public.decide_place_fact_conflict_v1(
  _work_item_id uuid,
  _decision text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Uppdatera sidan och försök igen.';
END;
$function$;
REVOKE ALL ON FUNCTION public.decide_place_fact_conflict_v1(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_place_fact_conflict_v1(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_place_reverification_v1(
  _run_id uuid,
  _place_id uuid,
  _provider_place_id text,
  _outcome text,
  _website text DEFAULT NULL,
  _website_absent boolean DEFAULT false,
  _opening_hours jsonb DEFAULT NULL,
  _opening_hours_absent boolean DEFAULT false,
  _opening_hours_check_date date DEFAULT NULL,
  _timezone text DEFAULT NULL,
  _cuisines text[] DEFAULT NULL,
  _fetched_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _state public.place_reverification_state%ROWTYPE;
  _merge jsonb := '{}'::jsonb;
  _improved integer := 0;
  _removed integer := 0;
  _cuisines_filled integer := 0;
  _osm_linked boolean;
BEGIN
  IF _outcome NOT IN ('ok', 'not_found', 'failed') THEN RAISE EXCEPTION 'Ogiltigt utfall'; END IF;
  SELECT * INTO _state FROM public.place_reverification_state WHERE place_id = _place_id FOR UPDATE;
  IF _state.place_id IS NULL OR _state.claim_run_id IS DISTINCT FROM _run_id
     OR _state.claimed_until IS NULL OR _state.claimed_until < now() THEN
    RETURN jsonb_build_object('status', 'stale');
  END IF;

  IF _outcome = 'ok' THEN
    _merge := public.merge_place_external_info_snapshot_v1(
      _place_id, _provider_place_id, _website, COALESCE(_website_absent, false),
      _opening_hours, COALESCE(_opening_hours_absent, false), _opening_hours_check_date,
      _timezone, NULL, NULL, NULL, NULL, NULL, NULL, NULL, _cuisines, _fetched_at
    );
    -- Räknarna avser ställen, inte fält: ett ställe räknas en gång.
    _cuisines_filled := CASE WHEN COALESCE((_merge->>'cuisinesFilled')::boolean, false) THEN 1 ELSE 0 END;
    _improved := CASE WHEN jsonb_array_length(COALESCE(_merge->'improved', '[]'::jsonb)) > 0
      OR _cuisines_filled = 1 THEN 1 ELSE 0 END;
    _removed := CASE WHEN jsonb_array_length(COALESCE(_merge->'removed', '[]'::jsonb)) > 0
      THEN 1 ELSE 0 END;
    _osm_linked := _state.pending_osm_index_generation IS NOT NULL
      AND _state.pending_osm_tag_fingerprint IS NOT NULL;
    UPDATE public.place_reverification_state
    SET claimed_until = NULL, claim_run_id = NULL,
        last_success_at = now(), consecutive_failures = 0, not_found_count = 0,
        osm_tag_fingerprint = pending_osm_tag_fingerprint,
        osm_index_generation = pending_osm_index_generation,
        osm_index_missing_since = CASE
          WHEN pending_osm_index_generation IS NOT NULL AND pending_osm_tag_fingerprint IS NULL
            AND EXISTS (SELECT 1 FROM public.place_sources ps WHERE ps.place_id = _place_id
              AND ps.provider = 'openstreetmap' AND ps.status = 'active')
          THEN COALESCE(osm_index_missing_since, now())
          ELSE NULL END,
        next_check_at = now() + CASE WHEN _osm_linked THEN interval '90 days' ELSE interval '30 days' END
    WHERE place_id = _place_id;
  ELSIF _outcome = 'not_found' THEN
    UPDATE public.place_reverification_state
    SET claimed_until = NULL, claim_run_id = NULL,
        not_found_count = not_found_count + 1,
        next_check_at = now() + interval '7 days'
    WHERE place_id = _place_id;
    IF _state.not_found_count + 1 >= 2 THEN
      PERFORM public.upsert_place_quality_candidate_v1(
        _place_id, 'source_unavailable', NULL,
        jsonb_build_object('source', jsonb_build_object('providerPlaceId', _provider_place_id))
      );
    END IF;
  ELSE
    UPDATE public.place_reverification_state
    SET claimed_until = NULL, claim_run_id = NULL,
        consecutive_failures = consecutive_failures + 1
    WHERE place_id = _place_id;
  END IF;

  UPDATE public.place_reverification_runs
  SET checked = checked + CASE WHEN _outcome = 'ok' THEN 1 ELSE 0 END,
      improved = improved + _improved,
      removed = removed + _removed,
      cuisines_filled = cuisines_filled + _cuisines_filled,
      not_found = not_found + CASE WHEN _outcome = 'not_found' THEN 1 ELSE 0 END,
      failed = failed + CASE WHEN _outcome = 'failed' THEN 1 ELSE 0 END
  WHERE id = _run_id;

  RETURN jsonb_build_object('status', 'done', 'merge', _merge);
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_place_reverification_v1(
  uuid, uuid, text, text, text, boolean, jsonb, boolean, date, text, text[], timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_place_reverification_v1(
  uuid, uuid, text, text, text, boolean, jsonb, boolean, date, text, text[], timestamptz
) TO service_role;

CREATE OR REPLACE FUNCTION public.get_place_reverification_summary_v1()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _run public.place_reverification_runs%ROWTYPE;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.place_maintainers pm WHERE pm.user_id = _uid) THEN
    RAISE EXCEPTION 'Du har inte behörighet till Platsunderhåll';
  END IF;
  SELECT * INTO _run FROM public.place_reverification_runs
  WHERE status = 'finished' AND trigger <> 'test'
  ORDER BY started_at DESC LIMIT 1;
  IF _run.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'finishedAt', _run.finished_at, 'checked', _run.checked,
    'improved', _run.improved, 'failed', _run.failed
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_place_reverification_summary_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_place_reverification_summary_v1() TO authenticated;

-- ---------------------------------------------------------------------------
-- Rapporters fritext stannar i gruppen (planens neutrala standard)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_place_data_report_v2(
  _group_id uuid,
  _place_id uuid,
  _category text,
  _description text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.create_place_data_report_v1(_group_id, _place_id, _category, _description);
$function$;
REVOKE ALL ON FUNCTION public.create_place_data_report_v2(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_place_data_report_v2(uuid, uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_place_data_report_from_suggestion_v2(
  _group_id uuid,
  _provider text,
  _provider_place_id text,
  _name text,
  _address text,
  _city text,
  _website text,
  _lat double precision,
  _lng double precision,
  _category text,
  _description text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.create_place_data_report_from_suggestion_v1(
    _group_id, _provider, _provider_place_id, _name, _address, _city, _website,
    _lat, _lng, _category, _description
  );
$function$;
REVOKE ALL ON FUNCTION public.create_place_data_report_from_suggestion_v2(
  uuid, text, text, text, text, text, text, double precision, double precision, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_place_data_report_from_suggestion_v2(
  uuid, text, text, text, text, text, text, double precision, double precision, text, text
) TO authenticated;

-- Text som delades under stagingtestet döljs igen. Kolumnen ligger kvar för
-- ett eventuellt framtida, uttryckligt samtycke.
UPDATE public.place_data_reports
SET description_shared_at = NULL
WHERE description_shared_at IS NOT NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
