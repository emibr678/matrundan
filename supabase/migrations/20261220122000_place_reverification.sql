BEGIN;

-- Issue #557: begränsad, återupptagbar återverifiering av redan tillagda
-- matställen. OSM-indexet används endast som en hashad ändringssignal per
-- exakt OSM-typ/id; inga indexvärden skrivs till kanoniska fakta. Faktiska
-- värden hämtas av servern från Geoapify Place Details och slås ihop fält för
-- fält via merge_place_external_info_snapshot_v1.

CREATE TABLE IF NOT EXISTS public.place_reverification_state (
  place_id uuid PRIMARY KEY REFERENCES public.places(id) ON DELETE CASCADE,
  next_check_at timestamptz,
  claimed_until timestamptz,
  claim_run_id uuid,
  last_reason text,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0,
  not_found_count integer NOT NULL DEFAULT 0,
  osm_tag_fingerprint text,
  osm_index_generation bigint,
  pending_osm_tag_fingerprint text,
  pending_osm_index_generation bigint,
  osm_index_missing_since timestamptz,
  CONSTRAINT place_reverification_state_reason_check CHECK (
    last_reason IS NULL OR last_reason IN ('open_item', 'index_changed', 'due')
  )
);
ALTER TABLE public.place_reverification_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.place_reverification_state FROM PUBLIC, anon, authenticated;
CREATE TRIGGER z_place_merge_fence BEFORE INSERT OR UPDATE OR DELETE ON public.place_reverification_state
  FOR EACH STATEMENT EXECUTE FUNCTION private.place_merge_fence_v1();
CREATE TRIGGER place_merge_current BEFORE INSERT OR UPDATE OF place_id ON public.place_reverification_state
  FOR EACH ROW EXECUTE FUNCTION private.reject_retired_place_v1();

CREATE TABLE IF NOT EXISTS public.place_reverification_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  budget integer NOT NULL,
  claimed integer NOT NULL DEFAULT 0,
  checked integer NOT NULL DEFAULT 0,
  improved integer NOT NULL DEFAULT 0,
  removed integer NOT NULL DEFAULT 0,
  cuisines_filled integer NOT NULL DEFAULT 0,
  not_found integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT place_reverification_runs_trigger_check CHECK (trigger IN ('schedule', 'manual', 'test')),
  CONSTRAINT place_reverification_runs_status_check CHECK (status IN ('running', 'finished', 'abandoned')),
  CONSTRAINT place_reverification_runs_budget_check CHECK (budget BETWEEN 1 AND 200)
);
CREATE INDEX IF NOT EXISTS place_reverification_runs_started_idx
  ON public.place_reverification_runs(started_at DESC);
ALTER TABLE public.place_reverification_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.place_reverification_runs FROM PUBLIC, anon, authenticated;

-- Gemensamt tak för Place Details-anrop från återverifieringen under ett
-- rullande dygn, oavsett antal eller parallella körningar.
CREATE OR REPLACE FUNCTION public.place_reverification_daily_cap_v1()
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$ SELECT 120 $function$;
REVOKE ALL ON FUNCTION public.place_reverification_daily_cap_v1() FROM PUBLIC, anon, authenticated;

