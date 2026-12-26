BEGIN;

-- Issue #577: save Typ av upplevelse on its own when the group has none yet.
-- Additive only. Unlike update_group_place_metadata_v2 it touches no other
-- metadata, so it cannot overwrite another member's concurrent change. The
-- first explicit choice wins and the caller gets back the value that applies.
CREATE OR REPLACE FUNCTION public.set_group_place_occasions_if_missing_v1(
  _group_id uuid,
  _place_id uuid,
  _occasions text[]
)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _normalized text[];
  _effective text[];
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.group_is_active(_group_id) THEN
    RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas';
  END IF;
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte aktiv medlem i gruppen';
  END IF;

  IF _occasions IS NULL
     OR cardinality(_occasions) NOT BETWEEN 1 AND 2
     OR EXISTS (
       SELECT 1 FROM unnest(_occasions) value
       WHERE value IS NULL OR value NOT IN ('snabbt', 'avslappnat', 'middag')
     )
     OR (SELECT count(DISTINCT value) FROM unnest(_occasions) value)
       <> cardinality(_occasions)
  THEN
    RAISE EXCEPTION 'Välj en eller två olika typer av upplevelse';
  END IF;

  -- Same canonical order as resolve_new_review_model_v1.
  SELECT ARRAY(
    SELECT value
    FROM unnest(ARRAY['snabbt', 'avslappnat', 'middag']::text[]) WITH ORDINALITY allowed(value, ord)
    WHERE value = ANY(_occasions)
    ORDER BY ord
  ) INTO _normalized;

  -- UPDATE rechecks the empty predicate after waiting for a concurrent writer,
  -- so a choice made meanwhile is kept and returned below.
  UPDATE public.group_places
  SET occasions = _normalized,
      updated_at = now()
  WHERE group_id = _group_id
    AND place_id = _place_id
    AND collection_status = 'active'
    AND cardinality(COALESCE(occasions, '{}'::text[])) = 0;

  SELECT COALESCE(occasions, '{}'::text[])
  INTO _effective
  FROM public.group_places
  WHERE group_id = _group_id
    AND place_id = _place_id
    AND collection_status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Matstället finns inte i gruppens aktiva lista';
  END IF;

  RETURN _effective;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_group_place_occasions_if_missing_v1(uuid, uuid, text[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_group_place_occasions_if_missing_v1(uuid, uuid, text[])
  TO authenticated, service_role;

COMMIT;
