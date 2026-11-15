BEGIN;

-- ============================================================================
-- Profile deletion must erase every profile-scoped table
--
-- Deleting a profile is a client-reachable operation: any signed-in client calls
-- sync_delete_profile_data, which removes the profiles row and then calls
-- delete_profile_scoped_data. That helper was a hand-written list of 17 tables,
-- last extended in migration 011 to add media_servers.
--
-- Nine profile-scoped tables landed after 011 and were never added to that list:
--
--   012  iptv_playlists          (plaintext playlist passwords)
--   012  xtream_accounts         (plaintext provider passwords)
--   012  iptv_overlay_events, iptv_sync_state
--   013  radar_follows, radar_team_follows, radar_prefs
--   015  iptv_managed_playlists
--   021  device_sources, device_setup_preferences
--
-- So deleting a profile silently kept that profile's IPTV credentials — third
-- party accounts this hub cannot revoke on the user's behalf — and nothing
-- reported it. The failure is structural: a list inside a function cannot notice
-- a table created in a later file.
--
-- This migration makes the list data the database can be asked about, and turns
-- coverage into an invariant that is checked here at apply time and again in
-- tests/assert-schema.sh.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS nuvio_private;

-- Every table whose rows belong to a profile. user_column is the account
-- identity column that table actually uses (device_setup_preferences calls it
-- owner_id), and delete_order preserves the ordering rule migration 011
-- documented: source rows before their delta-event rows, so tombstones emitted
-- by source-row triggers are removed by the event deletes that follow.
CREATE TABLE IF NOT EXISTS nuvio_private.profile_scoped_tables (
    table_name text PRIMARY KEY,
    user_column text NOT NULL DEFAULT 'user_id',
    profile_column text NOT NULL DEFAULT 'profile_id',
    delete_order integer NOT NULL
);

COMMENT ON TABLE nuvio_private.profile_scoped_tables IS
    'Tables erased by delete_profile_scoped_data. A profile-scoped table missing here keeps its rows after a profile delete; assert-schema.sh fails when one does.';

REVOKE ALL ON TABLE nuvio_private.profile_scoped_tables FROM PUBLIC, anon, authenticated;

-- Tables that carry a profile_id but must NOT be erased with the profile. Every
-- row needs a written reason: this is the decision record for the exception.
CREATE TABLE IF NOT EXISTS nuvio_private.profile_scope_exempt (
    table_name text PRIMARY KEY,
    reason text NOT NULL
);

COMMENT ON TABLE nuvio_private.profile_scope_exempt IS
    'profile_id-bearing tables deliberately excluded from profile erasure, each with a reason.';

REVOKE ALL ON TABLE nuvio_private.profile_scope_exempt FROM PUBLIC, anon, authenticated;

INSERT INTO nuvio_private.profile_scoped_tables
    (table_name, user_column, profile_column, delete_order)
VALUES
    -- Sources first: their row triggers may emit delta tombstones.
    ('addons', 'user_id', 'profile_id', 100),
    ('plugins', 'user_id', 'profile_id', 110),
    ('collections', 'user_id', 'profile_id', 120),
    ('home_catalog_settings', 'user_id', 'profile_id', 130),
    ('media_servers', 'user_id', 'profile_id', 140),
    ('profile_settings_blobs', 'user_id', 'profile_id', 150),
    ('profile_tracker_settings', 'user_id', 'profile_id', 160),
    ('provider_credentials', 'user_id', 'profile_id', 170),
    ('user_tracker_tokens', 'user_id', 'profile_id', 180),
    ('watch_progress', 'user_id', 'profile_id', 190),
    ('library_items', 'user_id', 'profile_id', 200),
    ('watched_items', 'user_id', 'profile_id', 210),
    ('iptv_playlists', 'user_id', 'profile_id', 220),
    ('xtream_accounts', 'user_id', 'profile_id', 230),
    ('iptv_managed_playlists', 'user_id', 'profile_id', 240),
    ('iptv_sync_state', 'user_id', 'profile_id', 250),
    ('radar_follows', 'user_id', 'profile_id', 260),
    ('radar_team_follows', 'user_id', 'profile_id', 270),
    ('radar_prefs', 'user_id', 'profile_id', 280),
    ('device_sources', 'user_id', 'profile_id', 290),
    ('device_setup_preferences', 'owner_id', 'profile_id', 295),
    -- Then the delta-event and audit rows, which the source deletes feed.
    ('library_item_events', 'user_id', 'profile_id', 900),
    ('watch_progress_events', 'user_id', 'profile_id', 910),
    ('watched_item_events', 'user_id', 'profile_id', 920),
    ('iptv_overlay_events', 'user_id', 'profile_id', 930),
    ('sync_push_audit_logs', 'user_id', 'profile_id', 940),
    ('user_activity_events', 'user_id', 'profile_id', 950)
ON CONFLICT (table_name) DO UPDATE
SET user_column = excluded.user_column,
    profile_column = excluded.profile_column,
    delete_order = excluded.delete_order;

INSERT INTO nuvio_private.profile_scope_exempt (table_name, reason)
VALUES
    ('profiles',
     'The profile row itself; sync_delete_profile_data deletes it before calling the helper.'),
    ('iptv_setup_redemptions',
     'Account-level idempotency ledger (one redemption per account). Erasing it would let the same setup code be redeemed again.'),
    ('sync_invalidations',
     'Transient change-notification log consumed by Realtime, not user data.'),
    ('watch_party_members',
     'A party seat is account-level: the party outlives any one profile, and chat keeps its author.')
ON CONFLICT (table_name) DO UPDATE
SET reason = excluded.reason;

-- ----------------------------------------------------------------------------
-- Drive the erasure from the registry.
--
-- Identifiers come from a superuser-managed table that no API role can write, so
-- dynamic SQL is safe here; format('%I') quotes them anyway.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_profile_scoped_data(
    p_user_id uuid,
    p_profile_id integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $function$
declare
    v_target record;
begin
    if p_user_id is null or p_profile_id is null then
        return;
    end if;

    for v_target in
        select r.table_name, r.user_column, r.profile_column
        from nuvio_private.profile_scoped_tables r
        order by r.delete_order
    loop
        execute format(
            'delete from public.%I where %I = $1 and %I = $2',
            v_target.table_name,
            v_target.user_column,
            v_target.profile_column
        ) using p_user_id, p_profile_id;
    end loop;
end;
$function$;

REVOKE ALL ON FUNCTION public.delete_profile_scoped_data(uuid, integer) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Fail the migration if coverage is incomplete. A profile-scoped table that is
-- in neither registry is exactly the bug this migration exists to prevent, so it
-- must not be possible to apply this and still be missing one.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    unclassified text;
BEGIN
    SELECT string_agg(c.relname, ', ' ORDER BY c.relname)
    INTO unclassified
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND EXISTS (
          SELECT 1
          FROM information_schema.columns AS col
          WHERE col.table_schema = 'public'
            AND col.table_name = c.relname
            AND col.column_name = 'profile_id'
      )
      AND c.relname NOT IN (SELECT table_name FROM nuvio_private.profile_scoped_tables)
      AND c.relname NOT IN (SELECT table_name FROM nuvio_private.profile_scope_exempt);

    IF unclassified IS NOT NULL THEN
        RAISE EXCEPTION
            'profile-scoped tables are neither erased nor exempt: %', unclassified
            USING HINT = 'Add each to nuvio_private.profile_scoped_tables, or to nuvio_private.profile_scope_exempt with a reason.';
    END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000032')
ON CONFLICT (version) DO NOTHING;

COMMIT;
