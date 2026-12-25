BEGIN;

-- Issue #590, leverans 2: uppgifter om ett ställe hålls rätt med ja- och
-- nej-frågor i stället för med delningsval.
--
-- * En rättning blir en gemensam uppgift. Saknas en medlemsuppgift gäller den
--   direkt för alla grupper med stället, annars får gruppen en fråga.
-- * Ett ja från någon annan än den som lade in uppgiften räcker. Svarar ingen
--   nej inom en månad gäller den ändå. Ett nej behåller det gruppen hade.
-- * "Stängt för gott" och "Öppet igen" gäller direkt i den egna gruppen och
--   kräver alltid ett ja från någon annan i övriga grupper.
-- * Uppgifter som före den här migrationen sparats bara för en grupp delas inte.
--
-- Läget räknas ut vid läsning. Inget schemalagt jobb behövs, och gruppens egen
-- uppgift skrivs aldrig över av någon annan. Äldre RPC-versioner ligger kvar
-- för den redan publicerade klienten.

-- ---------------------------------------------------------------------------
-- 1. Tabeller och kolumner
-- ---------------------------------------------------------------------------

ALTER TABLE public.place_shared_facts
  ADD COLUMN status text,
  ADD COLUMN origin text NOT NULL DEFAULT 'member',
  -- Ordningen mellan uppgifter. entered_at är datumet som visas och kan vara äldre.
  ADD COLUMN recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN checked_at timestamptz,
  ADD COLUMN disputed_at timestamptz,
  ADD COLUMN revalidated_at timestamptz,
  ADD COLUMN settles_at timestamptz NOT NULL DEFAULT (now() + interval '1 month');

ALTER TABLE public.place_shared_facts
  DROP CONSTRAINT place_shared_facts_field_check,
  DROP CONSTRAINT place_shared_facts_value_check,
  DROP CONSTRAINT place_shared_facts_superseded_check;

UPDATE public.place_shared_facts SET recorded_at = entered_at, expires_at = NULL;

ALTER TABLE public.place_shared_facts
  ADD CONSTRAINT place_shared_facts_field_check CHECK (field IN ('website', 'opening_hours', 'status')),
  ADD CONSTRAINT place_shared_facts_origin_check CHECK (origin IN ('member', 'source')),
  ADD CONSTRAINT place_shared_facts_value_check CHECK (
    (field = 'website' AND website IS NOT NULL AND opening_hours IS NULL AND status IS NULL)
    OR (field = 'opening_hours' AND opening_hours IS NOT NULL AND website IS NULL AND status IS NULL)
    OR (field = 'status' AND status IS NOT NULL AND status IN ('closed', 'open')
        AND website IS NULL AND opening_hours IS NULL AND origin = 'member')
  ),
  ADD CONSTRAINT place_shared_facts_superseded_check CHECK (
    (superseded_at IS NULL AND superseded_reason IS NULL)
    OR (superseded_at IS NOT NULL AND superseded_reason IN (
      'replaced', 'corrected', 'provider_confirmed', 'maintainer_rejected', 'merged'
    ))
  );

CREATE INDEX place_shared_facts_place_recorded_idx
  ON public.place_shared_facts(place_id, field, recorded_at DESC);

-- Källans värde när uppgiften lades in. Bara en senare ändring ger en fråga.
UPDATE public.place_shared_facts f
SET confirmed_source_fingerprint = public.place_fact_fingerprint_v1(
  f.field,
  CASE WHEN f.field = 'website' THEN COALESCE(
    (SELECT s.website FROM public.place_external_info_snapshots s WHERE s.place_id = f.place_id),
    (SELECT public.normalize_place_website(p.website) FROM public.places p WHERE p.id = f.place_id)
  ) END,
  CASE WHEN f.field = 'opening_hours' THEN
    (SELECT s.opening_hours FROM public.place_external_info_snapshots s WHERE s.place_id = f.place_id) END
)
WHERE f.superseded_at IS NULL AND f.confirmed_source_fingerprint IS NULL;

ALTER TABLE public.group_places
  ADD COLUMN closed_override boolean,
  ADD COLUMN closed_override_updated_at timestamptz,
  ADD COLUMN opening_hours_asked_at timestamptz,
  ADD COLUMN opening_hours_confirmed_at timestamptz,
  ADD COLUMN declined_location_key text,
  ADD CONSTRAINT group_places_declined_location_key_check
    CHECK (declined_location_key IS NULL OR length(declined_location_key) <= 200);

-- Svaren används bara för att inte fråga igen. Vem, vilken grupp och hur många
-- som svarat lämnas aldrig ut.
CREATE TABLE public.place_fact_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fact_id uuid NOT NULL REFERENCES public.place_shared_facts(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  answer boolean NOT NULL,
  -- Gruppen har tömt fältet med pennan och vill inte se uppgiften alls.
  cleared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fact_id, group_id, user_id)
);
CREATE INDEX place_fact_answers_group_idx ON public.place_fact_answers(group_id, fact_id);
ALTER TABLE public.place_fact_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.place_fact_answers FROM PUBLIC, anon, authenticated;

