BEGIN;

-- ============================================================================
-- Every profile-scoped table must reject a profile id outside 1..6
--
-- Two push RPCs accepted any integer as p_profile_id while their siblings
-- validated the range: sync_push_watch_progress (~00000000000011:146) and
-- sync_push_library (~00000000000011:604). Neither table it writes had a
-- constraint either, so a client pushing profile_id = 99 stored rows that no
-- pull can ever read — sync_pull_* always filters on 1..6 — and nothing reported
-- it. The rows just accumulated.
--
-- Fifteen tables already carried a CHECK; the sixteen below did not. Adding it
-- at the table level fixes every write path at once instead of one RPC at a time,
-- and covers the overloads too: both sync_push_watch_progress(jsonb, integer) and
-- the 3-argument form write here.
--
-- NOT VALID on purpose: it enforces the constraint for every new INSERT and
-- UPDATE, which is what stops the growth, while skipping the scan that would fail
-- on rows already written by the old path. Reporting those rows is left to the
-- operator rather than deleting data silently in a migration:
--
--   SELECT 'watch_progress', count(*) FROM public.watch_progress
--    WHERE profile_id NOT BETWEEN 1 AND 6;
--   -- ...for each table below. They are unreachable by any client pull.
--
-- Run ALTER TABLE ... VALIDATE CONSTRAINT once that comes back empty.
-- ============================================================================

ALTER TABLE public.addons
    DROP CONSTRAINT IF EXISTS addons_profile_id_range,
    ADD CONSTRAINT addons_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.home_catalog_settings
    DROP CONSTRAINT IF EXISTS home_catalog_settings_profile_id_range,
    ADD CONSTRAINT home_catalog_settings_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.library_item_events
    DROP CONSTRAINT IF EXISTS library_item_events_profile_id_range,
    ADD CONSTRAINT library_item_events_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.library_items
    DROP CONSTRAINT IF EXISTS library_items_profile_id_range,
    ADD CONSTRAINT library_items_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.plugins
    DROP CONSTRAINT IF EXISTS plugins_profile_id_range,
    ADD CONSTRAINT plugins_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.profile_tracker_settings
    DROP CONSTRAINT IF EXISTS profile_tracker_settings_profile_id_range,
    ADD CONSTRAINT profile_tracker_settings_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

-- The profile row's own slot. profile_index already has constraints of its own;
-- this pins the second identifier to the same range the clients page over.
ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_profile_id_range,
    ADD CONSTRAINT profiles_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.provider_credentials
    DROP CONSTRAINT IF EXISTS provider_credentials_profile_id_range,
    ADD CONSTRAINT provider_credentials_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

-- profile_id is nullable here (an account-level change has no profile); a CHECK
-- passes NULL, so the constraint only bounds the ids that are set.
ALTER TABLE public.sync_invalidations
    DROP CONSTRAINT IF EXISTS sync_invalidations_profile_id_range,
    ADD CONSTRAINT sync_invalidations_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.sync_push_audit_logs
    DROP CONSTRAINT IF EXISTS sync_push_audit_logs_profile_id_range,
    ADD CONSTRAINT sync_push_audit_logs_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.user_activity_events
    DROP CONSTRAINT IF EXISTS user_activity_events_profile_id_range,
    ADD CONSTRAINT user_activity_events_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.user_tracker_tokens
    DROP CONSTRAINT IF EXISTS user_tracker_tokens_profile_id_range,
    ADD CONSTRAINT user_tracker_tokens_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.watch_progress
    DROP CONSTRAINT IF EXISTS watch_progress_profile_id_range,
    ADD CONSTRAINT watch_progress_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.watch_progress_events
    DROP CONSTRAINT IF EXISTS watch_progress_events_profile_id_range,
    ADD CONSTRAINT watch_progress_events_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.watched_item_events
    DROP CONSTRAINT IF EXISTS watched_item_events_profile_id_range,
    ADD CONSTRAINT watched_item_events_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

ALTER TABLE public.watched_items
    DROP CONSTRAINT IF EXISTS watched_items_profile_id_range,
    ADD CONSTRAINT watched_items_profile_id_range
        CHECK (profile_id BETWEEN 1 AND 6) NOT VALID;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000033')
ON CONFLICT (version) DO NOTHING;

COMMIT;
