BEGIN;

-- Uppföljning av slutgranskningen av PR #560 (Issue #133, #557, #558).
-- Migrationerna t.o.m. 20261221090000 finns redan i staging och ändras inte;
-- här ersätts två funktionskroppar. Inga data ändras eller raderas.
--
-- 1. Öppettider: ett delvis tolkat schema ersätter aldrig ett mer fullständigt,
--    inte heller med nyare eller första kontrolldatum. Ett helt tolkat schema
--    slår igenom om det inte är uttryckligen äldre.
-- 2. Ett öppet källkonfliktärende utan aktiv gemensam uppgift jämförs med
--    källans nuvarande värde när källan ändras, så att det går att avgöra.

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
  -- Ett helt tolkat schema ersätter det sparade om det inte har ett uttryckligen
  -- äldre kontrolldatum: det är källans aktuella uppgift, även om färre dagar
  -- anges. Ett delvis tolkat schema ersätter bara ett schema som är minst lika
  -- fullständigt, oavsett kontrolldatum. Behålls det sparade schemat behåller
  -- det också sitt bekräftelsedatum och kontrolldatum, så gamla tider märks
  -- aldrig som nybekräftade.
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
           NOT COALESCE((_opening_hours->>'partiallyParsed')::boolean, false)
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
  _open_details jsonb;
BEGIN
  IF _source_fp IS NULL THEN RETURN 'no_source_value'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('matrundan.place_fact:' || _place_id::text || ':' || _field, 0));
  -- Ett ärende vars förslag nu syns i källan är löst, även om ingen giltig
  -- delad uppgift finns (lokal avvikelse eller utgången uppgift).
  PERFORM public.auto_resolve_matching_source_conflicts_v1(_place_id, _field, _source_fp);
  SELECT * INTO _fact FROM public.active_place_shared_fact_v1(_place_id, _field);

  IF _fact.id IS NULL THEN
    -- Ett öppet källkonfliktärende utan aktiv gemensam uppgift jämförs med
    -- källans nuvarande värde. Annars ligger en gammal jämförelse kvar som
    -- ingen förvaltare kan avgöra. Ny jämförelse ger ny version, så ett beslut
    -- på den gamla avvisas och den nya kan avgöras efter omladdning.
    SELECT c.details INTO _open_details
    FROM public.place_improvement_candidates c
    WHERE c.group_id IS NULL AND c.place_id = _place_id AND c.reason = 'source_conflict'
      AND c.field = _field AND c.status IN ('open', 'needs_osm');
    IF FOUND AND jsonb_typeof(_open_details->'matrundan') = 'object' THEN
      PERFORM public.upsert_place_quality_candidate_v1(
        _place_id, 'source_conflict', _field,
        jsonb_build_object(
          'matrundan', _open_details->'matrundan',
          'source', jsonb_build_object(
            'website', _source_website,
            'openingHours', _source_hours,
            'verifiedAt', _source_verified_at
          )
        )
      );
    END IF;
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

NOTIFY pgrst, 'reload schema';

COMMIT;
