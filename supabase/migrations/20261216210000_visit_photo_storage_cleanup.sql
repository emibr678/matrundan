-- Storage.remove needs both SELECT and DELETE on the now unlinked object.
-- Keep protected visit tables inaccessible to clients. Only Storage's bulk
-- delete operation gets the additional row visibility, never list/download.
CREATE OR REPLACE FUNCTION private.can_cleanup_visit_photo(_path text, _owner uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _uid uuid := auth.uid();
  _group uuid := public.visit_photo_path_group(_path);
  _visit uuid := public.visit_photo_path_visit(_path);
BEGIN
  IF _uid IS NULL OR _group IS NULL OR _visit IS NULL
     OR NOT COALESCE(public.has_membership(_group, _uid), false)
     OR NOT COALESCE(public.group_is_active(_group), false)
     OR EXISTS (SELECT FROM public.visit_media WHERE storage_path = _path)
  THEN RETURN false; END IF;

  -- Preserve whole-visit cleanup after the canonical visit was removed.
  IF NOT EXISTS (SELECT FROM public.visits WHERE id = _visit) THEN
    RETURN true;
  END IF;
  RETURN EXISTS (
    SELECT FROM public.visit_group_links
    WHERE group_id = _group AND visit_id = _visit AND link_type = 'original'
  ) AND (_owner = _uid OR public.has_group_role(_group, _uid, ARRAY['owner','admin']));
END;
$$;

REVOKE ALL ON FUNCTION private.can_cleanup_visit_photo(text, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_cleanup_visit_photo(text, uuid) TO authenticated;

ALTER POLICY "visit photos allowed delete" ON storage.objects TO authenticated
USING (
  bucket_id = 'visit-photos'
  AND private.can_cleanup_visit_photo(name, owner)
);

CREATE POLICY "visit photos cleanup visibility" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'visit-photos'
  AND current_setting('storage.operation', true) = 'storage.object.delete_many'
  AND private.can_cleanup_visit_photo(name, owner)
);
