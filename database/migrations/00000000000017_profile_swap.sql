BEGIN;

-- ============================================================================
-- Swap two profile indexes for the signed-in account.
--
-- Used by the TV's "promote profile to primary" flow. Every per-profile row is
-- exchanged, not copied. The profiles delete trigger is disabled for the swap
-- so the cleanup path does not erase the rows we are about to re-insert.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_swap_profile_index(
    p_a integer,
    p_b integer,
    p_origin_client_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
    v_tables text[] := ARRAY[
        'profile_settings_blobs',
        'library_items',
        'watch_progress',
        'watched_items',
        'collections',
        'addons',
        'plugins',
        'home_catalog_settings',
        'provider_credentials',
        'media_servers',
        'profile_tracker_settings',
        'user_tracker_tokens',
        'iptv_playlists',
        'xtream_accounts',
        'iptv_overlay_events',
        'iptv_managed_playlists',
        'iptv_sync_state',
        'radar_follows',
        'radar_team_follows',
        'radar_prefs'
    ];
    v_table text;
    v_has_cleanup_trigger boolean;
BEGIN
    IF p_a < 1 OR p_a > 6 OR p_b < 1 OR p_b > 6 THEN
        RAISE EXCEPTION 'Invalid profile id' USING ERRCODE = '22023';
    END IF;
    IF p_a = p_b THEN
        RETURN;
    END IF;

    PERFORM public.sync_set_origin_client_id(p_origin_client_id);

    SELECT EXISTS (
        SELECT 1
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'profiles'
          AND t.tgname = 'cleanup_profile_scoped_data_before_delete'
          AND NOT t.tgisinternal
    )
    INTO v_has_cleanup_trigger;

    IF v_has_cleanup_trigger THEN
        ALTER TABLE public.profiles DISABLE TRIGGER cleanup_profile_scoped_data_before_delete;
    END IF;

    DROP TABLE IF EXISTS pg_temp._swap_profiles;
    CREATE TEMP TABLE _swap_profiles ON COMMIT DROP AS
    SELECT * FROM public.profiles
    WHERE user_id = v_user_id AND profile_index IN (p_a, p_b);

    DELETE FROM public.profiles
    WHERE user_id = v_user_id AND profile_index IN (p_a, p_b);

    UPDATE pg_temp._swap_profiles
    SET profile_id = CASE profile_id
            WHEN p_a THEN p_b
            WHEN p_b THEN p_a
            ELSE profile_id
        END,
        profile_index = CASE profile_index
            WHEN p_a THEN p_b
            WHEN p_b THEN p_a
            ELSE profile_index
        END,
        uses_primary_addons = CASE
            WHEN (CASE profile_index WHEN p_a THEN p_b WHEN p_b THEN p_a ELSE profile_index END) = 1
                THEN false
            ELSE uses_primary_addons
        END,
        uses_primary_plugins = CASE
            WHEN (CASE profile_index WHEN p_a THEN p_b WHEN p_b THEN p_a ELSE profile_index END) = 1
                THEN false
            ELSE uses_primary_plugins
        END;

    INSERT INTO public.profiles SELECT * FROM pg_temp._swap_profiles;
    DROP TABLE pg_temp._swap_profiles;

    IF v_has_cleanup_trigger THEN
        ALTER TABLE public.profiles ENABLE TRIGGER cleanup_profile_scoped_data_before_delete;
    END IF;

    FOREACH v_table IN ARRAY v_tables LOOP
        IF to_regclass('public.' || v_table) IS NULL THEN
            CONTINUE;
        END IF;

        DROP TABLE IF EXISTS pg_temp._swap_rows;
        EXECUTE format(
            'CREATE TEMP TABLE _swap_rows ON COMMIT DROP AS
             SELECT * FROM public.%I WHERE user_id = $1 AND profile_id IN ($2, $3)',
            v_table
        ) USING v_user_id, p_a, p_b;

        EXECUTE format(
            'DELETE FROM public.%I WHERE user_id = $1 AND profile_id IN ($2, $3)',
            v_table
        ) USING v_user_id, p_a, p_b;

        EXECUTE format(
            'UPDATE pg_temp._swap_rows
             SET profile_id = CASE profile_id
                 WHEN $1 THEN $2
                 WHEN $2 THEN $1
                 ELSE profile_id
             END'
        ) USING p_a, p_b;

        EXECUTE format('INSERT INTO public.%I SELECT * FROM pg_temp._swap_rows', v_table);
        DROP TABLE pg_temp._swap_rows;
    END LOOP;

    INSERT INTO public.sync_invalidations (user_id, profile_id, surface, metadata)
    SELECT
        v_user_id,
        profile_id,
        surface,
        jsonb_build_object('source', 'sync_swap_profile_index')
    FROM unnest(ARRAY[p_a, p_b]) AS profile_id
    CROSS JOIN unnest(ARRAY[
        'profiles',
        'library',
        'watch_progress',
        'watched',
        'collections',
        'addons',
        'plugins',
        'profile_settings',
        'provider_credentials',
        'media_servers',
        'iptv_playlists',
        'iptv_overlay',
        'radar'
    ]) AS surface;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_swap_profile_index(integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_swap_profile_index(integer, integer, text) TO authenticated;

COMMENT ON FUNCTION public.sync_swap_profile_index(integer, integer, text) IS
    'Exchanges every per-profile row between two profile indexes.';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000017')
ON CONFLICT (version) DO NOTHING;

COMMIT;
