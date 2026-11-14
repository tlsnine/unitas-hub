BEGIN;

-- ============================================================================
-- Deleting an account must not fail because of an invalidation
--
-- The new provider-credential DELETE trigger (and any future cascade trigger)
-- calls emit_sync_invalidation while the user row is being removed. The FK on
-- sync_invalidations.user_id then rejects the insert, so `delete from auth.users`
-- failed for any account that had a provider credential.
--
-- Skip users that no longer exist: there is nothing left to notify.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.emit_sync_invalidation(
    p_user_id uuid,
    p_profile_id integer,
    p_surface text,
    p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
BEGIN
    IF p_user_id IS NULL THEN
        RETURN;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
        RETURN;
    END IF;

    INSERT INTO public.sync_invalidations (user_id, profile_id, surface, metadata)
    VALUES (p_user_id, p_profile_id, p_surface, COALESCE(p_metadata, '{}'::jsonb));
END;
$$;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000030')
ON CONFLICT (version) DO NOTHING;

COMMIT;
