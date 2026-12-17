-- Existing rows keep their id, object and visibility tokens. A revision names
-- the exact bytes selected by the user. Replacing them invalidates stale drafts.
ALTER TABLE public.visit_media
  ADD COLUMN slot smallint NOT NULL DEFAULT 1 CONSTRAINT visit_media_slot_range CHECK (slot BETWEEN 1 AND 3),
  ADD COLUMN revision uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD CONSTRAINT visit_media_slot_unique UNIQUE (visit_id, group_id, uploaded_by, slot),
  DROP CONSTRAINT visit_media_visit_group_uploader_unique;

DO $$
BEGIN
  IF EXISTS (SELECT FROM public.visit_media m WHERE NOT EXISTS (
    SELECT FROM public.visit_group_links l WHERE l.visit_id=m.visit_id
      AND l.group_id=m.group_id AND l.link_type='original'
  )) THEN RAISE EXCEPTION 'Besöksbild utan ursprungsgrupp'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.save_visit_photo_v3(_replace uuid, _group_id uuid, _visit_id uuid, _storage_path text, _mime_type text, _byte_size integer, _width integer, _height integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'storage'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _previous_path text;
  _revision uuid;
  _slot smallint;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  PERFORM 1 FROM public.visits WHERE id = _visit_id FOR UPDATE;
  PERFORM pg_advisory_xact_lock(
    hashtext(_group_id::text),
    hashtext(_visit_id::text || ':' || _uid::text)
  );

  IF NOT public.can_manage_visit_photo(_group_id, _visit_id, _uid) THEN
    RAISE EXCEPTION 'Endast faktiska deltagare kan lägga till eller byta sin bild';
  END IF;
  IF public.visit_photo_path_group(_storage_path) IS DISTINCT FROM _group_id
     OR public.visit_photo_path_visit(_storage_path) IS DISTINCT FROM _visit_id
     OR lower(right(_storage_path, 4)) <> '.jpg' THEN
    RAISE EXCEPTION 'Ogiltig lagringssökväg för besöksfoto';
  END IF;
  IF _mime_type <> 'image/jpeg' THEN RAISE EXCEPTION 'Endast komprimerade JPEG-bilder stöds'; END IF;
  IF _byte_size <= 0 OR _byte_size > 1500000 THEN RAISE EXCEPTION 'Fotot är för stort'; END IF;
  IF _width <= 0 OR _height <= 0 OR _width > 4000 OR _height > 4000 THEN
    RAISE EXCEPTION 'Ogiltiga bilddimensioner';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM storage.objects
    WHERE bucket_id = 'visit-photos'
      AND name = _storage_path
      AND owner = _uid AND (metadata->>'size')::bigint = _byte_size
      AND metadata->>'mimetype' = _mime_type FOR UPDATE
  ) THEN
    RAISE EXCEPTION 'Den uppladdade bilden saknas eller tillhör inte dig';
  END IF;


  IF _replace IS NULL THEN
    SELECT n INTO _slot FROM generate_series(1,3) n
    WHERE NOT EXISTS (SELECT FROM public.visit_media WHERE visit_id=_visit_id
      AND group_id=_group_id AND uploaded_by=_uid AND slot=n)
    ORDER BY n LIMIT 1;
    IF _slot IS NULL THEN RAISE EXCEPTION 'Du har redan tre bilder. Ladda om besöket.'; END IF;
    INSERT INTO public.visit_media(visit_id,group_id,uploaded_by,slot,storage_path,mime_type,byte_size,width,height)
      VALUES(_visit_id,_group_id,_uid,_slot,_storage_path,_mime_type,_byte_size,_width,_height)
      RETURNING revision INTO _revision;
  ELSE
    SELECT storage_path INTO _previous_path FROM public.visit_media
      WHERE visit_id=_visit_id AND group_id=_group_id AND uploaded_by=_uid AND revision=_replace FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Bilden har ändrats eller saknas. Öppna besöket igen.'; END IF;
    UPDATE public.visit_media SET storage_path=_storage_path, mime_type=_mime_type,
      byte_size=_byte_size, width=_width, height=_height, updated_at=now(), revision=gen_random_uuid()
      WHERE revision=_replace RETURNING revision INTO _revision;
  END IF;
  RETURN jsonb_build_object('revision',_revision,'previousPath',_previous_path);
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_visit_photo_v3(_group_id uuid, _visit_id uuid, _revision uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _owner uuid; _path text;
BEGIN
  PERFORM 1 FROM public.visits WHERE id=_visit_id FOR UPDATE;
  SELECT uploaded_by INTO _owner FROM public.visit_media
    WHERE visit_id=_visit_id AND group_id=_group_id AND revision=_revision FOR UPDATE;
  IF NOT FOUND OR NOT public.can_delete_visit_photo(_group_id,_visit_id,_owner,auth.uid())
    THEN RAISE EXCEPTION 'Bilden har ändrats eller kan inte tas bort.'; END IF;
  DELETE FROM public.visit_media WHERE revision=_revision RETURNING storage_path INTO _path;
  RETURN _path;
END $$;

CREATE OR REPLACE FUNCTION public.grant_own_visit_photo_visibility_v2(_revision uuid, _visit_id uuid, _target_group_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _media_id uuid;
  _source_group_id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  PERFORM 1 FROM public.visits WHERE id=_visit_id FOR UPDATE;
  IF NOT public.group_is_active(_target_group_id) THEN
    RAISE EXCEPTION 'Målgruppen är inte aktiv';
  END IF;
  IF NOT public.has_membership(_target_group_id, _uid) THEN
    RAISE EXCEPTION 'Du är inte aktiv medlem i målgruppen';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.visit_participants participant
    WHERE participant.visit_id = _visit_id
      AND participant.user_id = _uid
  ) THEN
    RAISE EXCEPTION 'Endast faktiska deltagare kan dela sin bild';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.visit_group_links link
    WHERE link.visit_id = _visit_id
      AND link.group_id = _target_group_id
  ) THEN
    RAISE EXCEPTION 'Besöket finns inte i målgruppen';
  END IF;

  SELECT media.id, media.group_id
  INTO _media_id, _source_group_id
  FROM public.visit_media media
  WHERE media.visit_id = _visit_id
    AND media.uploaded_by = _uid
    AND media.revision = _revision
    AND public.can_manage_visit_photo(media.group_id, _visit_id, _uid)
  FOR UPDATE;

  IF _media_id IS NULL THEN
    RAISE EXCEPTION 'Bilden har ändrats eller kan inte delas. Öppna besöket igen.';
  END IF;

  IF _source_group_id = _target_group_id THEN
    RETURN _target_group_id;
  END IF;

  INSERT INTO public.visit_media_group_visibility (
    media_id, visit_id, group_id, granted_by
  ) VALUES (
    _media_id, _visit_id, _target_group_id, _uid
  )
  ON CONFLICT (media_id, group_id) DO NOTHING;

  RETURN _target_group_id;
