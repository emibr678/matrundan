BEGIN;

-- Issue #133/#558: en uttrycklig felrapport hanteras centralt i Platsunderhåll.
-- Nya rapporter från en klient som tydligt säger att beskrivningen går dit får
-- dela sin text med platsunderhållet. Äldre rapporters text skrevs med andra
-- förväntningar och förblir dold. Grupp och rapportör lämnar aldrig servern.

ALTER TABLE public.place_data_reports
  ADD COLUMN IF NOT EXISTS description_shared_at timestamptz;

CREATE OR REPLACE FUNCTION public.create_place_data_report_v2(
  _group_id uuid,
  _place_id uuid,
  _category text,
  _description text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _result jsonb;
BEGIN
  _result := public.create_place_data_report_v1(_group_id, _place_id, _category, _description);
  IF COALESCE((_result->>'created')::boolean, false) THEN
    UPDATE public.place_data_reports
    SET description_shared_at = now()
    WHERE id = (_result->>'id')::uuid
      AND created_by = auth.uid();
  END IF;
  RETURN _result;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_place_data_report_v2(uuid, uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_place_data_report_v2(uuid, uuid, text, text)
  TO authenticated;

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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _result jsonb;
BEGIN
  _result := public.create_place_data_report_from_suggestion_v1(
    _group_id, _provider, _provider_place_id, _name, _address, _city, _website,
    _lat, _lng, _category, _description
  );
  IF COALESCE((_result->>'created')::boolean, false) THEN
    UPDATE public.place_data_reports
    SET description_shared_at = now()
    WHERE id = (_result->>'id')::uuid
      AND created_by = auth.uid();
  END IF;
  RETURN _result;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_place_data_report_from_suggestion_v2(
  uuid, text, text, text, text, text, text, double precision, double precision, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_place_data_report_from_suggestion_v2(
  uuid, text, text, text, text, text, text, double precision, double precision, text, text
) TO authenticated;

-- Avsluta endast de rapporter som det äldre sparflödet skapade automatiskt
-- (exakt genererad inledning, öppen status, webbplats/öppettider). Manuella
-- rapporter, OSM-kopplade rapporter och historik lämnas orörda. Raden raderas
-- inte; status och händelse visar vad som skett. Idempotent.
WITH closed AS (
  UPDATE public.place_data_reports r
  SET status = 'dismissed',
      reviewed_at = now(),
      updated_at = now(),
      resolution_note = 'Avslutad: uppgiften sparades redan för gruppen.'
  WHERE r.status = 'open'
    AND r.category IN ('wrong_website', 'wrong_opening_hours')
    AND r.osm_note_id IS NULL
    AND r.created_at < '2026-12-20T12:00:00Z'::timestamptz
    AND (
      r.description LIKE 'Webbplatsen har lagts till i gruppen och bör kontrolleras mot kartdatan.%'
      OR r.description LIKE 'Webbplatsen har uppdaterats i gruppen och bör kontrolleras mot kartdatan.%'
      OR r.description LIKE 'Öppettiderna har uppdaterats i gruppen och bör kontrolleras mot kartdatan.%'
    )
  RETURNING r.id, r.place_id
)
INSERT INTO public.place_maintenance_events(
  work_item_kind, work_item_id, place_id, action, actor_id, metadata
)
SELECT
  'reported_error', closed.id, closed.place_id, 'dismissed', NULL,
  jsonb_build_object('reason', 'legacy_automatic_report', 'source', '20261220120000')
FROM closed;

NOTIFY pgrst, 'reload schema';

COMMIT;
