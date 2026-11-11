BEGIN;

-- ============================================================================
-- Linked-device parity for addons and plugins
--
-- 018 made a linked device (the TV "Sync Code" flow) act as its account through
-- `get_sync_owner()`, and `can_access_user_data()` is the table-policy twin of
-- that. Most policies already use one of the two. Two did not:
--
--   addons   - "Users can manage own addons"  used auth.uid() = user_id
--   plugins  - "Users can manage own plugins" used auth.uid() = user_id
--
-- The desktop pulls BOTH of those tables with a direct PostgREST read filtered
-- by profile_id (`AddonRepository.pullFromServer`, `PluginRepository`), not
-- through a `sync_pull_*` RPC. So a linked TV resolved every other surface
-- (profiles, library, progress, IPTV) and then saw an empty addon and plugin
-- list - the link looked broken for the two things people notice first.
--
-- Audit of the rest, so this stays a decision and not an accident:
--   * follow the link: profiles, iptv_playlists, xtream_accounts, iptv_tmdb_map,
--     iptv_overlay_events, iptv_managed_playlists, radar_*, sync_*, tracker
--     tables (they use get_sync_owner() or can_access_user_data()).
--   * stay first-party on purpose: library_items, watch_progress, watched_items,
--     collections, profile_settings_blobs, home_catalog_settings,
--     provider_credentials, media_servers. No client reads those over REST; they
--     go through the `sync_*` RPCs, which resolve the link themselves. Direct
--     REST access stays the owner's, which is the narrower of the two.
--
-- The expression is the only change: for an account with no link,
-- can_access_user_data(user_id) is exactly auth.uid() = user_id.
-- ============================================================================

DROP POLICY IF EXISTS "Users can manage own addons" ON public.addons;
CREATE POLICY "Users can manage own addons" ON public.addons
    USING (public.can_access_user_data(user_id))
    WITH CHECK (public.can_access_user_data(user_id));

DROP POLICY IF EXISTS "Users can manage own plugins" ON public.plugins;
CREATE POLICY "Users can manage own plugins" ON public.plugins
    USING (public.can_access_user_data(user_id))
    WITH CHECK (public.can_access_user_data(user_id));

COMMENT ON POLICY "Users can manage own addons" ON public.addons IS
    'Owner, or a device linked to the owner (the clients pull addons over REST).';
COMMENT ON POLICY "Users can manage own plugins" ON public.plugins IS
    'Owner, or a device linked to the owner (the clients pull plugins over REST).';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000022')
ON CONFLICT (version) DO NOTHING;

COMMIT;
