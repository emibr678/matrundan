-- Kompletterande skrivskyddad produktionskontroll för besöksbilder.
-- Kör efter den ordinarie supabase/production-preflight.sql när migrationen
-- 20261216210000_visit_photo_storage_cleanup.sql har driftsatts.

WITH function_defs AS (
  SELECT
    COALESCE(
      pg_get_functiondef(to_regprocedure('public.can_manage_visit_photo(uuid,uuid,uuid)')),
      ''
    ) AS manage_def,
    COALESCE(
      pg_get_functiondef(to_regprocedure('public.can_delete_visit_photo(uuid,uuid,uuid,uuid)')),
      ''
    ) AS delete_def,
    COALESCE(
      pg_get_functiondef(
        to_regprocedure('public.upsert_visit_photo(uuid,uuid,text,text,integer,integer,integer)')
      ),
      ''
    ) AS legacy_def,
    pg_get_functiondef(to_regprocedure('public.save_visit_photo_v3(uuid,uuid,uuid,text,text,integer,integer,integer)')) AS upsert_def,
    COALESCE(
      pg_get_functiondef(to_regprocedure('public.get_group_app_state_v5c(uuid)')),
      ''
    ) AS v5c_def,
    COALESCE(
      pg_get_functiondef(to_regprocedure('public.get_group_app_state_v5m(uuid)')),
      ''
    ) AS v5m_def,
    COALESCE(
      pg_get_functiondef(to_regprocedure('public.get_group_app_state_v5n(uuid)')),
      ''
    ) AS v5n_def,
    COALESCE(
      pg_get_functiondef(to_regprocedure('public.grant_own_visit_photo_visibility_v2(uuid,uuid,uuid)')),
      ''
    ) AS grant_visibility_def,
    COALESCE(
      pg_get_functiondef(to_regprocedure('public.delete_original_visit(uuid,uuid)')),
      ''
    ) AS delete_visit_def
),
checks(name, ok) AS (
  VALUES
    ('visit-photo:slot-range', EXISTS (
      SELECT FROM pg_constraint WHERE conrelid='public.visit_media'::regclass
        AND conname='visit_media_slot_range' AND convalidated
        AND pg_get_constraintdef(oid) LIKE '%slot >= 1%slot <= 3%'
    )),
    ('visit-photo:selector-internal', NOT has_function_privilege(
      'authenticated','public.own_visit_photo_choices(uuid,uuid)','EXECUTE')),
    (
      'visit-photo:three-photo-slots-per-participant',
      EXISTS (
        SELECT 1
        FROM pg_constraint constraint_row
        JOIN pg_class table_row ON table_row.oid = constraint_row.conrelid
        JOIN pg_namespace namespace_row ON namespace_row.oid = table_row.relnamespace
        WHERE namespace_row.nspname = 'public'
          AND table_row.relname = 'visit_media'
          AND constraint_row.conname = 'visit_media_slot_unique'
          AND lower(pg_get_constraintdef(constraint_row.oid))
            LIKE '%unique (visit_id, group_id, uploaded_by, slot)%'
      )
    ),
    (
      'visit-photo:legacy-single-photo-constraint-removed',
      NOT EXISTS (
        SELECT 1
        FROM pg_constraint constraint_row
        JOIN pg_class table_row ON table_row.oid = constraint_row.conrelid
        JOIN pg_namespace namespace_row ON namespace_row.oid = table_row.relnamespace
        WHERE namespace_row.nspname = 'public'
          AND table_row.relname = 'visit_media'
          AND constraint_row.conname = 'visit_media_visit_group_unique'
      )
    ),
    (
      'visit-photo:actual-participant-required-for-upload',
      COALESCE(
        (
          SELECT position('visit_participants' IN manage_def) > 0
            AND position('has_group_role' IN manage_def) = 0
          FROM function_defs
        ),
        false
      )
    ),
    (
      'visit-photo:targeted-delete-supports-owner-admin-moderation',
      COALESCE(
        (
          SELECT position('uploaded_by' IN delete_def) > 0
            AND position('has_group_role' IN delete_def) > 0
            AND position('owner' IN delete_def) > 0
            AND position('admin' IN delete_def) > 0
            AND position('can_delete_original_visit' IN delete_def) = 0
          FROM function_defs
        ),
        false
      )
    ),
    (
      'visit-photo:authenticated-can-call-current-user-upload-guard',
      COALESCE(
        has_function_privilege(
          'authenticated',
          to_regprocedure('public.can_manage_own_visit_photo(uuid,uuid)'),
          'EXECUTE'
        ),
        false
      )
    ),
    (
      'visit-photo:authenticated-can-call-current-user-delete-path-guard',
      COALESCE(
        has_function_privilege(
          'authenticated',
          to_regprocedure('public.can_delete_own_visit_photo_path(text)'),
          'EXECUTE'
        ),
        false
      )
    ),
    (
      'visit-photo:authenticated-cannot-call-internal-manage-helper',
      COALESCE(
        NOT has_function_privilege(
          'authenticated',
          to_regprocedure('public.can_manage_visit_photo(uuid,uuid,uuid)'),
          'EXECUTE'
        ),
        false
      )
    ),
    (
      'visit-photo:authenticated-cannot-call-internal-delete-helper',
      COALESCE(
        NOT has_function_privilege(
          'authenticated',
          to_regprocedure('public.can_delete_visit_photo(uuid,uuid,uuid,uuid)'),
          'EXECUTE'
        ),
        false
      )
    ),
    (
      'visit-photo:authenticated-can-call-targeted-delete',
      COALESCE(
        has_function_privilege(
          'authenticated',
          to_regprocedure('public.delete_visit_photo_v2(uuid,uuid,uuid)'),
          'EXECUTE'
        ),
        false
      )
    ),
    (
      'visit-photo:upload-policy-uses-current-user-guard',
      COALESCE(
        (
          SELECT position('can_manage_own_visit_photo' IN with_check) > 0
          FROM pg_policies
          WHERE schemaname = 'storage'
            AND tablename = 'objects'
            AND policyname = 'visit photos allowed upload'
            AND cmd = 'INSERT'
        ),
        false
      )
    ),
    (
      'visit-photo:delete-policy-cleans-only-orphaned-media',
      EXISTS (
        SELECT FROM pg_proc p
        WHERE p.oid = to_regprocedure('private.can_cleanup_visit_photo(text,uuid)')
          AND p.prosecdef
          AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
          AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
          AND position('public.visit_media' IN p.prosrc) > 0
          AND position('public.has_group_role' IN p.prosrc) > 0
          AND position('public.has_membership' IN p.prosrc) > 0
          AND position('public.group_is_active' IN p.prosrc) > 0
          AND position('can_delete_original_visit' IN p.prosrc) = 0
      ) AND (
        SELECT count(*) = 2 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND position('can_cleanup_visit_photo' IN qual) > 0
          AND position('visit-photos' IN qual) > 0
          AND (
            (policyname = 'visit photos allowed delete' AND cmd = 'DELETE')
            OR (policyname = 'visit photos cleanup visibility' AND cmd = 'SELECT'
                AND position('storage.object.delete_many' IN qual) > 0)
          )
      )
    ),
    (
      'visit-photo:whole-visit-delete-returns-storage-paths',
      COALESCE(
        (
          SELECT position('array_agg' IN lower(delete_visit_def)) > 0
            AND position('visit_media' IN delete_visit_def) > 0
            AND position('delete from public.visits' IN lower(delete_visit_def)) > 0
          FROM function_defs
        ),
        false
      )
    ),
    (
      'visit-photo:legacy-rejects-ambiguous-photo',
      COALESCE(
        (
          SELECT position(
            'cardinality_violation'
            IN lower(legacy_def)
          ) > 0
          FROM function_defs
        ),
        false
      )
    ),
    (
      'visit-photo:upsert-serializes-own-slot',
      COALESCE(
        (SELECT position('pg_advisory_xact_lock' IN upsert_def) > 0 FROM function_defs),
        false
      )
    ),
    (
      'visit-photo:upsert-requires-owned-storage-object',
      COALESCE(
        (
          SELECT position('storage.objects' IN upsert_def) > 0
            AND position('owner = _uid' IN upsert_def) > 0
          FROM function_defs
        ),
        false
      )
    ),
    (
      'visit-photo:legacy-read-model-keeps-one-representative',
      COALESCE(
        (
          SELECT position('order by vm.created_at, vm.id' IN lower(v5c_def)) > 0
            AND position('limit 1' IN lower(v5c_def)) > 0
          FROM function_defs
        ),
        false
      )
    ),
    (
      'visit-photo:gallery-migration-exposed-photo-array',
      COALESCE(
        (
          SELECT position('''{photos}''' IN lower(v5m_def)) > 0
            AND position('visit_media' IN lower(v5m_def)) > 0
          FROM function_defs
        ),
        false
      )
    ),
    (
      'visit-photo:cross-group-visibility-table',
      to_regclass('public.visit_media_group_visibility') IS NOT NULL
    ),
    (
      'visit-photo:cross-group-table-no-authenticated-read',
      COALESCE(
        NOT has_table_privilege('authenticated', 'public.visit_media_group_visibility', 'SELECT'),
        false
      )
    ),
    (
      'visit-photo:cross-group-grant-owner-only',
      COALESCE(
        (
          SELECT position('uploaded_by = _uid' IN grant_visibility_def) > 0
            AND position('visit_participants' IN grant_visibility_def) > 0
            AND position('has_membership' IN grant_visibility_def) > 0
          FROM function_defs
        ),
        false
      )
    ),
    (
      'visit-photo:delivery-resolver-service-only',
      COALESCE(
        has_function_privilege(
          'service_role',
          to_regprocedure('public.resolve_visit_photo_delivery_v1(uuid,uuid)'),
          'EXECUTE'
        )
        AND NOT has_function_privilege(
          'authenticated',
          to_regprocedure('public.resolve_visit_photo_delivery_v1(uuid,uuid)'),
          'EXECUTE'
        ),
        false
      )
    ),
    (
      'visit-photo:current-read-model-uses-opaque-cross-group-token',
      COALESCE(
        (
          SELECT position('deliveryToken' IN v5n_def) > 0
            AND position('visit_media_group_visibility' IN v5n_def) > 0
          FROM function_defs
        ),
        false
      )
    ),
    (
      'visit-photo:visibility-cascades-with-media-and-visit-link',
      (
        SELECT count(*) = 2
        FROM pg_constraint constraint_row
        JOIN pg_class table_row ON table_row.oid = constraint_row.conrelid
        JOIN pg_namespace namespace_row ON namespace_row.oid = table_row.relnamespace
        WHERE namespace_row.nspname = 'public'
          AND table_row.relname = 'visit_media_group_visibility'
          AND constraint_row.contype = 'f'
          AND lower(pg_get_constraintdef(constraint_row.oid)) LIKE '%on delete cascade%'
      )
    )
)
SELECT name, ok
FROM checks
ORDER BY name;