-- Vilka använda ställen behöver kontrolleras nu, och varför. Läser bara.
CREATE OR REPLACE FUNCTION public.place_reverification_due_v1(_limit integer)
RETURNS TABLE (
  place_id uuid,
  provider_place_id text,
  reason text,
  osm_generation bigint,
  osm_fingerprint text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH generation AS (
    SELECT cg.generation_id FROM osm_staging.current_generation cg WHERE cg.singleton
  ), used AS (
    SELECT DISTINCT gp.place_id
    FROM public.group_places gp
    JOIN public.groups g ON g.id = gp.group_id
    WHERE gp.collection_status = 'active' AND g.lifecycle_status = 'active'
  ), sourced AS (
    SELECT u.place_id, src.provider_place_id
    FROM used u
    JOIN LATERAL (
      SELECT ps.provider_place_id FROM public.place_sources ps
      WHERE ps.place_id = u.place_id AND ps.provider = 'geoapify' AND ps.status = 'active'
      ORDER BY ps.last_seen_at DESC, ps.valid_from DESC LIMIT 1
    ) src ON true
  ), signals AS (
    SELECT s.place_id, s.provider_place_id,
      st.next_check_at, st.claimed_until, st.last_attempt_at, st.consecutive_failures,
      st.osm_tag_fingerprint, st.osm_index_generation,
      gen.generation_id AS generation,
      osm.osm_ref,
      CASE WHEN osm.osm_ref IS NOT NULL AND gen.generation_id IS NOT NULL THEN (
        SELECT md5(concat_ws('|',
          ip.source_tags->>'website', ip.source_tags->>'contact:website',
          ip.source_tags->>'opening_hours', ip.source_tags->>'check_date:opening_hours',
          ip.source_tags->>'cuisine', ip.name, ip.amenity))
        FROM osm_staging.places ip
        WHERE ip.generation_id = gen.generation_id
          AND ip.osm_type = split_part(osm.osm_ref, ':', 1)
          AND ip.osm_id = split_part(osm.osm_ref, ':', 2)::bigint
      ) END AS fingerprint,
      EXISTS (
        SELECT 1 FROM public.place_improvement_candidates c
        WHERE c.place_id = s.place_id AND c.group_id IS NULL AND c.status IN ('open', 'needs_osm')
      ) AS has_open_item
    FROM sourced s
    LEFT JOIN public.place_reverification_state st ON st.place_id = s.place_id
    LEFT JOIN generation gen ON true
    LEFT JOIN LATERAL (
      SELECT ps.provider_place_id AS osm_ref FROM public.place_sources ps
      WHERE ps.place_id = s.place_id AND ps.provider = 'openstreetmap' AND ps.status = 'active'
        AND ps.provider_place_id ~ '^(node|way|relation):[0-9]+$'
      LIMIT 1
    ) osm ON true
  ), eligible AS (
    SELECT sg.*,
      CASE
        WHEN sg.has_open_item
          AND (sg.last_attempt_at IS NULL OR sg.last_attempt_at < now() - interval '7 days')
          THEN 'open_item'
        WHEN sg.osm_ref IS NOT NULL AND sg.generation IS NOT NULL
          AND sg.osm_tag_fingerprint IS DISTINCT FROM sg.fingerprint
          AND (sg.last_attempt_at IS NULL OR sg.last_attempt_at < now() - interval '1 day')
          THEN 'index_changed'
        WHEN COALESCE(sg.next_check_at, '-infinity'::timestamptz) <= now() THEN 'due'
      END AS due_reason
    FROM signals sg
    WHERE (sg.claimed_until IS NULL OR sg.claimed_until < now())
      AND (COALESCE(sg.consecutive_failures, 0) = 0 OR sg.last_attempt_at IS NULL
           OR sg.last_attempt_at < now() - LEAST(power(2, sg.consecutive_failures), 14) * interval '1 day')
  )
  SELECT e.place_id, e.provider_place_id, e.due_reason, e.generation, e.fingerprint
  FROM eligible e
  WHERE e.due_reason IS NOT NULL
  ORDER BY CASE e.due_reason WHEN 'open_item' THEN 0 WHEN 'index_changed' THEN 1 ELSE 2 END,
    e.last_attempt_at NULLS FIRST, e.place_id
  LIMIT LEAST(GREATEST(COALESCE(_limit, 10), 1), 200);
$function$;
REVOKE ALL ON FUNCTION public.place_reverification_due_v1(integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.place_reverification_remaining_today_v1()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT GREATEST(public.place_reverification_daily_cap_v1() - COALESCE((
    SELECT sum(claimed)::integer FROM public.place_reverification_runs
    WHERE started_at > now() - interval '24 hours'
  ), 0), 0);
$function$;
REVOKE ALL ON FUNCTION public.place_reverification_remaining_today_v1() FROM PUBLIC, anon, authenticated;

-- Torrkörning: visar vad som skulle kontrolleras, utan att ändra något.
CREATE OR REPLACE FUNCTION public.plan_place_reverification_v1(_limit integer DEFAULT 60)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'remainingToday', public.place_reverification_remaining_today_v1(),
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('placeId', d.place_id, 'reason', d.reason))
      FROM public.place_reverification_due_v1(_limit) d
    ), '[]'::jsonb)
  );
