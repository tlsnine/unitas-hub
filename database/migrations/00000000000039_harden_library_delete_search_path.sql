BEGIN;

-- ============================================================================
-- Restore the hardened search_path on sync_delete_library_items
--
-- 038 replaced the function with `SET search_path TO 'public'`, dropping the
-- pg_temp-last path every SECURITY DEFINER function must set (CONTRIBUTING.md,
-- rule 2). Without pg_catalog first and pg_temp last, a caller can shadow
-- unqualified names with objects in its own temporary schema while the function
-- runs with the owner's privileges. ALTER keeps the body and the grants.
-- ============================================================================

ALTER FUNCTION public.sync_delete_library_items(jsonb, integer, text)
    SET search_path = pg_catalog, public, auth, extensions, pg_temp;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000039')
ON CONFLICT (version) DO NOTHING;

COMMIT;
