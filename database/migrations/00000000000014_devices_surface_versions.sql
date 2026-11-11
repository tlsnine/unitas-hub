BEGIN;

-- ============================================================================
-- Device reporting + sync surface version vector
--
-- report_device/unlink_device let a client name itself and detach a stale
-- device. sync_get_surface_versions exposes the highest invalidation id per
-- surface so a reconnecting client can catch up without replaying everything.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.sync_devices (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    client_id text NOT NULL,
    device_name text,
    platform text,
    first_seen_at timestamp with time zone NOT NULL DEFAULT now(),
    last_seen_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, client_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_devices_last_seen
    ON public.sync_devices (user_id, last_seen_at DESC);

ALTER TABLE public.sync_devices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sync_devices_owner_read ON public.sync_devices;
CREATE POLICY sync_devices_owner_read ON public.sync_devices
    FOR SELECT TO authenticated
    USING (user_id = public.get_sync_owner());

REVOKE ALL ON TABLE public.sync_devices FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sync_devices TO authenticated;

CREATE OR REPLACE FUNCTION public.report_device(
    p_client_id text,
    p_device_name text DEFAULT NULL,
    p_platform text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
    v_client_id text := NULLIF(left(btrim(p_client_id), 96), '');
BEGIN
    IF v_client_id IS NULL
       OR char_length(v_client_id) < 16
       OR v_client_id !~ '^[A-Za-z0-9_-]+$' THEN
        RAISE EXCEPTION 'Invalid client id' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.sync_devices (user_id, client_id, device_name, platform, last_seen_at)
    VALUES (
        v_user_id,
        v_client_id,
        NULLIF(left(btrim(p_device_name), 160), ''),
        NULLIF(left(btrim(p_platform), 80), ''),
        now()
    )
    ON CONFLICT (user_id, client_id) DO UPDATE
    SET device_name = COALESCE(EXCLUDED.device_name, public.sync_devices.device_name),
        platform = COALESCE(EXCLUDED.platform, public.sync_devices.platform),
        last_seen_at = now();

    PERFORM public.emit_sync_invalidation(
        v_user_id, NULL, 'devices',
        jsonb_build_object('source', 'report_device', 'client_id', v_client_id)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.unlink_device(p_client_id text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
    v_client_id text := NULLIF(left(btrim(p_client_id), 96), '');
    v_deleted integer;
BEGIN
    IF v_client_id IS NULL THEN
        RAISE EXCEPTION 'Invalid client id' USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.sync_devices
    WHERE user_id = v_user_id AND client_id = v_client_id;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    IF v_deleted > 0 THEN
        PERFORM public.emit_sync_invalidation(
            v_user_id, NULL, 'devices',
            jsonb_build_object('source', 'unlink_device', 'client_id', v_client_id)
        );
    END IF;

    RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.report_device(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_device(text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.unlink_device(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unlink_device(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- Surface version vector. Versions are invalidation ids, so they are monotonic
-- and shared by every surface that emits through emit_sync_invalidation().
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.sync_get_surface_versions(
    p_profile_id integer
)
RETURNS TABLE (
    profile_id integer,
    surface text,
    version bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
BEGIN
    IF p_profile_id < 1 OR p_profile_id > 6 THEN
        RAISE EXCEPTION 'Invalid profile id' USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT
        p_profile_id AS profile_id,
        i.surface,
        max(i.id)::bigint AS version
    FROM public.sync_invalidations i
    WHERE i.user_id = v_user_id
      AND (i.profile_id = p_profile_id OR i.profile_id IS NULL)
    GROUP BY i.surface;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_get_surface_versions(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_get_surface_versions(integer) TO authenticated;

COMMENT ON TABLE public.sync_devices IS
    'Named sync devices reported by clients. Unlink removes the row.';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000014')
ON CONFLICT (version) DO NOTHING;

COMMIT;
