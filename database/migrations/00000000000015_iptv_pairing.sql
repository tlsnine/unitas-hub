BEGIN;

-- ============================================================================
-- IPTV QR/web pairing + provider-managed playlists
--
-- A signed-out TV creates a short code and keeps the device secret. The owner
-- opens the portal, enters the code, and submits a playlist row. The TV polls
-- with the secret hash and receives the payload exactly once.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.iptv_pairing_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    code_hash text NOT NULL,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'consumed', 'expired')),
    payload jsonb,
    payload_returned boolean NOT NULL DEFAULT false,
    submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    expires_at timestamp with time zone NOT NULL DEFAULT now() + interval '10 minutes',
    consumed_at timestamp with time zone
);

CREATE INDEX IF NOT EXISTS idx_iptv_pairing_sessions_expiry
    ON public.iptv_pairing_sessions (expires_at);

CREATE TABLE IF NOT EXISTS public.iptv_managed_playlists (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    profile_id integer NOT NULL CHECK (profile_id BETWEEN 1 AND 6),
    playlist_key text NOT NULL,
    provider_name text NOT NULL DEFAULT 'your provider',
    service_name text,
    support jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, profile_id, playlist_key)
);

ALTER TABLE public.iptv_pairing_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iptv_managed_playlists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS iptv_managed_playlists_owner_read ON public.iptv_managed_playlists;
CREATE POLICY iptv_managed_playlists_owner_read ON public.iptv_managed_playlists
    FOR SELECT TO authenticated
    USING (user_id = public.get_sync_owner());

REVOKE ALL ON TABLE public.iptv_pairing_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.iptv_managed_playlists FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.iptv_managed_playlists TO authenticated;

