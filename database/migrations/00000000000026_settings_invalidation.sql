BEGIN;

-- ============================================================================
-- Notify devices when a profile's settings blob changes
--
-- Clients already pull `profile_settings` when they receive a
-- `sync_invalidations` row (RealtimeSyncInvalidationService -> StartupSyncService
-- -> ProfileSettingsSyncService.pullCurrentProfileFromRemote), but nothing ever
-- emitted one for settings. A change made in the portal therefore waited for the
-- next startup/catch-up, and two TVs never saw each other's settings.
--
-- Emitting from the table covers every write path: the guarded portal RPC, the
-- client push, and profile copy. The upsert only updates when the JSON actually
-- differs, so identical pushes do not produce noise.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.notify_profile_settings_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
BEGIN
    PERFORM public.emit_sync_invalidation(NEW.user_id, NEW.profile_id, 'profile_settings');
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_profile_settings_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_profile_settings_change ON public.profile_settings_blobs;
CREATE TRIGGER notify_profile_settings_change
    AFTER INSERT OR UPDATE OF settings_json ON public.profile_settings_blobs
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_profile_settings_change();

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000026')
ON CONFLICT (version) DO NOTHING;

COMMIT;
