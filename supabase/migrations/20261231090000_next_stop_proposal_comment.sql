BEGIN;

-- #631. En kommentar per köplats. Både borttaget konto och avslutat förslag
-- rensar texten. Den hör varken till platsen eller till besökshistoriken.
CREATE TABLE private.next_stop_proposal_comments (
  proposal_id uuid PRIMARY KEY REFERENCES public.next_stop_place_proposals(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 280)
);
CREATE INDEX next_stop_proposal_comments_author_idx
  ON private.next_stop_proposal_comments(author_id);
ALTER TABLE private.next_stop_proposal_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.next_stop_proposal_comments FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.set_next_stop_proposal_comment_v1(
  _group_id uuid, _proposal_id uuid, _comment text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _body text := nullif(regexp_replace(_comment, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  PERFORM public.next_stop_v2_lock(_group_id);
  IF NOT public.has_membership(_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte aktiv medlem i gruppen';
  END IF;
  IF NOT public.group_is_active(_group_id) THEN
    RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas';
  END IF;

  PERFORM 1 FROM public.next_stop_place_proposals p
    JOIN public.group_places gp ON gp.group_id = p.group_id AND gp.place_id = p.place_id
    WHERE p.id = _proposal_id AND p.group_id = _group_id AND p.proposed_by = _uid
      AND gp.collection_status = 'active'
    FOR UPDATE OF p;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Du kan bara ändra kommentaren på ditt eget aktiva förslag';
  END IF;
  IF char_length(_body) > 280 THEN
    RAISE EXCEPTION 'Kommentaren får ha högst 280 tecken';
  END IF;

  IF _body IS NULL THEN
    DELETE FROM private.next_stop_proposal_comments WHERE proposal_id = _proposal_id;
  ELSE
    INSERT INTO private.next_stop_proposal_comments (proposal_id, author_id, body)
      VALUES (_proposal_id, _uid, _body)
      ON CONFLICT (proposal_id) DO UPDATE SET body = excluded.body;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_next_stop_proposal_comment_v1(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_next_stop_proposal_comment_v1(uuid, uuid, text) TO authenticated;

-- Lässteget från 20260817132000 döptes om i 20260908190000. Behåll
-- behörigheterna och samtliga efterföljande steg i gruppens läsmodell.
CREATE OR REPLACE FUNCTION public.get_group_app_state_v5k_guest_identity_base(_group_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _result jsonb;
  _next_stop jsonb;
  _plan public.next_stop_plans%ROWTYPE;
  _selected_place_id uuid;
  _proposals jsonb;
BEGIN
  _result := public.get_group_app_state_v5j(_group_id);

  SELECT * INTO _plan
  FROM public.next_stop_plans
  WHERE group_id = _group_id;

  SELECT place_id INTO _selected_place_id
  FROM public.group_next_place
  WHERE group_id = _group_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'placeId', p.place_id,
      'proposedBy', p.proposed_by,
      'comment', c.body,
      'createdAt', p.created_at,
      'supports', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'memberId', s.member_id,
            'updatedAt', s.updated_at
          )
          ORDER BY s.updated_at, s.member_id
        )
        FROM public.next_stop_place_supports s
        JOIN public.memberships m
          ON m.group_id = p.group_id
         AND m.user_id = s.member_id
         AND m.status = 'active'
        WHERE s.proposal_id = p.id
      ), '[]'::jsonb)
    )
    ORDER BY p.created_at, p.id
  ), '[]'::jsonb)
  INTO _proposals
  FROM public.next_stop_place_proposals p
  LEFT JOIN private.next_stop_proposal_comments c ON c.proposal_id = p.id AND c.author_id = p.proposed_by
  JOIN public.group_places gp
    ON gp.group_id = p.group_id
   AND gp.place_id = p.place_id
   AND gp.collection_status = 'active'
  WHERE p.group_id = _group_id;

  IF _plan.group_id IS NULL
     AND _selected_place_id IS NULL
     AND jsonb_array_length(_proposals) = 0 THEN
    _next_stop := NULL;
  ELSE
    _next_stop := jsonb_build_object(
      'revision', COALESCE(_plan.revision, 0),
      'plannedDate', CASE
        WHEN _plan.planned_date IS NULL THEN NULL
        ELSE to_char(_plan.planned_date, 'YYYY-MM-DD')
      END,
      'plannedTime', NULL,
      'selectedPlaceId', _selected_place_id,
      'proposals', _proposals
    );
  END IF;

  RETURN jsonb_set(
    _result,
    '{nextStop}',
    COALESCE(_next_stop, 'null'::jsonb),
    true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_group_app_state_v5k_guest_identity_base(uuid)
  FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