$function$;
REVOKE ALL ON FUNCTION public.plan_place_reverification_v1(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_place_reverification_v1(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.start_place_reverification_run_v1(_trigger text, _budget integer)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _id uuid;
BEGIN
  IF _trigger NOT IN ('schedule', 'manual', 'test') THEN RAISE EXCEPTION 'Ogiltig utlösare'; END IF;
  UPDATE public.place_reverification_runs
  SET status = 'abandoned', finished_at = now()
  WHERE status = 'running' AND started_at < now() - interval '2 hours';
  INSERT INTO public.place_reverification_runs(trigger, budget)
  VALUES (_trigger, LEAST(GREATEST(COALESCE(_budget, 60), 1), 200))
  RETURNING id INTO _id;
  RETURN _id;
END;
$function$;
REVOKE ALL ON FUNCTION public.start_place_reverification_run_v1(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_place_reverification_run_v1(text, integer) TO service_role;

-- Reservera högst _limit ställen under en tidsbegränsad lease. Serialiserat,
-- så att parallella körningar varken dubbelreserverar eller spräcker taket.
CREATE OR REPLACE FUNCTION public.claim_place_reverification_batch_v1(_run_id uuid, _limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _run public.place_reverification_runs%ROWTYPE;
  _take integer;
  _items jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('place_reverification_claim'));
  SELECT * INTO _run FROM public.place_reverification_runs WHERE id = _run_id FOR UPDATE;
  IF _run.id IS NULL OR _run.status <> 'running' THEN RAISE EXCEPTION 'Körningen är inte aktiv'; END IF;
  _take := LEAST(
    GREATEST(COALESCE(_limit, 10), 1), 10,
    _run.budget - _run.claimed,
    public.place_reverification_remaining_today_v1()
  );
  IF _take <= 0 THEN RETURN '[]'::jsonb; END IF;

  WITH due AS (
    SELECT * FROM public.place_reverification_due_v1(_take)
  ), upserted AS (
    INSERT INTO public.place_reverification_state AS st (
      place_id, claimed_until, claim_run_id, last_reason, last_attempt_at,
      pending_osm_tag_fingerprint, pending_osm_index_generation
    )
    SELECT due.place_id, now() + interval '10 minutes', _run_id, due.reason, now(),
      due.osm_fingerprint, due.osm_generation
    FROM due
    ON CONFLICT (place_id) DO UPDATE
    SET claimed_until = EXCLUDED.claimed_until,
        claim_run_id = EXCLUDED.claim_run_id,
        last_reason = EXCLUDED.last_reason,
        last_attempt_at = EXCLUDED.last_attempt_at,
        pending_osm_tag_fingerprint = EXCLUDED.pending_osm_tag_fingerprint,
        pending_osm_index_generation = EXCLUDED.pending_osm_index_generation
    RETURNING st.place_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'placeId', due.place_id, 'providerPlaceId', due.provider_place_id, 'reason', due.reason
  )), '[]'::jsonb)
  INTO _items
  FROM due JOIN upserted USING (place_id);

  UPDATE public.place_reverification_runs
  SET claimed = claimed + jsonb_array_length(_items)
  WHERE id = _run_id;
  RETURN _items;
END;
$function$;
REVOKE ALL ON FUNCTION public.claim_place_reverification_batch_v1(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_place_reverification_batch_v1(uuid, integer) TO service_role;

-- Slutför ett reserverat ställe. Endast den körning som håller leasen får
-- slutföra; ett fel ändrar inga fält och behåller indexsignalen till nästa försök.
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
    _improved := jsonb_array_length(COALESCE(_merge->'improved', '[]'::jsonb));
    _removed := jsonb_array_length(COALESCE(_merge->'removed', '[]'::jsonb));
    _cuisines_filled := CASE WHEN COALESCE((_merge->>'cuisinesFilled')::boolean, false) THEN 1 ELSE 0 END;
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

CREATE OR REPLACE FUNCTION public.finish_place_reverification_run_v1(_run_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _run public.place_reverification_runs%ROWTYPE;
BEGIN
  UPDATE public.place_reverification_runs
  SET status = 'finished', finished_at = COALESCE(finished_at, now())
  WHERE id = _run_id AND status = 'running';
  -- Släpp leaser som körningen inte hann slutföra.
  UPDATE public.place_reverification_state
  SET claimed_until = NULL, claim_run_id = NULL
  WHERE claim_run_id = _run_id;
  SELECT * INTO _run FROM public.place_reverification_runs WHERE id = _run_id;
  IF _run.id IS NULL THEN RAISE EXCEPTION 'Körningen finns inte'; END IF;
  RETURN jsonb_build_object(
    'status', _run.status, 'claimed', _run.claimed, 'checked', _run.checked,
    'improved', _run.improved, 'removed', _run.removed,
    'cuisinesFilled', _run.cuisines_filled, 'notFound', _run.not_found, 'failed', _run.failed
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.finish_place_reverification_run_v1(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_place_reverification_run_v1(uuid) TO service_role;

-- Diskret sammanfattning för platsunderhållare.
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
    'improved', _run.improved + _run.cuisines_filled, 'failed', _run.failed
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.get_place_reverification_summary_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_place_reverification_summary_v1() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
