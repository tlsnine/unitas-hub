BEGIN;

-- ============================================================================
-- QR sign-in: put an approvable code in the scanned link
--
-- The TV draws `web_url` from `start_tv_login_session` as a QR. That link used
-- to carry `code`, the 32-hex device secret used for polling and the token
-- exchange. It cannot be typed, and the portal's approval page only knows the
-- short `user_code` (`get_device_login_session` / `approve_device_login_session`),
-- so scanning the QR dead-ended: a pending session with `user_code = NULL`.
--
-- 011 gave `tv_login_sessions.user_code` and the device-link flow minted it; the
-- TV flow never did. This replaces `start_tv_login_session` so every session
-- gets a user_code and the link carries THAT. `code` stays the polling/exchange
-- secret and is still returned unchanged, so the pinned clients need no rebuild:
-- they poll with `code` and draw `web_url` as opaque content.
--
-- Arguments, return columns, grants and search_path are unchanged on purpose.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.start_tv_login_session(
    p_device_nonce text,
    p_redirect_base_url text,
    p_device_name text DEFAULT NULL
)
RETURNS TABLE (
    code text,
    web_url text,
    expires_at timestamptz,
    poll_interval_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_code TEXT;
    v_user_code TEXT;
    v_redirect_base_url TEXT;
    v_device_name TEXT;
    v_expires TIMESTAMPTZ;
    v_created BOOLEAN := false;
    v_attempt INTEGER;
BEGIN
    IF p_device_nonce IS NULL OR length(trim(p_device_nonce)) < 12 THEN
        RAISE EXCEPTION 'Invalid device nonce';
    END IF;

    v_redirect_base_url := rtrim(trim(coalesce(p_redirect_base_url, '')), '/');
    IF (
        v_redirect_base_url = ''
        OR (
            left(lower(v_redirect_base_url), 8) <> 'https://'
            AND left(lower(v_redirect_base_url), 7) <> 'http://'
        )
        OR position('/tv-login' IN lower(v_redirect_base_url)) = 0
        OR position('?' IN v_redirect_base_url) > 0
        OR position('#' IN v_redirect_base_url) > 0
    ) THEN
        RAISE EXCEPTION 'Invalid TV login redirect base URL';
    END IF;

    v_device_name := left(nullif(trim(p_device_name), ''), 120);

    PERFORM public.expire_old_tv_login_sessions();

    IF (
        SELECT count(*)
        FROM public.tv_login_sessions
        WHERE created_at >= NOW() - INTERVAL '1 minute'
    ) > 200 THEN
        RAISE EXCEPTION 'Rate limit exceeded';
    END IF;

    v_expires := NOW() + INTERVAL '5 minutes';

    -- Pending user codes are unique (011), so a collision retries rather than
    -- failing the sign-in the way a bare INSERT would.
    FOR v_attempt IN 1..10 LOOP
        v_code := public.random_tv_login_code();
        v_user_code := public.random_device_login_user_code();

        BEGIN
            INSERT INTO public.tv_login_sessions (
                code,
                user_code,
                device_nonce,
                device_name,
                device_type,
                status,
                expires_at,
                poll_interval_seconds
            )
            VALUES (
                v_code,
                v_user_code,
                trim(p_device_nonce),
                v_device_name,
                'tv',
                'pending',
                v_expires,
                3
            );

            v_created := true;
        EXCEPTION
            WHEN unique_violation THEN
                v_created := false;
        END;

        EXIT WHEN v_created;
    END LOOP;

    IF NOT v_created THEN
        RAISE EXCEPTION 'Unable to create a unique TV login code';
    END IF;

    RETURN QUERY
    SELECT
        v_code,
        v_redirect_base_url || '?code=' || v_user_code,
        v_expires,
        3;
END;
$$;

COMMENT ON FUNCTION public.start_tv_login_session(text, text, text) IS
    'Starts a TV sign-in. `code` is the polling/exchange secret; `web_url` carries the short user_code the portal approves.';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000023')
ON CONFLICT (version) DO NOTHING;

COMMIT;
