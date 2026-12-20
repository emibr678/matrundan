BEGIN;

-- Issue #133/#557/#558: gemensamma sakuppgifter för samma kanoniska matställe.
--
-- Lager per fält (högst först): gruppens eget val, platsunderhållarbekräftad
-- delad uppgift, extern källa (Geoapify/OSM-snapshot, därefter äldre
-- places.website), giltig delad medlemsuppgift. En delad uppgift har ingen
-- grupp- eller medlemsidentitet utåt och skapas endast när en medlem
-- uttryckligen valt att dela ett ändrat fält i samma låsta sparhandling.
-- Inga befintliga privata gruppuppgifter globaliseras retroaktivt.

-- ---------------------------------------------------------------------------
-- 1. Tabeller och kolumner
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.place_shared_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id uuid NOT NULL REFERENCES public.places(id) ON DELETE CASCADE,
  field text NOT NULL,
  website text,
  opening_hours jsonb,
  public_source_url text,
  entered_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  maintainer_confirmed_at timestamptz,
  confirmed_source_fingerprint text,
  superseded_at timestamptz,
  superseded_reason text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT place_shared_facts_field_check CHECK (field IN ('website', 'opening_hours')),
  CONSTRAINT place_shared_facts_value_check CHECK (
    (field = 'website' AND website IS NOT NULL AND opening_hours IS NULL AND expires_at IS NULL)
    OR (field = 'opening_hours' AND opening_hours IS NOT NULL AND website IS NULL AND expires_at IS NOT NULL)
  ),
  CONSTRAINT place_shared_facts_website_check CHECK (website IS NULL OR length(website) <= 500),
  CONSTRAINT place_shared_facts_source_check CHECK (
    public_source_url IS NULL OR length(public_source_url) <= 500
  ),
  CONSTRAINT place_shared_facts_superseded_check CHECK (
    (superseded_at IS NULL AND superseded_reason IS NULL)
    OR (superseded_at IS NOT NULL AND superseded_reason IN (
      'replaced', 'provider_confirmed', 'maintainer_rejected', 'merged'
    ))
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS place_shared_facts_active_uidx
  ON public.place_shared_facts(place_id, field)
  WHERE superseded_at IS NULL;

ALTER TABLE public.place_shared_facts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.place_shared_facts FROM PUBLIC, anon, authenticated;

-- Samma identitetsskydd som övriga platsrelaterade tabeller (#551).
CREATE TRIGGER z_place_merge_fence BEFORE INSERT OR UPDATE OR DELETE ON public.place_shared_facts
  FOR EACH STATEMENT EXECUTE FUNCTION private.place_merge_fence_v1();
CREATE TRIGGER place_merge_current BEFORE INSERT OR UPDATE OF place_id ON public.place_shared_facts
  FOR EACH ROW EXECUTE FUNCTION private.reject_retired_place_v1();

ALTER TABLE public.place_external_info_snapshots
  ADD COLUMN IF NOT EXISTS website_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS opening_hours_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS website_missing_since timestamptz,
  ADD COLUMN IF NOT EXISTS opening_hours_missing_since timestamptz,
  ADD COLUMN IF NOT EXISTS opening_hours_check_date date,
  ADD COLUMN IF NOT EXISTS cuisines text[];

-- Befintliga värden kontrollerades senast vid fetched_at.
UPDATE public.place_external_info_snapshots
SET website_verified_at = CASE WHEN website IS NOT NULL THEN fetched_at END,
    opening_hours_verified_at = CASE WHEN opening_hours IS NOT NULL THEN fetched_at END
WHERE website_verified_at IS NULL AND opening_hours_verified_at IS NULL;

ALTER TABLE public.group_place_practical_info_history
  ADD COLUMN IF NOT EXISTS shared_fields text[] NOT NULL DEFAULT '{}';

-- Neutrala, globala ärenden per ställe och fält. Den gamla gruppbundna orsaken
-- behåller sin grupp; nya systemorsaker har ingen grupp.
ALTER TABLE public.place_improvement_candidates
  ALTER COLUMN group_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS field text,
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS details_fingerprint text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;

ALTER TABLE public.place_improvement_candidates
  DROP CONSTRAINT IF EXISTS place_improvement_candidates_reason_check;
ALTER TABLE public.place_improvement_candidates
  ADD CONSTRAINT place_improvement_candidates_reason_check CHECK (
    reason IN (
      'unmatched_verified_manual',
      'missing_in_source',
      'source_conflict',
      'source_value_removed',
      'shared_fact_conflict',
      'source_unavailable'
    )
  );
ALTER TABLE public.place_improvement_candidates
  ADD CONSTRAINT place_improvement_candidates_scope_check CHECK (
    (reason = 'unmatched_verified_manual' AND group_id IS NOT NULL AND field IS NULL)
    OR (reason = 'source_unavailable' AND group_id IS NULL AND field IS NULL)
    OR (reason NOT IN ('unmatched_verified_manual', 'source_unavailable')
        AND group_id IS NULL AND field IN ('website', 'opening_hours'))
  );

CREATE UNIQUE INDEX IF NOT EXISTS place_improvement_candidates_global_unresolved_uidx
  ON public.place_improvement_candidates(place_id, reason, COALESCE(field, ''))
  WHERE group_id IS NULL AND status IN ('open', 'needs_osm');

ALTER TABLE public.place_improvement_candidate_events
  DROP CONSTRAINT IF EXISTS place_improvement_candidate_events_action_check;
ALTER TABLE public.place_improvement_candidate_events
  ADD CONSTRAINT place_improvement_candidate_events_action_check CHECK (
    action IN (
      'marked_needs_osm',
      'dismissed',
      'provider_source_linked',
      'resolved_active_source',
      'detected',
      'updated',
      'auto_resolved',
      'resolved',
      'decided'
    )
  );

ALTER TABLE public.place_maintenance_events
  DROP CONSTRAINT IF EXISTS place_maintenance_events_action_check;
ALTER TABLE public.place_maintenance_events
  ADD CONSTRAINT place_maintenance_events_action_check CHECK (
    action IN (
      'marked_needs_osm', 'dismissed', 'resolved', 'provider_source_linked',
      'auto_resolved', 'decided'
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Smala hjälpfunktioner (endast servern)
-- ---------------------------------------------------------------------------

-- En delbar länk: säker publik adress utan inloggningsuppgifter, port,
-- IP-literal, frågesträng eller fragment som kan läcka privata parametrar.
CREATE OR REPLACE FUNCTION public.safe_shared_url_v1(_value text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  WITH normalized AS (SELECT public.normalize_place_website(_value) AS value)
  SELECT value IS NOT NULL
    AND length(value) <= 500
    AND public.safe_cross_group_website_v1(value)
    AND value ~* '^https?://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}(/[^?#[:space:]]*)?$'
  FROM normalized;
$function$;
REVOKE ALL ON FUNCTION public.safe_shared_url_v1(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.place_fact_fingerprint_v1(_field text, _website text, _hours jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN _field = 'website' AND _website IS NOT NULL THEN md5('website:' || lower(_website))
    WHEN _field = 'opening_hours' AND _hours IS NOT NULL THEN md5('opening_hours:' || (_hours - 'partiallyParsed')::text)
    ELSE NULL
  END;
$function$;
REVOKE ALL ON FUNCTION public.place_fact_fingerprint_v1(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- Aktiv och giltig delad uppgift (öppettider upphör efter sex månader).
CREATE OR REPLACE FUNCTION public.active_place_shared_fact_v1(_place_id uuid, _field text)
RETURNS public.place_shared_facts
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT f.*
  FROM public.place_shared_facts f
  WHERE f.place_id = _place_id
    AND f.field = _field
    AND f.superseded_at IS NULL
    AND (f.expires_at IS NULL OR f.expires_at > now())
  LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION public.active_place_shared_fact_v1(uuid, text) FROM PUBLIC, anon, authenticated;

-- Öppna eller uppdatera högst ett neutralt ärende per ställe/orsak/fält.
-- Ett avfärdat ärende med exakt samma underlag återskapas inte.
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
  _fingerprint text := md5(COALESCE(_details, '{}'::jsonb)::text);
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

-- Stäng endast de angivna orsakerna för exakt detta ställe och fält.
CREATE OR REPLACE FUNCTION public.auto_resolve_place_quality_candidates_v1(
  _place_id uuid,
  _reasons text[],
  _field text,
  _resolution text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _count integer := 0;
BEGIN
  WITH resolved AS (
    UPDATE public.place_improvement_candidates
    SET status = 'resolved',
        resolved_at = now(),
        dismissal_reason = NULL,
        resolution = left(_resolution, 500),
        updated_at = now()
    WHERE group_id IS NULL
      AND place_id = _place_id
      AND reason = ANY(_reasons)
      AND COALESCE(field, '') = COALESCE(_field, '')
      AND status IN ('open', 'needs_osm')
    RETURNING id
  ), events AS (
    INSERT INTO public.place_improvement_candidate_events(candidate_id, action, metadata)
    SELECT id, 'auto_resolved', jsonb_build_object('resolution', left(_resolution, 500)) FROM resolved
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
REVOKE ALL ON FUNCTION public.auto_resolve_place_quality_candidates_v1(uuid, text[], text, text)
  FROM PUBLIC, anon, authenticated;

-- Extern källa har ett nytt bekräftat värde: stäm av mot delad uppgift.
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

-- ---------------------------------------------------------------------------
-- 3. Extern källsnapshot: sammanslagning fält för fält
-- ---------------------------------------------------------------------------
-- Ett nytt bekräftat källvärde ersätter det tidigare. Ett värde som saknas
-- raderar aldrig ett tidigare värde: det behålls med sitt datum och markeras
-- som borttaget ur källan endast när anroparen bekräftar att svaret var
-- komplett och fältet saknades (inte vid tolkningsfel eller kompatibilitetsväg).
-- Öppettider med ett äldre OSM check_date ersätter inte nyare.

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
  IF _opening_hours IS NOT NULL
     AND NOT (
       _current.opening_hours IS NOT NULL
       AND _current.opening_hours_check_date IS NOT NULL
       AND _opening_hours_check_date IS NOT NULL
       AND _opening_hours_check_date < _current.opening_hours_check_date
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

-- Ordinarie hämtning vid öppning (servern med verifierad gruppkontext).
CREATE OR REPLACE FUNCTION public.save_place_external_info_snapshot_v3(
  _group_id uuid,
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
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.group_places gp
    WHERE gp.group_id = _group_id AND gp.place_id = _place_id
  ) THEN
    RAISE EXCEPTION 'Matställets externa källa kunde inte verifieras';
  END IF;
  RETURN public.merge_place_external_info_snapshot_v1(
    _place_id, _provider_place_id, _website, _website_absent, _opening_hours,
    _opening_hours_absent, _opening_hours_check_date, _timezone, _address, _area, _city,
    _lat, _lng, _osm_type, _osm_id, _cuisines, _fetched_at
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.save_place_external_info_snapshot_v3(
  uuid, uuid, text, text, boolean, jsonb, boolean, date, text, text, text, text,
  double precision, double precision, text, text, text[], timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_place_external_info_snapshot_v3(
  uuid, uuid, text, text, boolean, jsonb, boolean, date, text, text, text, text,
  double precision, double precision, text, text, text[], timestamptz
) TO service_role;

-- Kompatibilitetsvägar för en äldre Worker under utrullning: samma skydd,
-- och ett saknat värde tolkas alltid som okänt (aldrig som bortfall).
CREATE OR REPLACE FUNCTION public.save_place_external_info_snapshot_v2(
  _group_id uuid,
  _place_id uuid,
  _provider_place_id text,
  _website text,
  _opening_hours jsonb,
  _timezone text,
  _address text,
  _area text,
  _city text,
  _lat double precision,
  _lng double precision,
  _osm_type text,
  _osm_id text,
  _fetched_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.save_place_external_info_snapshot_v3(
    _group_id, _place_id, _provider_place_id, _website, false, _opening_hours, false, NULL,
    _timezone, _address, _area, _city, _lat, _lng, _osm_type, _osm_id, NULL, _fetched_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_place_external_info_snapshot_v1(
  _group_id uuid,
  _place_id uuid,
  _provider_place_id text,
  _website text,
  _opening_hours jsonb,
  _timezone text,
  _fetched_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.save_place_external_info_snapshot_v3(
    _group_id, _place_id, _provider_place_id, _website, false, _opening_hours, false, NULL,
    _timezone, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, _fetched_at
  );
END;
$function$;

-- Kontext för platsdetaljens externa uppgifter, med datum per fält.
CREATE OR REPLACE FUNCTION public.get_place_external_info_context_v4(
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
  _snapshot public.place_external_info_snapshots%ROWTYPE;
BEGIN
  _result := public.get_place_external_info_context_v3(_group_id, _place_id);
  SELECT * INTO _snapshot FROM public.place_external_info_snapshots
  WHERE place_id = _place_id
    AND provider = 'geoapify'
    AND provider_place_id = _result->>'providerPlaceId';
  IF _snapshot.place_id IS NULL OR _result->'snapshot' IS NULL
     OR jsonb_typeof(_result->'snapshot') = 'null' THEN
    RETURN _result;
  END IF;
  RETURN jsonb_set(_result, '{snapshot}', (_result->'snapshot') || jsonb_build_object(
    'websiteVerifiedAt', _snapshot.website_verified_at,
    'openingHoursVerifiedAt', _snapshot.opening_hours_verified_at,
    'websiteMissingSince', _snapshot.website_missing_since,
    'openingHoursMissingSince', _snapshot.opening_hours_missing_since,
    'openingHoursCheckDate', _snapshot.opening_hours_check_date
  ));
END;
$function$;
REVOKE ALL ON FUNCTION public.get_place_external_info_context_v4(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_place_external_info_context_v4(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Gruppens läsning och sparande
-- ---------------------------------------------------------------------------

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
BEGIN
  _result := public.get_group_place_practical_info_v1(_group_id, _place_id);
  SELECT * INTO _website FROM public.active_place_shared_fact_v1(_place_id, 'website');
  SELECT * INTO _hours FROM public.active_place_shared_fact_v1(_place_id, 'opening_hours');
  RETURN _result || jsonb_build_object(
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

-- Försök dela ett enskilt, nyss ändrat fält. Körs inuti det låsta sparandet.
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
       AND NOT (_fact.created_by = _actor AND _fact.entered_at > now() - interval '24 hours'
                AND _fact.maintainer_confirmed_at IS NULL) THEN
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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _website text := public.normalize_place_website(_website_override);
  _source_website text := public.normalize_place_website(_source_url);
  _source_note_normalized text := NULLIF(
    regexp_replace(trim(COALESCE(_source_note, '')), '[[:space:]]+', ' ', 'g'), ''
  );
  _share text[] := COALESCE(_share_fields, '{}');
  _current public.group_places%ROWTYPE;
  _website_changed boolean;
  _hours_changed boolean;
  _website_outcome text := 'unchanged';
  _hours_outcome text := 'unchanged';
  _next_website text;
  _next_hours jsonb;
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
  IF NOT _share <@ ARRAY['website', 'opening_hours'] THEN
    RAISE EXCEPTION 'Okänt fält att dela';
  END IF;
  IF _website_override IS NOT NULL AND trim(_website_override) <> '' AND _website IS NULL THEN
    RAISE EXCEPTION 'Ange en giltig webbplats';
  END IF;
  IF _source_url IS NOT NULL AND trim(_source_url) <> '' AND _source_website IS NULL THEN
    RAISE EXCEPTION 'Ange en giltig källänk';
  END IF;
  IF NOT public.valid_opening_hours_schedule_v1(_opening_hours_override) THEN
    RAISE EXCEPTION 'Öppettiderna har ett ogiltigt format';
  END IF;
  IF _source_note_normalized IS NOT NULL AND length(_source_note_normalized) > 1000 THEN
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

  _website_changed := _current.website_override IS DISTINCT FROM _website;
  _hours_changed := _current.opening_hours_override IS DISTINCT FROM _opening_hours_override;
  _next_website := _website;
  _next_hours := _opening_hours_override;

  IF _website_changed THEN
    _website_outcome := CASE WHEN _website IS NULL THEN 'cleared' ELSE 'local' END;
    IF _website IS NOT NULL AND 'website' = ANY(_share) THEN
      _website_outcome := public.share_place_fact_from_group_v1(
        _uid, _place_id, 'website', _website, NULL, NULL
      );
      IF _website_outcome IN ('shared', 'already_known') THEN
        _next_website := NULL;
        _shared := array_append(_shared, 'website'::text);
      END IF;
    END IF;
  END IF;

  IF _hours_changed THEN
    _hours_outcome := CASE WHEN _opening_hours_override IS NULL THEN 'cleared' ELSE 'local' END;
    IF _opening_hours_override IS NOT NULL AND 'opening_hours' = ANY(_share) THEN
      _hours_outcome := public.share_place_fact_from_group_v1(
        _uid, _place_id, 'opening_hours', NULL, _opening_hours_override,
        COALESCE(_source_website, _website, _current.website_override)
      );
      IF _hours_outcome IN ('shared', 'already_known') THEN
        _next_hours := NULL;
        _shared := array_append(_shared, 'opening_hours'::text);
      END IF;
    END IF;
  END IF;

  IF NOT _website_changed AND NOT _hours_changed
     AND _current.practical_info_source_url IS NOT DISTINCT FROM _source_website
     AND _current.practical_info_source_note IS NOT DISTINCT FROM _source_note_normalized THEN
    RETURN jsonb_build_object(
      'website', 'unchanged', 'openingHours', 'unchanged',
      'updatedAt', _current.practical_info_updated_at
    );
  END IF;

  UPDATE public.group_places
  SET website_override = _next_website,
      opening_hours_override = _next_hours,
      practical_info_source_url = CASE
        WHEN _next_website IS NULL AND _next_hours IS NULL THEN NULL ELSE _source_website END,
      practical_info_source_note = CASE
        WHEN _next_website IS NULL AND _next_hours IS NULL THEN NULL ELSE _source_note_normalized END,
      practical_info_updated_by = _uid,
      practical_info_updated_at = _now,
      website_cross_group_proposal_at = NULL,
      opening_hours_cross_group_proposal_at = NULL,
      updated_at = _now
  WHERE group_id = _group_id AND place_id = _place_id;

  INSERT INTO public.group_place_practical_info_history (
    group_id, place_id, website_override, opening_hours_override,
    source_url, source_note, changed_by, changed_at, shared_fields
  ) VALUES (
    _group_id, _place_id, _website, _opening_hours_override,
    _source_website, _source_note_normalized, _uid, _now, _shared
  );

  RETURN jsonb_build_object(
    'website', _website_outcome,
    'openingHours', _hours_outcome,
    'updatedAt', _now
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.update_group_place_practical_info_v2(
  uuid, uuid, text, jsonb, text, text, text[], timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_group_place_practical_info_v2(
  uuid, uuid, text, jsonb, text, text, text[], timestamptz
) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Stäng den implicita delningen i äldre vägar (beslut A)
-- ---------------------------------------------------------------------------
-- En äldre klient kan fortsätta spara lokalt men skapar inga förslag, och
-- befintliga anonyma förslag kan inte längre läsas eller tillämpas.

CREATE OR REPLACE FUNCTION public.update_group_place_practical_info_v1(
  _group_id uuid,
  _place_id uuid,
  _website_override text DEFAULT NULL,
  _opening_hours_override jsonb DEFAULT NULL,
  _source_url text DEFAULT NULL,
  _source_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _expected timestamptz;
BEGIN
  SELECT practical_info_updated_at INTO _expected FROM public.group_places
  WHERE group_id = _group_id AND place_id = _place_id;
  PERFORM public.update_group_place_practical_info_v2(
    _group_id, _place_id, _website_override, _opening_hours_override,
    _source_url, _source_note, '{}'::text[], _expected
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.cross_group_practical_info_candidate_v1(
  _group_id uuid,
  _place_id uuid,
  _field text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF _field NOT IN ('website', 'opening_hours') THEN
    RAISE EXCEPTION 'Okänt förslagsfält';
  END IF;
  RETURN jsonb_build_object('status', 'none');
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_cross_group_practical_info_suggestion_v1(
  _group_id uuid,
  _place_id uuid,
  _field text,
  _fingerprint text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Förslaget är inte längre tillgängligt';
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Smalare automatiska stängningar och sammanföring av dubbletter
-- ---------------------------------------------------------------------------

-- En aktiv extern källkoppling löser endast ärendet "behöver kartkontroll".
CREATE OR REPLACE FUNCTION public.resolve_place_improvement_candidate_for_active_source_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status <> 'active' THEN
    RETURN NEW;
  END IF;

  WITH resolved AS (
    UPDATE public.place_improvement_candidates
    SET status = 'resolved',
        resolved_at = COALESCE(resolved_at, now()),
        dismissal_reason = NULL,
        resolution = COALESCE(resolution, 'Matstället har nu en aktiv extern källkoppling.')
    WHERE place_id = NEW.place_id
      AND reason = 'unmatched_verified_manual'
      AND status IN ('open', 'needs_osm')
    RETURNING id
  )
  INSERT INTO public.place_improvement_candidate_events(candidate_id, action, actor_id, metadata)
  SELECT
    resolved.id,
    'resolved_active_source',
    NULL,
    jsonb_build_object('provider', NEW.provider, 'providerPlaceId', NEW.provider_place_id)
  FROM resolved;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.place_merge_references_v1(_a uuid,_b uuid)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO private.place_merge_visit_pairs(moved,retained,visited_on,meal_type,takeaway)
   SELECT a.id,b.id,a.visited_on,a.meal_type,a.is_takeaway
   FROM public.visits a JOIN public.visits b USING(visited_on,meal_type,is_takeaway)
   WHERE a.place_id=_a AND b.place_id=_b;
 INSERT INTO private.place_merge_writes(rel,before_row,after_row)
   SELECT 'public.visits',to_jsonb(v),to_jsonb(v)||jsonb_build_object('place_id',_b)
   FROM public.visits v WHERE v.place_id=_a;
 UPDATE public.visits SET place_id=_b WHERE place_id=_a;
 UPDATE public.group_place_practical_info_history SET place_id=_b WHERE place_id=_a;
 UPDATE public.place_data_reports SET place_id=_b WHERE place_id=_a;
 UPDATE public.place_data_reports SET status='resolved',reviewed_at=coalesce(reviewed_at,now()),
   resolution_note='OpenStreetMap-källan är nu länkad till matstället.'
 WHERE place_id=_b AND category='missing_in_osm' AND status IN ('open','ready_for_osm')
   AND osm_note_id IS NULL AND osm_submission_state IN ('not_submitted','failed')
   AND EXISTS(SELECT 1 FROM public.place_sources WHERE place_id=_b AND provider='openstreetmap' AND status='active');
 -- Each original observation has already been saved under its own group.
 DELETE FROM public.place_data_signal_confirmations s USING public.place_data_signal_confirmations later
 WHERE s.place_id IN (_a,_b) AND later.place_id IN (_a,_b) AND s.place_id<>later.place_id
   AND s.user_id=later.user_id AND s.signal_kind=later.signal_kind
   AND (s.updated_at,s.created_at,s.id)<(later.updated_at,later.created_at,later.id);
 UPDATE public.place_data_signal_confirmations SET place_id=_b WHERE place_id=_a;
 -- Only the "needs external source" item is resolved by the merge itself.
 WITH resolved AS (
   UPDATE public.place_improvement_candidates SET status='resolved',resolved_at=now(),
    dismissal_reason=NULL,resolution='Matstället har nu en aktiv extern källkoppling.'
   WHERE place_id IN (_a,_b) AND reason='unmatched_verified_manual'
     AND status IN ('open','needs_osm') RETURNING id
 )
 INSERT INTO public.place_improvement_candidate_events(candidate_id,action,metadata)
 SELECT id,'resolved_active_source','{"provider":"geoapify"}'::jsonb FROM resolved;
 -- A neutral field item that already exists on the retained place wins.
 WITH duplicate AS (
   UPDATE public.place_improvement_candidates a SET status='resolved',resolved_at=now(),
     resolution='Sammanfört med ett likadant ärende för samma matställe.',updated_at=now()
   WHERE a.place_id=_a AND a.group_id IS NULL AND a.status IN ('open','needs_osm')
     AND EXISTS(SELECT 1 FROM public.place_improvement_candidates b
       WHERE b.place_id=_b AND b.group_id IS NULL AND b.status IN ('open','needs_osm')
         AND b.reason=a.reason AND coalesce(b.field,'')=coalesce(a.field,''))
   RETURNING a.id
 )
 INSERT INTO public.place_improvement_candidate_events(candidate_id,action,metadata)
 SELECT id,'auto_resolved','{"resolution":"merged"}'::jsonb FROM duplicate;
 UPDATE public.place_improvement_candidates SET place_id=_b WHERE place_id=_a;
 -- Shared facts: the retained place's active fact wins; history is kept.
 UPDATE public.place_shared_facts a SET superseded_at=now(),superseded_reason='merged'
 WHERE a.place_id=_a AND a.superseded_at IS NULL
   AND EXISTS(SELECT 1 FROM public.place_shared_facts b
     WHERE b.place_id=_b AND b.field=a.field AND b.superseded_at IS NULL);
 UPDATE public.place_shared_facts SET place_id=_b WHERE place_id=_a;
 UPDATE public.place_sources SET place_id=_b WHERE place_id=_a AND status<>'active';
 DELETE FROM public.place_external_info_snapshots s WHERE s.place_id=_a OR
   (s.place_id=_b AND NOT EXISTS(SELECT 1 FROM public.place_sources x WHERE x.place_id=_b
     AND x.provider=s.provider AND x.provider_place_id=s.provider_place_id AND x.status='active'));
END $$;
REVOKE ALL ON FUNCTION private.place_merge_references_v1(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- ---------------------------------------------------------------------------
-- 7. Platsunderhåll: Att göra och historik
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.place_current_facts_v1(_place_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _snapshot public.place_external_info_snapshots%ROWTYPE;
  _website public.place_shared_facts;
  _hours public.place_shared_facts;
  _place_website text;
BEGIN
  IF _place_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO _snapshot FROM public.place_external_info_snapshots WHERE place_id = _place_id;
  SELECT * INTO _website FROM public.active_place_shared_fact_v1(_place_id, 'website');
  SELECT * INTO _hours FROM public.active_place_shared_fact_v1(_place_id, 'opening_hours');
  SELECT website INTO _place_website FROM public.places WHERE id = _place_id;
  RETURN jsonb_build_object(
    'website', jsonb_build_object(
      'source', CASE WHEN COALESCE(_snapshot.website, _place_website) IS NULL THEN NULL
        ELSE jsonb_build_object(
          'value', COALESCE(_snapshot.website, _place_website),
          'verifiedAt', _snapshot.website_verified_at,
          'missingSince', _snapshot.website_missing_since) END,
      'shared', CASE WHEN _website.id IS NULL THEN NULL ELSE jsonb_build_object(
        'value', _website.website, 'enteredAt', _website.entered_at,
        'confirmed', _website.maintainer_confirmed_at IS NOT NULL) END
    ),
    'openingHours', jsonb_build_object(
      'source', CASE WHEN _snapshot.opening_hours IS NULL THEN NULL ELSE jsonb_build_object(
        'value', _snapshot.opening_hours,
        'verifiedAt', _snapshot.opening_hours_verified_at,
        'missingSince', _snapshot.opening_hours_missing_since,
        'checkDate', _snapshot.opening_hours_check_date) END,
      'shared', CASE WHEN _hours.id IS NULL THEN NULL ELSE jsonb_build_object(
        'value', _hours.opening_hours, 'enteredAt', _hours.entered_at,
        'expiresAt', _hours.expires_at,
        'confirmed', _hours.maintainer_confirmed_at IS NOT NULL) END
    )
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.place_current_facts_v1(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.list_place_maintenance_work_items_v2(
  _scope text DEFAULT 'todo',
  _limit integer DEFAULT 100,
  _offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _safe_limit integer := LEAST(GREATEST(COALESCE(_limit, 100), 1), 200);
  _safe_offset integer := GREATEST(COALESCE(_offset, 0), 0);
  _result jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.place_maintainers pm WHERE pm.user_id = _uid) THEN
    RAISE EXCEPTION 'Du har inte behörighet till Platsunderhåll';
  END IF;
  IF _scope NOT IN ('todo', 'history') THEN
    RAISE EXCEPTION 'Ogiltigt underhållsfilter';
  END IF;

  WITH candidate_items AS (
    SELECT
      c.id AS work_item_id, 'improvement_candidate'::text AS kind,
      'canonical_place'::text AS target_kind, c.place_id, c.reason AS issue_category,
      c.field, c.details, NULL::text AS report_description,
      c.status, c.created_at, COALESCE(c.updated_at, c.resolved_at, c.created_at) AS updated_at,
      c.resolved_at, c.dismissal_reason, c.resolution,
      p.name, p.category, COALESCE(p.address, '') AS address, p.area,
      COALESCE(p.city, '') AS city, p.lat, p.lng, p.website,
      NULL::text AS external_provider, NULL::text AS external_provider_place_id,
      NULL::text AS osm_submission_state, NULL::text AS osm_note_url, NULL::text AS osm_note_status
    FROM public.place_improvement_candidates c
    JOIN public.places p ON p.id = c.place_id
  ), report_items AS (
    SELECT
      r.id, 'reported_error'::text,
      CASE WHEN r.place_id IS NULL THEN 'provider_suggestion' ELSE 'canonical_place' END,
      r.place_id, r.category,
      CASE r.category WHEN 'wrong_website' THEN 'website'
        WHEN 'wrong_opening_hours' THEN 'opening_hours' ELSE NULL END,
      '{}'::jsonb,
      CASE WHEN r.description_shared_at IS NOT NULL THEN r.description END,
      CASE r.status WHEN 'ready_for_osm' THEN 'needs_osm' ELSE r.status END,
      r.created_at, r.updated_at,
      CASE WHEN r.status IN ('resolved', 'dismissed') THEN COALESCE(r.reviewed_at, r.updated_at) END,
      NULL::text, r.resolution_note,
      CASE WHEN r.place_id IS NULL THEN r.reported_name ELSE p.name END,
      CASE WHEN r.place_id IS NULL THEN NULL ELSE p.category END,
      CASE WHEN r.place_id IS NULL THEN COALESCE(r.reported_address, '') ELSE COALESCE(p.address, '') END,
      CASE WHEN r.place_id IS NULL THEN NULL ELSE p.area END,
      CASE WHEN r.place_id IS NULL THEN COALESCE(r.reported_city, '') ELSE COALESCE(p.city, '') END,
      CASE WHEN r.place_id IS NULL THEN r.reported_lat ELSE p.lat END,
      CASE WHEN r.place_id IS NULL THEN r.reported_lng ELSE p.lng END,
      CASE WHEN r.place_id IS NULL THEN r.reported_website ELSE p.website END,
      CASE WHEN r.place_id IS NULL THEN r.target_provider END,
      CASE WHEN r.place_id IS NULL THEN r.target_provider_place_id END,
      r.osm_submission_state::text, r.osm_note_url, r.osm_note_status::text
    FROM public.place_data_reports r
    LEFT JOIN public.places p ON p.id = r.place_id
  ), unioned AS (
    SELECT * FROM candidate_items
    UNION ALL
    SELECT * FROM report_items
  ), filtered AS (
    SELECT i.*,
      CASE
        WHEN i.status = 'needs_osm' THEN 9
        WHEN i.kind = 'reported_error' THEN 1
        WHEN i.issue_category IN ('source_conflict', 'shared_fact_conflict') THEN 2
        WHEN i.issue_category IN ('source_unavailable', 'source_value_removed') THEN 3
        WHEN i.issue_category = 'unmatched_verified_manual' THEN 4
        ELSE 5
      END AS priority
    FROM unioned i
    WHERE (_scope = 'todo' AND i.status IN ('open', 'needs_osm'))
       OR (_scope = 'history' AND i.status IN ('resolved', 'dismissed'))
  ), page AS (
    SELECT * FROM filtered
    ORDER BY
      CASE WHEN _scope = 'todo' THEN priority ELSE 0 END,
      CASE WHEN _scope = 'todo' THEN created_at END ASC,
      COALESCE(resolved_at, updated_at) DESC,
      work_item_id
    LIMIT _safe_limit OFFSET _safe_offset
  )
  SELECT jsonb_build_object(
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'workItemId', page.work_item_id,
        'kind', page.kind,
        'targetKind', page.target_kind,
        'placeId', page.place_id,
        'issueCategory', page.issue_category,
        'field', page.field,
        'details', page.details,
        'reportDescription', page.report_description,
        'status', page.status,
        'createdAt', page.created_at,
        'updatedAt', page.updated_at,
        'resolvedAt', page.resolved_at,
        'dismissalReason', page.dismissal_reason,
        'resolution', page.resolution,
        'name', page.name,
        'category', page.category,
        'address', page.address,
        'area', page.area,
        'city', page.city,
        'lat', page.lat,
        'lng', page.lng,
        'website', page.website,
        'activeSource', (
          SELECT jsonb_build_object('provider', ps.provider, 'providerPlaceId', ps.provider_place_id)
          FROM public.place_sources ps
          WHERE ps.place_id = page.place_id AND ps.status = 'active'
          ORDER BY CASE ps.provider WHEN 'openstreetmap' THEN 0 ELSE 1 END, ps.valid_from DESC
          LIMIT 1
        ),
        'externalReference', CASE WHEN page.external_provider IS NULL THEN NULL
          ELSE jsonb_build_object('provider', page.external_provider,
            'providerPlaceId', page.external_provider_place_id) END,
        'osmNote', CASE WHEN page.osm_note_url IS NULL AND page.osm_submission_state IS NULL THEN NULL
          ELSE jsonb_build_object('submissionState', page.osm_submission_state,
            'url', page.osm_note_url, 'status', page.osm_note_status) END,
        'currentFacts', CASE WHEN _scope = 'todo' THEN public.place_current_facts_v1(page.place_id) END
      ) ORDER BY
        CASE WHEN _scope = 'todo' THEN page.priority ELSE 0 END,
        CASE WHEN _scope = 'todo' THEN page.created_at END ASC,
        COALESCE(page.resolved_at, page.updated_at) DESC,
        page.work_item_id)
      FROM page
    ), '[]'::jsonb),
    'total', (SELECT count(*) FROM filtered),
    'limit', _safe_limit,
    'offset', _safe_offset
  ) INTO _result;
  RETURN _result;
END;
$function$;
REVOKE ALL ON FUNCTION public.list_place_maintenance_work_items_v2(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_place_maintenance_work_items_v2(text, integer, integer) TO authenticated;

-- Klar: platsunderhållaren har åtgärdat ett fältärende eller en rapport.
CREATE OR REPLACE FUNCTION public.resolve_place_maintenance_work_item_v2(
  _kind text,
  _work_item_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _status text;
  _reason text;
  _place_id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.place_maintainers pm WHERE pm.user_id = _uid) THEN
    RAISE EXCEPTION 'Du har inte behörighet till Platsunderhåll';
  END IF;
  IF _kind = 'reported_error' THEN
    RETURN public.resolve_place_maintenance_work_item_v1(_kind, _work_item_id);
  END IF;
  IF _kind <> 'improvement_candidate' THEN
    RAISE EXCEPTION 'Ogiltig typ av underhållsärende';
  END IF;
  SELECT status, reason, place_id INTO _status, _reason, _place_id
  FROM public.place_improvement_candidates WHERE id = _work_item_id FOR UPDATE;
  IF _status IS NULL THEN RAISE EXCEPTION 'Underhållsärendet finns inte'; END IF;
  IF _reason = 'unmatched_verified_manual' THEN
    RAISE EXCEPTION 'Ärendet löses genom att koppla en extern källa eller avstå';
  END IF;
  IF _status = 'resolved' THEN RETURN 'resolved'; END IF;
  IF _status = 'dismissed' THEN RAISE EXCEPTION 'Underhållsärendet är redan avfärdat'; END IF;
  UPDATE public.place_improvement_candidates
  SET status = 'resolved', resolved_at = now(), dismissal_reason = NULL,
      resolution = 'Markerat som klart i Platsunderhåll.', updated_at = now()
  WHERE id = _work_item_id;
  INSERT INTO public.place_improvement_candidate_events(candidate_id, action, actor_id)
  VALUES (_work_item_id, 'resolved', _uid);
  INSERT INTO public.place_maintenance_events(work_item_kind, work_item_id, place_id, action, actor_id)
  VALUES (_kind, _work_item_id, _place_id, 'resolved', _uid);
  RETURN 'resolved';
END;
$function$;
REVOKE ALL ON FUNCTION public.resolve_place_maintenance_work_item_v2(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_place_maintenance_work_item_v2(text, uuid) TO authenticated;

-- Avgör en konflikt mellan Matrundans och källans uppgift.
--   use_matrundan: Matrundans (frysta) uppgift gäller och visas före källan.
--   use_source:    källans uppgift gäller; en eventuell delad uppgift ersätts.
--   keep_current:  (ny delad uppgift mot befintlig) behåll den befintliga.
CREATE OR REPLACE FUNCTION public.decide_place_fact_conflict_v1(
  _work_item_id uuid,
  _decision text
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
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.place_maintainers pm WHERE pm.user_id = _uid) THEN
    RAISE EXCEPTION 'Du har inte behörighet till Platsunderhåll';
  END IF;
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
REVOKE ALL ON FUNCTION public.decide_place_fact_conflict_v1(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_place_fact_conflict_v1(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Uttryckliga behörigheter för ersatta funktioner (oförändrade i sak)
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.save_place_external_info_snapshot_v2(
  uuid, uuid, text, text, jsonb, text, text, text, text,
  double precision, double precision, text, text, timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_place_external_info_snapshot_v2(
  uuid, uuid, text, text, jsonb, text, text, text, text,
  double precision, double precision, text, text, timestamptz
) TO service_role;

REVOKE ALL ON FUNCTION public.save_place_external_info_snapshot_v1(
  uuid, uuid, text, text, jsonb, text, timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_place_external_info_snapshot_v1(
  uuid, uuid, text, text, jsonb, text, timestamptz
) TO service_role;

REVOKE ALL ON FUNCTION public.update_group_place_practical_info_v1(
  uuid, uuid, text, jsonb, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_group_place_practical_info_v1(
  uuid, uuid, text, jsonb, text, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.cross_group_practical_info_candidate_v1(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.apply_cross_group_practical_info_suggestion_v1(
  uuid, uuid, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_cross_group_practical_info_suggestion_v1(
  uuid, uuid, text, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.resolve_place_improvement_candidate_for_active_source_v1()
  FROM PUBLIC, anon, authenticated;

COMMIT;