-- ----------------------------------------------------------------------------
-- Pairing RPCs
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_iptv_pairing(
    p_code text,
    p_code_hash text
)
RETURNS TABLE (
    code text,
    expires_at text,
    poll_interval_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_code text := upper(btrim(p_code));
    v_hash text := lower(btrim(p_code_hash));
    v_expires timestamptz := now() + interval '10 minutes';
BEGIN
    IF v_code IS NULL
       OR char_length(v_code) < 4
       OR char_length(v_code) > 12
       OR v_code !~ '^[A-Z0-9]+$' THEN
        RAISE EXCEPTION 'Invalid pairing code' USING ERRCODE = '22023';
    END IF;
    IF v_hash IS NULL OR v_hash !~ '^[a-f0-9]{64}$' THEN
        RAISE EXCEPTION 'Invalid pairing hash' USING ERRCODE = '22023';
    END IF;

    UPDATE public.iptv_pairing_sessions s
    SET status = 'expired'
    WHERE s.status = 'pending' AND s.expires_at <= now();

    DELETE FROM public.iptv_pairing_sessions s
    WHERE s.code = v_code
      AND (s.status = 'expired' OR s.expires_at <= now());

    INSERT INTO public.iptv_pairing_sessions (code, code_hash, status, expires_at)
    VALUES (v_code, encode(extensions.digest(v_hash, 'sha256'), 'hex'), 'pending', v_expires);

    RETURN QUERY SELECT
        v_code,
        to_char(v_expires AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        3;
END;
$$;

CREATE OR REPLACE FUNCTION public.poll_iptv_pairing(
    p_code text,
    p_code_hash text
)
RETURNS TABLE (
    status text,
    payload jsonb,
    expires_at text,
    poll_interval_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_code text := upper(btrim(p_code));
    v_hash text := lower(btrim(p_code_hash));
    v_row public.iptv_pairing_sessions%ROWTYPE;
    v_status text;
    v_payload jsonb;
BEGIN
    SELECT *
    INTO v_row
    FROM public.iptv_pairing_sessions s
    WHERE s.code = v_code
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT 'expired'::text, NULL::jsonb, NULL::text, 3;
        RETURN;
    END IF;

    IF v_row.expires_at <= now() THEN
        UPDATE public.iptv_pairing_sessions s
        SET status = 'expired'
        WHERE s.id = v_row.id;
        RETURN QUERY SELECT
            'expired'::text,
            NULL::jsonb,
            to_char(v_row.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            3;
        RETURN;
    END IF;

    IF v_row.code_hash <> encode(extensions.digest(v_hash, 'sha256'), 'hex') THEN
        RAISE EXCEPTION 'Pairing code does not match this device' USING ERRCODE = '42501';
    END IF;

    IF v_row.payload IS NOT NULL AND NOT v_row.payload_returned THEN
        v_payload := v_row.payload;
        UPDATE public.iptv_pairing_sessions s
        SET status = 'consumed',
            payload_returned = true,
            consumed_at = now()
        WHERE s.id = v_row.id;
        RETURN QUERY SELECT
            'consumed'::text,
            v_payload,
            to_char(v_row.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            3;
        RETURN;
    END IF;

    v_status := CASE WHEN v_row.payload_returned THEN 'consumed' ELSE 'pending' END;
    RETURN QUERY SELECT
        v_status,
        NULL::jsonb,
        to_char(v_row.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        3;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_iptv_pairing(
    p_code text,
    p_playlist jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
    v_code text := upper(btrim(p_code));
    v_row public.iptv_pairing_sessions%ROWTYPE;
BEGIN
    IF p_playlist IS NULL OR jsonb_typeof(p_playlist) <> 'object' THEN
        RAISE EXCEPTION 'p_playlist must be a JSON object' USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_row
    FROM public.iptv_pairing_sessions s
    WHERE s.code = v_code
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pairing code not found' USING ERRCODE = 'P0001';
    END IF;
    IF v_row.expires_at <= now() THEN
        UPDATE public.iptv_pairing_sessions s
        SET status = 'expired'
        WHERE s.id = v_row.id;
        RAISE EXCEPTION 'Pairing code expired' USING ERRCODE = 'P0001';
    END IF;
    IF v_row.payload IS NOT NULL THEN
        RAISE EXCEPTION 'Pairing code already submitted' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.iptv_pairing_sessions s
    SET payload = p_playlist,
        submitted_by = v_user_id,
        status = 'pending'
    WHERE s.id = v_row.id;

    RETURN jsonb_build_object('ok', true, 'code', v_code);
END;
$$;

REVOKE ALL ON FUNCTION public.create_iptv_pairing(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_iptv_pairing(text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.poll_iptv_pairing(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.poll_iptv_pairing(text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.submit_iptv_pairing(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_iptv_pairing(text, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- Managed playlists
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_managed_playlists(
    p_profile_id integer
)
RETURNS TABLE (
    playlist_key text,
    provider_name text,
    service_name text,
    support jsonb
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
        m.playlist_key,
        m.provider_name,
        m.service_name,
        m.support
    FROM public.iptv_managed_playlists m
    WHERE m.user_id = v_user_id
      AND m.profile_id = p_profile_id
    ORDER BY m.created_at, m.playlist_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.detach_managed_playlist(
    p_profile_id integer,
    p_playlist_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
    v_deleted integer;
BEGIN
    IF p_profile_id < 1 OR p_profile_id > 6 THEN
        RAISE EXCEPTION 'Invalid profile id' USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.iptv_managed_playlists m
    WHERE m.user_id = v_user_id
      AND m.profile_id = p_profile_id
      AND m.playlist_key = p_playlist_key;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN jsonb_build_object('detached', v_deleted > 0);
END;
$$;

REVOKE ALL ON FUNCTION public.get_managed_playlists(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_managed_playlists(integer) TO authenticated;

REVOKE ALL ON FUNCTION public.detach_managed_playlist(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.detach_managed_playlist(integer, text) TO authenticated;

COMMENT ON TABLE public.iptv_pairing_sessions IS
    'Short-lived QR/web IPTV pairing sessions. Payload is delivered once to the device holding the secret.';
COMMENT ON TABLE public.iptv_managed_playlists IS
    'Provider-managed playlist metadata. Detach removes the metadata, not the playlist.';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000015')
ON CONFLICT (version) DO NOTHING;

COMMIT;
