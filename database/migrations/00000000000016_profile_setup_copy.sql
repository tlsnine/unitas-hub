BEGIN;

-- ============================================================================
-- Copy a profile's app settings + provider credentials into another profile.
--
-- This is the server half of the TV's "copy settings between profiles" flow.
-- It intentionally does not touch library/progress/IPTV; the client copies
-- those through their own per-surface paths.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_copy_profile_setup(
    p_source_profile_id integer,
    p_target_profile_id integer,
    p_copy_tv boolean DEFAULT false,
    p_copy_mobile boolean DEFAULT false,
    p_copy_desktop boolean DEFAULT false,
    p_copy_provider_credentials boolean DEFAULT false,
    p_replace_provider_credentials boolean DEFAULT false,
    p_origin_client_id text DEFAULT NULL
)
RETURNS TABLE (
    source_profile_id integer,
    target_profile_id integer,
    tv_status text,
    provider_credentials_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
    v_tv_status text := 'unchanged';
    v_provider_status text := 'unchanged';
    v_source_count integer := 0;
    v_target_count integer := 0;
    v_copied integer := 0;
    v_source_settings jsonb;
    v_target_settings jsonb;
    v_platform text;
    v_platforms text[] := ARRAY[]::text[];
BEGIN
    IF p_source_profile_id < 1 OR p_source_profile_id > 6
       OR p_target_profile_id < 1 OR p_target_profile_id > 6 THEN
        RAISE EXCEPTION 'Invalid profile id' USING ERRCODE = '22023';
    END IF;

    PERFORM public.sync_set_origin_client_id(p_origin_client_id);

    IF p_source_profile_id = p_target_profile_id THEN
        RETURN QUERY SELECT
            p_source_profile_id,
            p_target_profile_id,
            'unchanged'::text,
            'unchanged'::text;
        RETURN;
    END IF;

    IF COALESCE(p_copy_tv, false) THEN
        v_platforms := array_append(v_platforms, 'tv');
    END IF;
    IF COALESCE(p_copy_mobile, false) THEN
        v_platforms := array_append(v_platforms, 'mobile');
    END IF;
    IF COALESCE(p_copy_desktop, false) THEN
        v_platforms := array_append(v_platforms, 'desktop');
    END IF;

    FOREACH v_platform IN ARRAY v_platforms LOOP
        SELECT b.settings_json
        INTO v_source_settings
        FROM public.profile_settings_blobs b
        WHERE b.user_id = v_user_id
          AND b.profile_id = p_source_profile_id
          AND b.platform = v_platform;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        SELECT b.settings_json
        INTO v_target_settings
        FROM public.profile_settings_blobs b
        WHERE b.user_id = v_user_id
          AND b.profile_id = p_target_profile_id
          AND b.platform = v_platform;

        IF FOUND AND v_target_settings = v_source_settings THEN
            CONTINUE;
        END IF;

        INSERT INTO public.profile_settings_blobs (
            user_id, profile_id, platform, settings_json, updated_at
        )
        VALUES (
            v_user_id, p_target_profile_id, v_platform, v_source_settings, now()
        )
        ON CONFLICT (user_id, profile_id, platform) DO UPDATE
        SET settings_json = EXCLUDED.settings_json,
            updated_at = now();

        IF v_platform = 'tv' THEN
            v_tv_status := 'copied';
        END IF;
    END LOOP;

    IF COALESCE(p_copy_provider_credentials, false) THEN
        SELECT count(*)
        INTO v_source_count
        FROM public.provider_credentials c
        WHERE c.user_id = v_user_id
          AND c.profile_id = p_source_profile_id;

        IF v_source_count = 0 THEN
            v_provider_status := 'source_missing';
        ELSIF COALESCE(p_replace_provider_credentials, false) THEN
            DELETE FROM public.provider_credentials c
            WHERE c.user_id = v_user_id
              AND c.profile_id = p_target_profile_id;

            INSERT INTO public.provider_credentials (
                user_id, profile_id, provider, credential_json, updated_at
            )
            SELECT
                v_user_id,
                p_target_profile_id,
                c.provider,
                c.credential_json,
                now()
            FROM public.provider_credentials c
            WHERE c.user_id = v_user_id
              AND c.profile_id = p_source_profile_id;

            v_provider_status := 'copied';
        ELSE
            SELECT count(*)
            INTO v_target_count
            FROM public.provider_credentials c
            WHERE c.user_id = v_user_id
              AND c.profile_id = p_target_profile_id;

            INSERT INTO public.provider_credentials (
                user_id, profile_id, provider, credential_json, updated_at
            )
            SELECT
                v_user_id,
                p_target_profile_id,
                c.provider,
                c.credential_json,
                now()
            FROM public.provider_credentials c
            WHERE c.user_id = v_user_id
              AND c.profile_id = p_source_profile_id
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.provider_credentials t
                  WHERE t.user_id = v_user_id
                    AND t.profile_id = p_target_profile_id
                    AND t.provider = c.provider
              );

            GET DIAGNOSTICS v_copied = ROW_COUNT;

            IF v_copied = 0 THEN
                v_provider_status := 'kept_existing';
            ELSIF v_copied = v_source_count THEN
                v_provider_status := 'copied';
            ELSE
                v_provider_status := 'copied_partial';
            END IF;
        END IF;
    END IF;

    IF p_copy_tv OR p_copy_mobile OR p_copy_desktop THEN
        PERFORM public.emit_sync_invalidation(
            v_user_id, p_target_profile_id, 'profile_settings',
            jsonb_build_object('source', 'sync_copy_profile_setup')
        );
    END IF;

    IF COALESCE(p_copy_provider_credentials, false) THEN
        PERFORM public.emit_sync_invalidation(
            v_user_id, p_target_profile_id, 'provider_credentials',
            jsonb_build_object('source', 'sync_copy_profile_setup')
        );
    END IF;

    RETURN QUERY SELECT
        p_source_profile_id,
        p_target_profile_id,
        v_tv_status,
        v_provider_status;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_copy_profile_setup(
    integer, integer, boolean, boolean, boolean, boolean, boolean, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_copy_profile_setup(
    integer, integer, boolean, boolean, boolean, boolean, boolean, text
) TO authenticated;

COMMENT ON FUNCTION public.sync_copy_profile_setup(
    integer, integer, boolean, boolean, boolean, boolean, boolean, text
) IS 'Copies selected settings blobs and optionally provider credentials from one profile to another.';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000016')
ON CONFLICT (version) DO NOTHING;

COMMIT;
