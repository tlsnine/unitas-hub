BEGIN;

-- ============================================================================
-- Clone a profile's synced content into another profile slot.
--
-- The portal's "Clone a profile" tool promised this and was disabled. Settings
-- and provider credentials already had sync_copy_profile_setup; this adds the
-- content tables, with the same account only (get_sync_owner) and the same
-- unique keys the clients use, so a clone is idempotent and never duplicates.
--
-- Settings/credentials stay a separate call (sync_copy_profile_setup) because
-- that is the audited path with the platform and replace options.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_clone_profile(
    p_source_profile_id integer,
    p_target_profile_id integer,
    p_copy_library boolean DEFAULT true,
    p_copy_progress boolean DEFAULT true,
    p_copy_watched boolean DEFAULT true,
    p_copy_collections boolean DEFAULT true,
    p_copy_addons boolean DEFAULT true,
    p_copy_plugins boolean DEFAULT true,
    p_origin_client_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_owner uuid := public.get_sync_owner();
    v_library integer := 0;
    v_progress integer := 0;
    v_watched integer := 0;
    v_collections integer := 0;
    v_addons integer := 0;
    v_plugins integer := 0;
BEGIN
    IF v_owner IS NULL THEN
        RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000';
    END IF;
    IF p_source_profile_id < 1 OR p_source_profile_id > 6
        OR p_target_profile_id < 1 OR p_target_profile_id > 6 THEN
        RAISE EXCEPTION 'Invalid profile id' USING ERRCODE = '22023';
    END IF;
    IF p_source_profile_id = p_target_profile_id THEN
        RAISE EXCEPTION 'Choose two different profiles' USING ERRCODE = '22023';
    END IF;

    PERFORM public.sync_set_origin_client_id(p_origin_client_id);

    IF p_copy_library THEN
        INSERT INTO public.library_items (
            user_id, content_id, content_type, name, poster, poster_shape,
            background, description, release_info, imdb_rating, genres,
            addon_base_url, added_at, profile_id, logo
        )
        SELECT
            v_owner, content_id, content_type, name, poster, poster_shape,
            background, description, release_info, imdb_rating, genres,
            addon_base_url, added_at, p_target_profile_id, logo
        FROM public.library_items
        WHERE user_id = v_owner AND profile_id = p_source_profile_id
        ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS v_library = ROW_COUNT;
    END IF;

    IF p_copy_progress THEN
        INSERT INTO public.watch_progress (
            user_id, content_id, content_type, video_id, season, episode,
            position, duration, last_watched, progress_key, profile_id,
            name, poster, backdrop, logo, episode_title
        )
        SELECT
            v_owner, content_id, content_type, video_id, season, episode,
            position, duration, last_watched, progress_key, p_target_profile_id,
            name, poster, backdrop, logo, episode_title
        FROM public.watch_progress
        WHERE user_id = v_owner AND profile_id = p_source_profile_id
        ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS v_progress = ROW_COUNT;
    END IF;

    IF p_copy_watched THEN
        INSERT INTO public.watched_items (
            user_id, content_id, content_type, title, season, episode,
            watched_at, profile_id
        )
        SELECT
            v_owner, content_id, content_type, title, season, episode,
            watched_at, p_target_profile_id
        FROM public.watched_items
        WHERE user_id = v_owner AND profile_id = p_source_profile_id
        ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS v_watched = ROW_COUNT;
    END IF;

    IF p_copy_collections THEN
        INSERT INTO public.collections (user_id, profile_id, collections_json, updated_at)
        SELECT v_owner, p_target_profile_id, collections_json, now()
        FROM public.collections
        WHERE user_id = v_owner AND profile_id = p_source_profile_id
        ON CONFLICT (user_id, profile_id) DO UPDATE
        SET collections_json = excluded.collections_json,
            updated_at = now()
        WHERE public.collections.collections_json IS DISTINCT FROM excluded.collections_json;
        GET DIAGNOSTICS v_collections = ROW_COUNT;
    END IF;

    IF p_copy_addons THEN
        INSERT INTO public.addons (user_id, url, name, enabled, sort_order, profile_id)
        SELECT v_owner, url, name, enabled, sort_order, p_target_profile_id
        FROM public.addons
        WHERE user_id = v_owner AND profile_id = p_source_profile_id
        ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS v_addons = ROW_COUNT;
    END IF;

    IF p_copy_plugins THEN
        INSERT INTO public.plugins (user_id, url, name, enabled, sort_order, profile_id, repo_type)
        SELECT v_owner, url, name, enabled, sort_order, p_target_profile_id, repo_type
        FROM public.plugins
        WHERE user_id = v_owner AND profile_id = p_source_profile_id
        ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS v_plugins = ROW_COUNT;
    END IF;

    RETURN jsonb_build_object(
        'library', v_library,
        'watch_progress', v_progress,
        'watched_items', v_watched,
        'collections', v_collections,
        'addons', v_addons,
        'plugins', v_plugins
    );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_clone_profile(integer, integer, boolean, boolean, boolean, boolean, boolean, boolean, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_clone_profile(integer, integer, boolean, boolean, boolean, boolean, boolean, boolean, text)
    TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000028')
ON CONFLICT (version) DO NOTHING;

COMMIT;