END;
$function$;

-- One transaction per target. The boolean photo grant is always off.
CREATE OR REPLACE FUNCTION public.share_visit_to_group_v7(
  _visit_id uuid, _target_group_id uuid, _share_own_comment boolean,
  _allow_strong_duplicate boolean, _revisions uuid[], _confirmed_occasions text[] DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _revision uuid;
BEGIN
  IF cardinality(_revisions) > 3 THEN RAISE EXCEPTION 'Välj högst tre bilder.'; END IF;
  PERFORM public.share_visit_to_group_v6(_visit_id,_target_group_id,_share_own_comment,
    _allow_strong_duplicate,false,_confirmed_occasions);
  FOREACH _revision IN ARRAY _revisions LOOP
    PERFORM public.grant_own_visit_photo_visibility_v2(_revision,_visit_id,_target_group_id);
  END LOOP;
  RETURN _target_group_id;
END $$;

-- Legacy calls resolve exactly one row while holding the same visit lock.
CREATE OR REPLACE FUNCTION public.upsert_visit_photo(_group_id uuid, _visit_id uuid, _storage_path text, _mime_type text, _byte_size integer, _width integer, _height integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'storage'
AS $function$
DECLARE _rev uuid; _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  PERFORM 1 FROM public.visits WHERE id=_visit_id FOR UPDATE;
  _rev := (SELECT revision FROM public.visit_media WHERE visit_id=_visit_id
    AND uploaded_by=_uid AND group_id=_group_id);
  RETURN public.save_visit_photo_v3(_rev,_group_id,_visit_id,_storage_path,
    _mime_type,_byte_size,_width,_height)->>'previousPath';
EXCEPTION WHEN cardinality_violation THEN
  RAISE EXCEPTION 'Flera bilder finns. Uppdatera appen och välj en bild.';
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_visit_photo_v2(_group_id uuid, _visit_id uuid, _uploaded_by uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _rev uuid; _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  PERFORM 1 FROM public.visits WHERE id=_visit_id FOR UPDATE;
  IF NOT public.can_delete_visit_photo(_group_id,_visit_id,_uploaded_by,_uid) THEN
    RAISE EXCEPTION 'Du saknar behörighet att ta bort den här bilden';
  END IF;
  _rev := (SELECT revision FROM public.visit_media WHERE visit_id=_visit_id
    AND uploaded_by=_uploaded_by AND group_id=_group_id);
  RETURN public.delete_visit_photo_v3(_group_id,_visit_id,_rev);
EXCEPTION WHEN cardinality_violation THEN
  RAISE EXCEPTION 'Flera bilder finns. Uppdatera appen och välj en bild.';
END;
$function$;

CREATE OR REPLACE FUNCTION public.grant_own_visit_photo_visibility_v1(_visit_id uuid, _target_group_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _rev uuid; _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  PERFORM 1 FROM public.visits WHERE id=_visit_id FOR UPDATE;
  _rev := (SELECT revision FROM public.visit_media WHERE visit_id=_visit_id
    AND uploaded_by=_uid );
  RETURN public.grant_own_visit_photo_visibility_v2(_rev,_visit_id,_target_group_id);
EXCEPTION WHEN cardinality_violation THEN
  RAISE EXCEPTION 'Flera bilder finns. Uppdatera appen och välj en bild.';
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_visit_photo(_group_id uuid, _visit_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN public.delete_visit_photo_v2(_group_id,_visit_id,auth.uid());
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_group_app_state_v5n(_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _result jsonb;
  _visits jsonb;
BEGIN
  _result := public.get_group_app_state_v5m(_group_id);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_set(
        jsonb_set(visit_item.item, '{photos}', photo_payload.photos, true),
        '{photo}',
        COALESCE(photo_payload.photos->0, 'null'::jsonb),
        true
      )
      ORDER BY visit_item.ordinality
    ),
    '[]'::jsonb
  )
  INTO _visits
  FROM jsonb_array_elements(COALESCE(_result->'visits', '[]'::jsonb))
    WITH ORDINALITY AS visit_item(item, ordinality)
  CROSS JOIN LATERAL (
    SELECT COALESCE(
      jsonb_agg(media_item.photo ORDER BY media_item.created_at, media_item.media_id),
      '[]'::jsonb
    ) AS photos
    FROM (
      SELECT
        media.created_at,
        media.id AS media_id,
        jsonb_build_object(
          'storagePath', media.storage_path,
          'revision', CASE WHEN media.uploaded_by = auth.uid() OR media.group_id = _group_id
            THEN media.revision ELSE NULL END,
          'uploadedBy', media.uploaded_by,
          'mimeType', media.mime_type,
          'byteSize', media.byte_size,
          'width', media.width,
          'height', media.height,
          'createdAt', media.created_at,
          'updatedAt', media.updated_at
        ) AS photo
      FROM public.visit_media media
      WHERE media.visit_id = (visit_item.item->>'id')::uuid
        AND media.group_id = _group_id

      UNION ALL

      SELECT
        media.created_at,
        media.id AS media_id,
        jsonb_build_object(
          'deliveryToken', visibility.delivery_token,
          'revision', CASE WHEN media.uploaded_by = auth.uid() OR media.group_id = _group_id
            THEN media.revision ELSE NULL END,
          'uploadedBy', media.uploaded_by,
          'mimeType', media.mime_type,
          'byteSize', media.byte_size,
          'width', media.width,
          'height', media.height,
          'createdAt', media.created_at,
          'updatedAt', media.updated_at
        ) AS photo
      FROM public.visit_media_group_visibility visibility
      JOIN public.visit_media media
        ON media.id = visibility.media_id
       AND media.visit_id = visibility.visit_id
      WHERE visibility.visit_id = (visit_item.item->>'id')::uuid
        AND visibility.group_id = _group_id
        AND media.group_id <> _group_id
    ) media_item
  ) photo_payload;

  RETURN jsonb_set(_result, '{visits}', COALESCE(_visits, '[]'::jsonb), true);
END;
$function$;

-- Owner-only selector. Origin delivery tokens still require a membership check.
CREATE OR REPLACE FUNCTION public.own_visit_photo_choices(_visit_id uuid, _target uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'revision',m.revision, 'deliveryToken',origin.delivery_token,
    'shared',EXISTS (SELECT FROM public.visit_media_group_visibility v
      WHERE v.media_id=m.id AND v.group_id=_target)
  ) ORDER BY m.created_at,m.id),'[]'::jsonb)
  FROM public.visit_media m JOIN public.visit_media_group_visibility origin
    ON origin.media_id=m.id AND origin.group_id=m.group_id
  WHERE m.visit_id=_visit_id AND m.uploaded_by=auth.uid()
    AND public.can_manage_visit_photo(m.group_id,_visit_id,auth.uid())
$$;
REVOKE ALL ON FUNCTION public.own_visit_photo_choices(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.list_visit_share_targets_v5(_visit_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT coalesce(jsonb_agg(item || jsonb_build_object(
    'ownPhotos',choices,'ownHasPhoto',jsonb_array_length(choices)>0,
    'ownPhotoShared',jsonb_array_length(choices)>0 AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(choices) p WHERE NOT (p->>'shared')::boolean
    )
  ) ORDER BY ordinality),'[]'::jsonb)
  FROM jsonb_array_elements(public.list_visit_share_targets_v4b(_visit_id)) WITH ORDINALITY t(item,ordinality)
  CROSS JOIN LATERAL (SELECT public.own_visit_photo_choices(_visit_id,(item->>'groupId')::uuid) AS choices) c
$$;

CREATE OR REPLACE FUNCTION public.list_own_visits_for_place_on_add_v2(_place_id uuid,_target_group_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT coalesce(jsonb_agg(item || jsonb_build_object(
    'ownPhotos',choices,'ownHasPhoto',jsonb_array_length(choices)>0
  ) ORDER BY ordinality),'[]'::jsonb)
  FROM jsonb_array_elements(public.list_own_visits_for_place_on_add(_place_id,_target_group_id))
    WITH ORDINALITY t(item,ordinality)
  CROSS JOIN LATERAL (SELECT public.own_visit_photo_choices((item->>'visitId')::uuid,_target_group_id) AS choices) c
$$;

REVOKE ALL ON FUNCTION public.save_visit_photo_v3(uuid,uuid,uuid,text,text,integer,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_visit_photo_v3(uuid,uuid,uuid,text,text,integer,integer,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.delete_visit_photo_v3(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_visit_photo_v3(uuid,uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.grant_own_visit_photo_visibility_v2(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.grant_own_visit_photo_visibility_v2(uuid,uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.share_visit_to_group_v7(uuid,uuid,boolean,boolean,uuid[],text[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.share_visit_to_group_v7(uuid,uuid,boolean,boolean,uuid[],text[]) TO authenticated;
REVOKE ALL ON FUNCTION public.upsert_visit_photo(uuid,uuid,text,text,integer,integer,integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_visit_photo(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_visit_photo_v2(uuid,uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.grant_own_visit_photo_visibility_v1(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_own_visits_for_place_on_add_v2(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_visit_share_targets_v5(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_group_app_state_v5n(uuid) FROM PUBLIC, anon;