-- Kontoradering i Matrundan anonymiserar profilen. Då försvinner också
-- kopplingen mellan personen och platsuppgifterna.
CREATE FUNCTION private.scrub_place_fact_actor_v1() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  UPDATE public.place_shared_facts SET created_by = NULL WHERE created_by = OLD.id;
  UPDATE public.place_fact_answers SET user_id = NULL WHERE user_id = OLD.id;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.scrub_place_fact_actor_v1() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER scrub_place_fact_actor AFTER UPDATE OF deleted_at ON public.profiles
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION private.scrub_place_fact_actor_v1();

-- ---------------------------------------------------------------------------
-- 2. Interna hjälpfunktioner
-- ---------------------------------------------------------------------------

-- Gemensamma öppettider går inte längre ut; gamla tider får en fråga i stället.
CREATE OR REPLACE FUNCTION public.active_place_shared_fact_v1(_place_id uuid, _field text)
RETURNS public.place_shared_facts
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT f.*
  FROM public.place_shared_facts f
  WHERE f.place_id = _place_id AND f.field = _field AND f.superseded_at IS NULL
  LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION public.active_place_shared_fact_v1(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.place_fact_value_key_v1(_field text, _website text, _hours jsonb, _status text)
RETURNS text LANGUAGE sql STABLE SET search_path = '' AS $function$
  SELECT CASE WHEN _field = 'status' THEN _status
    ELSE public.place_fact_fingerprint_v1(_field, _website, _hours) END;
$function$;

-- En uppgift gäller alla när någon annan sagt ja, eller när en månad gått utan
-- att någon sagt nej. Stängt och öppet igen kräver alltid ett ja.
CREATE FUNCTION private.place_fact_settled_v1(_fact public.place_shared_facts)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $function$
  SELECT (_fact).checked_at IS NOT NULL
    OR ((_fact).field <> 'status' AND (_fact).disputed_at IS NULL
        AND (_fact).settles_at <= COALESCE((_fact).superseded_at, now()));
$function$;

CREATE FUNCTION private.lock_place_fact_v1(_place_id uuid, _field text)
RETURNS void LANGUAGE sql SET search_path = '' AS $function$
  SELECT pg_advisory_xact_lock(
    hashtextextended('matrundan.place_fact:' || _place_id::text || ':' || _field, 0));
$function$;

CREATE FUNCTION private.place_source_value_key_v1(_place_id uuid, _field text)
RETURNS text LANGUAGE sql STABLE SET search_path = '' AS $function$
  SELECT CASE _field
    WHEN 'website' THEN public.place_fact_fingerprint_v1('website', COALESCE(
      (SELECT s.website FROM public.place_external_info_snapshots s WHERE s.place_id = _place_id),
      (SELECT public.normalize_place_website(p.website) FROM public.places p WHERE p.id = _place_id)), NULL)
    WHEN 'opening_hours' THEN public.place_fact_fingerprint_v1('opening_hours', NULL,
      (SELECT s.opening_hours FROM public.place_external_info_snapshots s WHERE s.place_id = _place_id))
  END;
$function$;

-- Vad en grupp ser för ett fält, och om användaren ska få en fråga.
CREATE FUNCTION private.group_place_field_state_v1(
  _group_id uuid, _place_id uuid, _field text, _user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = '' AS $function$
DECLARE
  _row public.group_places%ROWTYPE;
  _fact public.place_shared_facts;
  _shown public.place_shared_facts;
  _oldest public.place_shared_facts;
  _active public.place_shared_facts;
  _own_key text;
  _own_at timestamptz;
  _own boolean;
  _shown_key text;
  _active_key text;
  _shown_at timestamptz;
  _question jsonb;
BEGIN
  SELECT * INTO _row FROM public.group_places WHERE group_id = _group_id AND place_id = _place_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  _own_key := private.place_fact_value_key_v1(_field, _row.website_override, _row.opening_hours_override,
    CASE _row.closed_override WHEN true THEN 'closed' WHEN false THEN 'open' END);
  _own_at := COALESCE(CASE _field
    WHEN 'website' THEN _row.website_override_updated_at
    WHEN 'opening_hours' THEN _row.opening_hours_override_updated_at
    ELSE _row.closed_override_updated_at END, '-infinity');

  FOR _fact IN
    SELECT f.* FROM public.place_shared_facts f
    WHERE f.place_id = _place_id AND f.field = _field
      AND (f.superseded_at IS NULL OR f.superseded_reason = 'replaced')
      AND NOT EXISTS (
        SELECT 1 FROM public.place_fact_answers a
        WHERE a.fact_id = f.id AND a.group_id = _group_id AND NOT a.answer
      )
    ORDER BY f.recorded_at DESC, f.id
  LOOP
    EXIT WHEN _own_key IS NOT NULL AND _own_at >= _fact.recorded_at;
    IF private.place_fact_settled_v1(_fact) THEN _shown := _fact; EXIT; END IF;
    _oldest := _fact;
  END LOOP;

  _own := _shown.id IS NULL AND _own_key IS NOT NULL;
  -- Utan någon tidigare medlemsuppgift gäller en ny uppgift direkt, utom för
  -- stängt och öppet igen.
  IF _shown.id IS NULL AND NOT _own AND _field <> 'status' THEN _shown := _oldest; END IF;
  -- Ett nej utan rättning tar inte bort det enda som finns. Uppgiften ligger kvar
  -- tills någon rättar den, eller tills gruppen själv tömmer fältet.
  IF _shown.id IS NULL AND NOT _own AND _field <> 'status'
     AND private.place_source_value_key_v1(_place_id, _field) IS NULL THEN
    SELECT f.* INTO _shown FROM public.place_shared_facts f
    WHERE f.place_id = _place_id AND f.field = _field
      AND (f.superseded_at IS NULL OR f.superseded_reason = 'replaced')
      AND NOT EXISTS (
        SELECT 1 FROM public.place_fact_answers a
        WHERE a.fact_id = f.id AND a.group_id = _group_id AND a.cleared
      )
    ORDER BY f.recorded_at DESC, f.id LIMIT 1;
  END IF;

  _shown_key := CASE WHEN _own THEN _own_key
    WHEN _shown.id IS NOT NULL THEN
      private.place_fact_value_key_v1(_field, _shown.website, _shown.opening_hours, _shown.status)
    WHEN _field = 'status' THEN 'open' END;

  SELECT * INTO _active FROM public.active_place_shared_fact_v1(_place_id, _field);
  _active_key := private.place_fact_value_key_v1(_field, _active.website, _active.opening_hours, _active.status);
  _shown_at := CASE
    WHEN _own THEN GREATEST(_own_at, _row.opening_hours_confirmed_at,
      CASE WHEN _active_key = _own_key THEN GREATEST(_active.checked_at, _active.revalidated_at) END)
    WHEN _shown.id IS NOT NULL THEN GREATEST(_shown.entered_at, _shown.checked_at, _shown.revalidated_at)
  END;
  IF _shown_at = '-infinity' THEN _shown_at := NULL; END IF;

  IF _active.id IS NOT NULL
     AND NOT private.place_fact_settled_v1(_active)
     AND _active.created_by IS DISTINCT FROM _user_id
     AND NOT EXISTS (
       SELECT 1 FROM public.place_fact_answers a
       WHERE a.fact_id = _active.id AND (a.user_id = _user_id OR (a.group_id = _group_id AND NOT a.answer))
     )
     AND (_own_key IS NULL OR _own_at < _active.recorded_at OR _own_key = _active_key)
     AND NOT (_field = 'status' AND _active_key = _shown_key)
  THEN
    _question := jsonb_build_object(
      'id', _active.id,
      'kind', CASE WHEN _active_key = _shown_key THEN 'check' ELSE 'changed' END,
      'value', CASE _field WHEN 'website' THEN to_jsonb(_active.website)
        WHEN 'opening_hours' THEN _active.opening_hours ELSE to_jsonb(_active.status) END
    );
  ELSIF _field = 'opening_hours' AND _shown_key IS NOT NULL
     AND _shown_at < now() - interval '6 months'
     AND COALESCE(_row.opening_hours_asked_at, '-infinity') < now() - interval '6 months'
  THEN
    _question := jsonb_build_object('id', NULL, 'kind', 'stillValid', 'value', NULL);
  END IF;

  RETURN jsonb_build_object(
    'kind', CASE WHEN _own THEN 'group' WHEN _shown.id IS NOT NULL THEN 'shared' END,
    'factId', _shown.id,
    'value', CASE _field
      WHEN 'website' THEN to_jsonb(CASE WHEN _own THEN _row.website_override ELSE _shown.website END)
      WHEN 'opening_hours' THEN CASE WHEN _own THEN _row.opening_hours_override ELSE _shown.opening_hours END
      ELSE to_jsonb(_shown_key) END,
    'date', date_trunc('day', _shown_at),
    'question', _question
  );
END;
$function$;

-- Tar bort en ännu inte godtagen uppgift och låter den föregående gälla igen.
CREATE FUNCTION private.withdraw_place_fact_v1(_fact public.place_shared_facts)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $function$
BEGIN
  UPDATE public.place_shared_facts SET superseded_at = now(), superseded_reason = 'corrected'
  WHERE id = (_fact).id;
  UPDATE public.place_shared_facts SET superseded_at = NULL, superseded_reason = NULL
  WHERE id = (
    SELECT f.id FROM public.place_shared_facts f
    WHERE f.place_id = (_fact).place_id AND f.field = (_fact).field AND f.superseded_reason = 'replaced'
    ORDER BY f.recorded_at DESC, f.id LIMIT 1
  );
END;
$function$;

-- Lägger fram ett värde för alla med stället. Anroparen håller fältlåset och
-- har redan kontrollerat medlemskap, grupp och ställe.
CREATE FUNCTION private.offer_place_fact_v1(
  _user_id uuid, _place_id uuid, _field text, _website text, _hours jsonb, _status text
)
RETURNS text LANGUAGE plpgsql SET search_path = '' AS $function$
DECLARE
  _key text := private.place_fact_value_key_v1(_field, _website, _hours, _status);
  _source_key text := private.place_source_value_key_v1(_place_id, _field);
  _active public.place_shared_facts;
  _latest_settled public.place_shared_facts;
BEGIN
  SELECT * INTO _active FROM public.active_place_shared_fact_v1(_place_id, _field);

  -- Den som rättar sin egen, ännu inte godtagna uppgift lämnar inget fel värde
  -- kvar hos andra.
  IF _active.id IS NOT NULL AND _active.created_by = _user_id
     AND NOT private.place_fact_settled_v1(_active)
     AND private.place_fact_value_key_v1(_field, _active.website, _active.opening_hours, _active.status) <> _key
  THEN
    PERFORM private.withdraw_place_fact_v1(_active);
    SELECT * INTO _active FROM public.active_place_shared_fact_v1(_place_id, _field);
  END IF;

  IF _active.id IS NOT NULL
     AND private.place_fact_value_key_v1(_field, _active.website, _active.opening_hours, _active.status) = _key
  THEN
    -- Samma uppgift från en annan person är ett ja.
    IF _active.created_by IS DISTINCT FROM _user_id AND _active.checked_at IS NULL THEN
      UPDATE public.place_shared_facts SET checked_at = now() WHERE id = _active.id;
    END IF;
    RETURN 'already_known';
  END IF;
  IF _active.id IS NULL AND _key = COALESCE(_source_key, CASE WHEN _field = 'status' THEN 'open' END) THEN
    RETURN 'already_known';
  END IF;

  IF _field = 'status' THEN
    SELECT f.* INTO _latest_settled FROM public.place_shared_facts f
    WHERE f.place_id = _place_id AND f.field = 'status' AND f.checked_at IS NOT NULL
      AND (f.superseded_at IS NULL OR f.superseded_reason = 'replaced')
    ORDER BY f.recorded_at DESC, f.id LIMIT 1;
    -- Säger någon emot en obesvarad uppgift gäller det gamla redan. Då behövs
    -- ingen ny fråga, bara ett nej på den som finns.
    IF COALESCE(_latest_settled.status, 'open') = _key THEN
      UPDATE public.place_shared_facts SET disputed_at = COALESCE(disputed_at, now()) WHERE id = _active.id;
      RETURN 'already_known';
    END IF;
  END IF;

  IF (SELECT count(*) FROM public.place_shared_facts f
      WHERE f.created_by = _user_id AND f.recorded_at > now() - interval '24 hours') >= 100 THEN
    RAISE EXCEPTION 'Du har gjort många ändringar i dag. Försök igen i morgon.';
  END IF;

  IF _active.id IS NOT NULL THEN
    UPDATE public.place_shared_facts SET superseded_at = now(), superseded_reason = 'replaced'
    WHERE id = _active.id;
  END IF;
  INSERT INTO public.place_shared_facts(
    place_id, field, website, opening_hours, status, public_source_url, entered_at,
    confirmed_source_fingerprint, created_by
  ) VALUES (
    _place_id, _field, _website, _hours, _status, _website, now(), _source_key, _user_id
  );

  IF _field <> 'status' THEN
    PERFORM public.auto_resolve_place_quality_candidates_v1(
      _place_id, ARRAY['shared_fact_conflict'], _field, 'En ny gemensam uppgift har ersatt den tidigare.');
    -- Reserven i Platsunderhåll: bara när uppgiften bytts fram och tillbaka.
    IF _active.id IS NOT NULL AND (
      SELECT count(*) FROM public.place_shared_facts f
      WHERE f.place_id = _place_id AND f.field = _field AND f.superseded_reason = 'replaced'
        AND f.superseded_at > now() - interval '90 days'
    ) >= 3 THEN
      PERFORM public.upsert_place_quality_candidate_v1(_place_id, 'shared_fact_conflict', _field,
        jsonb_build_object(
          'current', jsonb_build_object('website', _website, 'openingHours', _hours,
            'enteredAt', now(), 'publicSourceUrl', _website),
          'proposed', jsonb_build_object('website', _active.website, 'openingHours', _active.opening_hours,
            'enteredAt', _active.entered_at, 'publicSourceUrl', _active.public_source_url)));
    END IF;
    -- Kartdatan kan rättas i OpenStreetMap, men inget väntar på det.
    IF _source_key IS NULL AND EXISTS (
      SELECT 1 FROM public.place_sources s
      WHERE s.place_id = _place_id AND s.status = 'active' AND s.provider IN ('geoapify', 'openstreetmap')
    ) THEN
      PERFORM public.upsert_place_quality_candidate_v1(_place_id, 'missing_in_source', _field,
        jsonb_build_object('matrundan', jsonb_build_object('website', _website, 'openingHours', _hours,
          'enteredAt', now(), 'publicSourceUrl', _website)));
    END IF;
  END IF;
  RETURN 'shared';
END;
$function$;

-- Gemensam behörighetskontroll för skrivningar och svar.
CREATE FUNCTION private.require_writable_group_place_v1(_group_id uuid, _place_id uuid)
RETURNS public.group_places LANGUAGE plpgsql SET search_path = '' AS $function$
DECLARE
  _uid uuid := auth.uid();
  _row public.group_places%ROWTYPE;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.group_is_active(_group_id) THEN
    RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas';
  END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte aktiv medlem i gruppen';
  END IF;
  SELECT * INTO _row FROM public.group_places
  WHERE group_id = _group_id AND place_id = _place_id AND collection_status = 'active'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Matstället finns inte i gruppen'; END IF;
  RETURN _row;
END;
$function$;

REVOKE ALL ON FUNCTION private.place_fact_value_key_v1(text, text, jsonb, text),
  private.place_fact_settled_v1(public.place_shared_facts),
  private.lock_place_fact_v1(uuid, text),
  private.place_source_value_key_v1(uuid, text),
  private.group_place_field_state_v1(uuid, uuid, text, uuid),
  private.withdraw_place_fact_v1(public.place_shared_facts),
  private.offer_place_fact_v1(uuid, uuid, text, text, jsonb, text),
  private.require_writable_group_place_v1(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Läsning
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.get_group_place_practical_info_v3(_group_id uuid, _place_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _result jsonb;
  _row public.group_places%ROWTYPE;
  _website jsonb;
  _hours jsonb;
  _status jsonb;
  _ask boolean;
BEGIN
  -- v1 kontrollerar medlemskap och kastar annars; raden läses först därefter.
  _result := public.get_group_place_practical_info_v1(_group_id, _place_id);
  SELECT * INTO _row FROM public.group_places WHERE group_id = _group_id AND place_id = _place_id;
  _ask := public.group_is_active(_group_id) AND _row.collection_status = 'active';
  _website := private.group_place_field_state_v1(_group_id, _place_id, 'website', _uid);
  _hours := private.group_place_field_state_v1(_group_id, _place_id, 'opening_hours', _uid);
  _status := private.group_place_field_state_v1(_group_id, _place_id, 'status', _uid);
  RETURN _result || jsonb_build_object(
    'websiteOverride', CASE WHEN _website->>'kind' = 'group' THEN _website->'value' END,
    'openingHoursOverride', CASE WHEN _hours->>'kind' = 'group' THEN _hours->'value' END,
    'websiteUpdatedAt', CASE WHEN _website->>'kind' = 'group' THEN _website->'date' END,
    'openingHoursUpdatedAt', CASE WHEN _hours->>'kind' = 'group' THEN _hours->'date' END,
    'sharedFacts', jsonb_build_object(
      'website', CASE WHEN _website->>'kind' = 'shared' THEN jsonb_build_object(
        'value', _website->'value', 'enteredAt', _website->'date') END,
      'openingHours', CASE WHEN _hours->>'kind' = 'shared' THEN jsonb_build_object(
        'value', _hours->'value', 'enteredAt', _hours->'date') END
    ),
    'closed', COALESCE(_status->>'value' = 'closed', false),
    'declinedLocationKey', _row.declined_location_key,
    'questions', CASE WHEN _ask THEN jsonb_build_object(
      'status', NULLIF(_status->'question', 'null'::jsonb),
      'website', NULLIF(_website->'question', 'null'::jsonb),
      'openingHours', NULLIF(_hours->'question', 'null'::jsonb)
    ) ELSE '{}'::jsonb END
  );
END;
$function$;

-- Vilka av gruppens ställen som visas som stängda, för listor och karta.
CREATE FUNCTION public.list_group_closed_places_v1(_group_id uuid)
RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du saknar åtkomst till gruppen';
  END IF;
  RETURN COALESCE((
    SELECT array_agg(gp.place_id ORDER BY gp.place_id)
    FROM public.group_places gp
    WHERE gp.group_id = _group_id
      AND (gp.closed_override IS NOT NULL OR EXISTS (
        SELECT 1 FROM public.place_shared_facts f WHERE f.place_id = gp.place_id AND f.field = 'status'))
      AND private.group_place_field_state_v1(_group_id, gp.place_id, 'status', _uid)->>'value' = 'closed'
  ), '{}');
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Pennan: spara webbplats och öppettider
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.update_group_place_practical_info_v4(
  _group_id uuid,
  _place_id uuid,
  _fields text[],
  _website text,
  _opening_hours jsonb,
  _expected_updated_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _current public.group_places%ROWTYPE;
  _fields_n text[] := COALESCE(_fields, '{}');
  _website_n text := public.normalize_place_website(_website);
  _field text;
  _state jsonb;
  _active public.place_shared_facts;
  _empty boolean;
  _outcome text;
  _outcomes jsonb := jsonb_build_object('website', 'unchanged', 'opening_hours', 'unchanged');
  _shared text[] := '{}';
  _changed boolean := false;
  _at timestamptz;
  _now timestamptz := now();
BEGIN
  _current := private.require_writable_group_place_v1(_group_id, _place_id);
  IF NOT _fields_n <@ ARRAY['website', 'opening_hours'] THEN RAISE EXCEPTION 'Okänt fält att spara'; END IF;
  IF 'website' = ANY(_fields_n) AND trim(COALESCE(_website, '')) <> '' AND _website_n IS NULL THEN
    RAISE EXCEPTION 'Ange en giltig webbplats';
  END IF;
  IF 'opening_hours' = ANY(_fields_n) AND NOT public.valid_opening_hours_schedule_v1(_opening_hours) THEN
    RAISE EXCEPTION 'Öppettiderna har ett ogiltigt format';
  END IF;
  IF _current.practical_info_updated_at IS DISTINCT FROM _expected_updated_at THEN
    RAISE EXCEPTION 'Uppgifterna har just ändrats av någon annan i gruppen. Öppna dem igen och försök på nytt.';
  END IF;

  -- Fast ordning på fältlåsen, så att två sparningar aldrig väntar på varandra.
  FOREACH _field IN ARRAY ARRAY['opening_hours', 'website'] LOOP
    CONTINUE WHEN NOT _field = ANY(_fields_n);
    PERFORM private.lock_place_fact_v1(_place_id, _field);
    _state := private.group_place_field_state_v1(_group_id, _place_id, _field, _uid);
    _empty := CASE _field WHEN 'website' THEN _website_n IS NULL ELSE _opening_hours IS NULL END;

    IF _empty THEN
      IF _state->>'kind' IS NULL THEN CONTINUE; END IF;
      _outcome := 'cleared';
      SELECT * INTO _active FROM public.active_place_shared_fact_v1(_place_id, _field);
      IF _active.created_by = _uid AND NOT private.place_fact_settled_v1(_active) THEN
        PERFORM private.withdraw_place_fact_v1(_active);
      END IF;
      -- Gruppen vill inte ha uppgiften. Den försvinner här men inte hos andra.
      INSERT INTO public.place_fact_answers(fact_id, group_id, user_id, answer, cleared)
      SELECT f.id, _group_id, _uid, false, true FROM public.place_shared_facts f
      WHERE f.place_id = _place_id AND f.field = _field
        AND (f.superseded_at IS NULL OR f.superseded_reason = 'replaced')
      ON CONFLICT (fact_id, group_id, user_id) DO UPDATE SET answer = false, cleared = true;
      UPDATE public.place_shared_facts SET disputed_at = COALESCE(disputed_at, now())
      WHERE place_id = _place_id AND field = _field AND superseded_at IS NULL AND checked_at IS NULL;
    ELSIF private.place_fact_value_key_v1(_field, _website_n, _opening_hours, NULL)
          = private.place_fact_value_key_v1(_field, _state->>'value',
              CASE WHEN _field = 'opening_hours' THEN NULLIF(_state->'value', 'null'::jsonb) END, NULL) THEN
      CONTINUE;
    ELSIF _field = 'website' AND NOT public.safe_shared_url_v1(_website_n) THEN
      _outcome := 'local';
    ELSE
      _outcome := private.offer_place_fact_v1(_uid, _place_id, _field,
        CASE WHEN _field = 'website' THEN _website_n END,
        CASE WHEN _field = 'opening_hours' THEN _opening_hours END, NULL);
      _shared := array_append(_shared, _field);
    END IF;

    _changed := true;
    _outcomes := _outcomes || jsonb_build_object(_field, _outcome);
    _at := CASE WHEN NOT _empty THEN clock_timestamp() END;
    IF _field = 'website' THEN
      UPDATE public.group_places SET website_override = _website_n, website_override_updated_at = _at,
        website_cross_group_proposal_at = NULL
      WHERE group_id = _group_id AND place_id = _place_id;
    ELSE
      UPDATE public.group_places SET opening_hours_override = _opening_hours,
        opening_hours_override_updated_at = _at, opening_hours_cross_group_proposal_at = NULL,
        opening_hours_asked_at = NULL, opening_hours_confirmed_at = NULL
      WHERE group_id = _group_id AND place_id = _place_id;
    END IF;
  END LOOP;

  IF _changed THEN
    UPDATE public.group_places
    SET practical_info_updated_by = _uid, practical_info_updated_at = _now, updated_at = _now
    WHERE group_id = _group_id AND place_id = _place_id
    RETURNING * INTO _current;
    INSERT INTO public.group_place_practical_info_history(
      group_id, place_id, website_override, opening_hours_override, changed_by, changed_at, shared_fields
    ) VALUES (
      _group_id, _place_id, _current.website_override, _current.opening_hours_override, _uid, _now, _shared
    );
  END IF;
  RETURN jsonb_build_object(
    'website', _outcomes->'website',
    'openingHours', _outcomes->'opening_hours',
    'updatedAt', _current.practical_info_updated_at
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Frågorna
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.answer_place_fact_question_v1(
  _group_id uuid, _place_id uuid, _question_id uuid, _answer boolean
)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _field text;
  _fact public.place_shared_facts;
BEGIN
  PERFORM private.require_writable_group_place_v1(_group_id, _place_id);
  IF _answer IS NULL THEN RAISE EXCEPTION 'Svara ja eller nej'; END IF;
  SELECT field INTO _field FROM public.place_shared_facts WHERE id = _question_id AND place_id = _place_id;
  IF _field IS NULL THEN RETURN 'outdated'; END IF;
  PERFORM private.lock_place_fact_v1(_place_id, _field);
  -- Frågan prövas på nytt under låset: den kan ha besvarats eller ersatts, och
  -- den som lade in uppgiften får aldrig svara på den i en annan grupp.
  IF private.group_place_field_state_v1(_group_id, _place_id, _field, _uid)->'question'->>'id'
     IS DISTINCT FROM _question_id::text THEN
    RETURN 'outdated';
  END IF;
  SELECT * INTO _fact FROM public.place_shared_facts WHERE id = _question_id;
  INSERT INTO public.place_fact_answers(fact_id, group_id, user_id, answer)
  VALUES (_fact.id, _group_id, _uid, _answer);
  IF _answer THEN
    UPDATE public.place_shared_facts SET checked_at = now() WHERE id = _fact.id;
  ELSE
    UPDATE public.place_shared_facts SET disputed_at = COALESCE(disputed_at, now()) WHERE id = _fact.id;
  END IF;
  IF _field = 'status' THEN
    PERFORM public.confirm_place_data_signal_v1(_group_id, _place_id, NULL, NULL,
      CASE WHEN (_fact.status = 'closed') = _answer THEN 'closed_permanently' ELSE 'appears_open' END);
  END IF;
  RETURN 'saved';
END;
$function$;

-- "Stämmer tiderna fortfarande?" Ett nej ändrar inget; då öppnas pennan.
CREATE FUNCTION public.answer_place_hours_still_valid_v1(
  _group_id uuid, _place_id uuid, _answer boolean
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _state jsonb;
BEGIN
  PERFORM private.require_writable_group_place_v1(_group_id, _place_id);
  PERFORM private.lock_place_fact_v1(_place_id, 'opening_hours');
  _state := private.group_place_field_state_v1(_group_id, _place_id, 'opening_hours', auth.uid());
  IF _state->'question'->>'kind' IS DISTINCT FROM 'stillValid' THEN RETURN; END IF;
  UPDATE public.group_places
  SET opening_hours_asked_at = now(),
      opening_hours_confirmed_at = CASE WHEN _answer THEN now() ELSE opening_hours_confirmed_at END
  WHERE group_id = _group_id AND place_id = _place_id;
  IF _answer THEN
    -- Gruppens privata tider delas inte. Är det samma tider som de gemensamma
    -- har de blivit kollade för alla.
    UPDATE public.place_shared_facts f SET revalidated_at = now()
    WHERE f.place_id = _place_id AND f.field = 'opening_hours' AND f.superseded_at IS NULL
      AND public.place_fact_fingerprint_v1('opening_hours', NULL, f.opening_hours)
        = public.place_fact_fingerprint_v1('opening_hours', NULL, _state->'value');
  END IF;
END;
$function$;

CREATE FUNCTION public.decline_place_location_v1(_group_id uuid, _place_id uuid, _location_key text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM private.require_writable_group_place_v1(_group_id, _place_id);
  IF NOT COALESCE(public.has_group_role(_group_id, auth.uid(), ARRAY['owner', 'admin']), false) THEN
    RAISE EXCEPTION 'Bara ägare och admin kan svara om adressen';
  END IF;
  IF length(trim(COALESCE(_location_key, ''))) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Adressen är ogiltig';
  END IF;
  UPDATE public.group_places SET declined_location_key = trim(_location_key)
  WHERE group_id = _group_id AND place_id = _place_id;
END;
$function$;

-- Stängt för gott och Öppet igen. Bygger vidare på den anonyma bekräftelse som
-- sökningen redan använder.
CREATE FUNCTION public.set_group_place_closed_v1(_group_id uuid, _place_id uuid, _closed boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _status text := CASE WHEN _closed THEN 'closed' ELSE 'open' END;
BEGIN
  PERFORM private.require_writable_group_place_v1(_group_id, _place_id);
  IF _closed IS NULL THEN RAISE EXCEPTION 'Ange om stället är stängt eller öppet'; END IF;
  PERFORM private.lock_place_fact_v1(_place_id, 'status');
  IF private.group_place_field_state_v1(_group_id, _place_id, 'status', _uid)->>'value' = _status THEN
    RETURN false;
  END IF;
  PERFORM private.offer_place_fact_v1(_uid, _place_id, 'status', NULL, NULL, _status);
  UPDATE public.group_places
  SET closed_override = _closed, closed_override_updated_at = clock_timestamp(), updated_at = now()
  WHERE group_id = _group_id AND place_id = _place_id;
  PERFORM public.confirm_place_data_signal_v1(_group_id, _place_id, NULL, NULL,
    CASE WHEN _closed THEN 'closed_permanently' ELSE 'appears_open' END);
  RETURN true;
END;
$function$;

DO $do$
DECLARE _name text;
BEGIN
  FOREACH _name IN ARRAY ARRAY[
    'public.get_group_place_practical_info_v3(uuid, uuid)',
    'public.list_group_closed_places_v1(uuid)',
    'public.update_group_place_practical_info_v4(uuid, uuid, text[], text, jsonb, timestamptz)',
    'public.answer_place_fact_question_v1(uuid, uuid, uuid, boolean)',
    'public.answer_place_hours_still_valid_v1(uuid, uuid, boolean)',
    'public.decline_place_location_v1(uuid, uuid, text)',
    'public.set_group_place_closed_v1(uuid, uuid, boolean)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', _name);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', _name);
  END LOOP;
END
$do$;

-- ---------------------------------------------------------------------------
-- 6. Kartkällan ändras: fråga i stället för att skriva över
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.reconcile_place_shared_fact_v1(
  _place_id uuid,
  _field text,
  _source_website text,
  _source_hours jsonb,
  _source_verified_at timestamptz
)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _fact public.place_shared_facts;
  _source_fp text := public.place_fact_fingerprint_v1(_field, _source_website, _source_hours);
  _open_details jsonb;
BEGIN
  IF _source_fp IS NULL THEN RETURN 'no_source_value'; END IF;
  PERFORM private.lock_place_fact_v1(_place_id, _field);
  -- Ett ärende vars förslag nu syns i källan är löst, även om ingen giltig
  -- delad uppgift finns.
  PERFORM public.auto_resolve_matching_source_conflicts_v1(_place_id, _field, _source_fp);
  SELECT * INTO _fact FROM public.active_place_shared_fact_v1(_place_id, _field);

  IF _fact.id IS NULL THEN
    -- Ett öppet källkonfliktärende utan aktiv gemensam uppgift jämförs med
    -- källans nuvarande värde. Annars ligger en gammal jämförelse kvar som
    -- ingen förvaltare kan avgöra.
    SELECT c.details INTO _open_details
    FROM public.place_improvement_candidates c
    WHERE c.group_id IS NULL AND c.place_id = _place_id AND c.reason = 'source_conflict'
      AND c.field = _field AND c.status IN ('open', 'needs_osm');
    IF FOUND AND jsonb_typeof(_open_details->'matrundan') = 'object' THEN
      PERFORM public.upsert_place_quality_candidate_v1(
        _place_id, 'source_conflict', _field,
        jsonb_build_object(
          'matrundan', _open_details->'matrundan',
          'source', jsonb_build_object('website', _source_website, 'openingHours', _source_hours,
            'verifiedAt', _source_verified_at)));
    END IF;
    PERFORM public.auto_resolve_place_quality_candidates_v1(
      _place_id, ARRAY['missing_in_source', 'source_value_removed'], _field,
      'Den externa källan har nu uppgiften.');
    RETURN 'no_shared_fact';
  END IF;

  PERFORM public.auto_resolve_place_quality_candidates_v1(
    _place_id, ARRAY['missing_in_source', 'source_value_removed'], _field,
    'Den externa källan har nu en uppgift.');
  -- Bara en ändring i källan säger något nytt. Samma värde som när uppgiften
  -- lades in är varken ett ja eller en ny fråga.
  IF _fact.confirmed_source_fingerprint IS NOT DISTINCT FROM _source_fp THEN RETURN 'decided'; END IF;

  -- En obesvarad fråga från källan ersätts av källans nyare värde.
  IF _fact.origin = 'source' AND NOT private.place_fact_settled_v1(_fact) THEN
    PERFORM private.withdraw_place_fact_v1(_fact);
    SELECT * INTO _fact FROM public.active_place_shared_fact_v1(_place_id, _field);
  END IF;

  -- Källan har ändrats till det medlemmen redan lagt in. Det är ett ja.
  IF _fact.id IS NOT NULL
     AND public.place_fact_fingerprint_v1(_field, _fact.website, _fact.opening_hours) = _source_fp THEN
    UPDATE public.place_shared_facts
    SET confirmed_source_fingerprint = _source_fp, checked_at = COALESCE(checked_at, now()),
        revalidated_at = now()
    WHERE id = _fact.id;
    RETURN 'confirmed';
  END IF;

  UPDATE public.place_shared_facts SET superseded_at = now(), superseded_reason = 'replaced'
  WHERE id = _fact.id;
  INSERT INTO public.place_shared_facts(
    place_id, field, website, opening_hours, origin, entered_at, confirmed_source_fingerprint
  ) VALUES (
    _place_id, _field, _source_website, _source_hours, 'source', now(), _source_fp
  );
  RETURN 'asked';
END;
$function$;
REVOKE ALL ON FUNCTION public.reconcile_place_shared_fact_v1(uuid, text, text, jsonb, timestamptz)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Platsunderhållets beslut räknas som ett ja
-- ---------------------------------------------------------------------------

DO $do$
DECLARE
  _source text := pg_get_functiondef('public.decide_place_fact_conflict_v2(uuid,text,timestamptz)'::regprocedure);
  _patched text;
BEGIN
  _patched := replace(_source,
    'maintainer_confirmed_at, confirmed_source_fingerprint' || E'\n' || '    ) VALUES (',
    'checked_at, maintainer_confirmed_at, confirmed_source_fingerprint' || E'\n' || '    ) VALUES (');
  _patched := replace(_patched,
    'CASE WHEN _candidate.field = ''opening_hours''' || E'\n' ||
    '        THEN COALESCE((_value->>''enteredAt'')::timestamptz, now()) + interval ''6 months'' END,',
    'NULL, now(),');
  _patched := replace(_patched,
    'superseded_reason = ''maintainer_rejected''' || E'\n' ||
    '    WHERE place_id = _candidate.place_id AND field = _candidate.field AND superseded_at IS NULL;',
    'superseded_reason = ''maintainer_rejected''' || E'\n' ||
    '    WHERE place_id = _candidate.place_id AND field = _candidate.field' || E'\n' ||
    '      AND (superseded_at IS NULL OR superseded_reason = ''replaced'');');
  IF position('checked_at, maintainer_confirmed_at' IN _patched) = 0
     OR position('NULL, now(),' IN _patched) = 0
     OR position('OR superseded_reason = ''replaced''' IN _patched) = 0 THEN
    RAISE EXCEPTION 'Platsunderhållets beslut kunde inte uppdateras';
  END IF;
  EXECUTE _patched;
END
$do$;

NOTIFY pgrst, 'reload schema';

COMMIT;
