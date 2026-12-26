-- Länkkontrollen (Issue #590, leverans 3).
--
-- Servern provar en webbplats som en medlem sparar. Fungerar den inte får
-- medlemmen spara ändå, men då stannar länken i gruppen. Det klienten säger om
-- länken kan därför bara minska spridningen, aldrig öka den.

-- Hur ofta en medlem får låta servern prova länkar. Varken adressen, gruppen
-- eller stället sparas, och rader äldre än en timme rensas vid nästa kontroll.
CREATE TABLE private.website_check_attempts (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX website_check_attempts_user_idx ON private.website_check_attempts(user_id, attempted_at);
ALTER TABLE private.website_check_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.website_check_attempts FROM PUBLIC, anon, authenticated, service_role;

-- Släpper fram en kontroll för den som får ändra stället. False betyder att
-- gränsen är nådd; då sparas webbplatsen utan kontroll.
CREATE FUNCTION public.begin_place_website_check_v1(_group_id uuid, _place_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  PERFORM private.require_writable_group_place_v1(_group_id, _place_id);
  -- Samtidiga försök räknas ett i taget, annars går gränsen att springa förbi.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('website_check:' || _uid::text, 0));
  DELETE FROM private.website_check_attempts
  WHERE attempted_at < pg_catalog.now() - interval '1 hour';
  IF (SELECT count(*) FROM private.website_check_attempts WHERE user_id = _uid) >= 20 THEN
    RETURN false;
  END IF;
  INSERT INTO private.website_check_attempts(user_id) VALUES (_uid);
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.begin_place_website_check_v1(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.begin_place_website_check_v1(uuid, uuid) TO authenticated;

-- Samma sparning som v4, med uppgiften om att länken inte fungerade.
CREATE FUNCTION public.update_group_place_practical_info_v5(
  _group_id uuid,
  _place_id uuid,
  _fields text[],
  _website text,
  _opening_hours jsonb,
  _expected_updated_at timestamptz,
  _website_unreachable boolean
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
    ELSIF _field = 'website'
          AND (COALESCE(_website_unreachable, false) OR NOT public.safe_shared_url_v1(_website_n)) THEN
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
REVOKE ALL ON FUNCTION public.update_group_place_practical_info_v5(
  uuid, uuid, text[], text, jsonb, timestamptz, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_group_place_practical_info_v5(
  uuid, uuid, text[], text, jsonb, timestamptz, boolean) TO authenticated;

-- v4 finns kvar för klienter som redan är ute, med en enda gemensam regel.
CREATE OR REPLACE FUNCTION public.update_group_place_practical_info_v4(
  _group_id uuid,
  _place_id uuid,
  _fields text[],
  _website text,
  _opening_hours jsonb,
  _expected_updated_at timestamptz
)
RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT public.update_group_place_practical_info_v5(
    _group_id, _place_id, _fields, _website, _opening_hours, _expected_updated_at, false);
$function$;
REVOKE ALL ON FUNCTION public.update_group_place_practical_info_v4(
  uuid, uuid, text[], text, jsonb, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_group_place_practical_info_v4(
  uuid, uuid, text[], text, jsonb, timestamptz) TO authenticated;
