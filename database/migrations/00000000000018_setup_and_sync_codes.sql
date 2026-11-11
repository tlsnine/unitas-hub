BEGIN;

-- ============================================================================
-- Provider setup codes, account sync codes, and linked devices
--
-- The clients already call this surface (contracts/client-rpcs.json, domain
-- `iptv-setup-codes`). Two independent flows share this migration because both
-- hand an account's data to another device:
--
--   1. Account sync codes (TV "Sync Code"): a signed-in owner mints a
--      PIN-protected code; a second device claims it and is *linked*, so
--      get_sync_owner() resolves that device to the owner's data. No second
--      account, no password sharing.
--
--   2. Provider setup codes: a provider sells a package; the customer types
--      the 12-character code. Signed in, `redeem_setup` installs the
--      playlists into a profile. Signed out, `device_redeem_setup` installs
--      them on the device with a claim token whose hash the server keeps, and
--      `claim_device_setup` later moves them into a real account.
--
-- Secrets:
--   * A sync code's PIN is stored as a bcrypt hash (pgcrypto), never plaintext.
--     Ten wrong PINs retire the code.
--   * A setup code is stored as sha256 only; the plaintext never touches the
--     database, and `preview_setup` returns names only (no credentials, no
--     addresses) exactly like the web route it replaces.
--   * The device claim token is stored as sha256 only.
--   * Playlist credentials live where they already lived: iptv_playlists,
--     readable by the owning account and by nobody else.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Part 1: Linked devices
--
-- A linked device keeps its own auth session but reads and writes the owner's
-- data. get_sync_owner() is the single place that resolves this, so every
-- existing sync surface follows without a change.
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.linked_devices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    device_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    device_name text,
    platform text,
    linked_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT linked_devices_not_self CHECK (owner_id <> device_user_id),
    CONSTRAINT linked_devices_device_unique UNIQUE (device_user_id)
);

CREATE INDEX IF NOT EXISTS idx_linked_devices_owner
    ON public.linked_devices (owner_id, linked_at DESC);

ALTER TABLE public.linked_devices ENABLE ROW LEVEL SECURITY;

-- The owning account lists its linked devices; a device sees its own link.
DROP POLICY IF EXISTS linked_devices_read ON public.linked_devices;
CREATE POLICY linked_devices_read ON public.linked_devices
    FOR SELECT TO authenticated
    USING (owner_id = auth.uid() OR device_user_id = auth.uid());

REVOKE ALL ON TABLE public.linked_devices FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.linked_devices TO authenticated;

-- Resolve a user id to the account whose data it may use. NULL in, NULL out:
-- RLS policies call this for requests with no session and must not raise.
CREATE OR REPLACE FUNCTION public.sync_effective_owner(p_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
    SELECT COALESCE(
        (
            SELECT d.owner_id
            FROM public.linked_devices d
            WHERE d.device_user_id = p_user_id
        ),
        p_user_id
    );
$$;

REVOKE ALL ON FUNCTION public.sync_effective_owner(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_sync_owner()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_uid uuid;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '28000',
            MESSAGE = 'Unauthorized: valid session required for sync.';
    END IF;

    RETURN public.sync_effective_owner(v_uid);
END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_user_data(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
    SELECT COALESCE(public.sync_effective_owner(auth.uid()) = p_user_id, false);
$$;

-- ----------------------------------------------------------------------------
-- Part 2: Account sync codes
--
-- One active code per account. The code is shown once by generate/get (both
-- require the PIN), and looks like XXXX-XXXX-XXXX-XXXX-XXXX on the TV. It is
-- useless without the PIN, and the PIN is throttled.
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.sync_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    code text NOT NULL,
    code_hash text NOT NULL UNIQUE,
    pin_hash text NOT NULL,
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'claimed', 'expired', 'revoked')),
    failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    claimed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    claimed_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    expires_at timestamp with time zone NOT NULL
);

-- At most one live code per owner: generating again retires the previous one.
CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_codes_one_active_per_owner
    ON public.sync_codes (owner_id)
    WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_sync_codes_expiry
    ON public.sync_codes (expires_at);

ALTER TABLE public.sync_codes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.sync_codes FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.generate_sync_code(p_pin text)
RETURNS TABLE (code text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_owner uuid := public.get_sync_owner();
    v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    v_code text;
    v_pin text := btrim(COALESCE(p_pin, ''));
    v_expires timestamp with time zone := now() + interval '30 minutes';
    v_attempt integer := 0;
BEGIN
    IF char_length(v_pin) < 4 OR char_length(v_pin) > 8 THEN
        RAISE EXCEPTION 'Invalid sync code pin' USING ERRCODE = '22023';
    END IF;
    IF v_pin ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION 'Invalid sync code pin' USING ERRCODE = '22023';
    END IF;

    -- A new code retires the previous one: only one can be live.
    UPDATE public.sync_codes c
    SET status = 'revoked'
    WHERE c.owner_id = v_owner AND c.status = 'active';

    LOOP
        v_attempt := v_attempt + 1;
        v_code := (
            SELECT string_agg(substr(v_alphabet, 1 + floor(random() * char_length(v_alphabet))::integer, 1), '')
            FROM generate_series(1, 20)
        );

        BEGIN
            INSERT INTO public.sync_codes (owner_id, code, code_hash, pin_hash, expires_at)
            VALUES (
                v_owner,
                v_code,
                encode(extensions.digest(v_code, 'sha256'), 'hex'),
                extensions.crypt(v_pin, extensions.gen_salt('bf', 8)),
                v_expires
            );
            EXIT;
        EXCEPTION WHEN unique_violation THEN
            IF v_attempt >= 5 THEN
                RAISE;
            END IF;
        END;
    END LOOP;

    RETURN QUERY SELECT
        upper(regexp_replace(v_code, '(.{4})(.{4})(.{4})(.{4})(.{4})', '\1-\2-\3-\4-\5'));
END;
$$;

CREATE OR REPLACE FUNCTION public.get_sync_code(p_pin text)
RETURNS TABLE (code text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_owner uuid := public.get_sync_owner();
    v_pin text := btrim(COALESCE(p_pin, ''));
    v_row public.sync_codes%ROWTYPE;
BEGIN
    SELECT * INTO v_row
    FROM public.sync_codes c
    WHERE c.owner_id = v_owner AND c.status = 'active'
    ORDER BY c.created_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No sync code' USING ERRCODE = 'P0001';
    END IF;

    IF v_row.expires_at <= now() THEN
        UPDATE public.sync_codes c SET status = 'expired' WHERE c.id = v_row.id;
        RAISE EXCEPTION 'Sync code has expired' USING ERRCODE = 'P0001';
    END IF;

    IF extensions.crypt(v_pin, v_row.pin_hash) IS DISTINCT FROM v_row.pin_hash THEN
        RAISE EXCEPTION 'Invalid sync code pin' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY SELECT
        upper(regexp_replace(v_row.code, '(.{4})(.{4})(.{4})(.{4})(.{4})', '\1-\2-\3-\4-\5'));
END;
$$;

-- The linking device calls this with its OWN session. It must not resolve to
-- the owner yet, so it reads auth.uid() directly rather than get_sync_owner().
CREATE OR REPLACE FUNCTION public.claim_sync_code(
    p_code text,
    p_pin text,
    p_device_name text DEFAULT NULL
)
RETURNS TABLE (
    result_owner_id uuid,
    success boolean,
    message text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_code text := upper(btrim(COALESCE(p_code, '')));
    v_pin text := btrim(COALESCE(p_pin, ''));
    v_row public.sync_codes%ROWTYPE;
    v_existing public.linked_devices%ROWTYPE;
    v_max_attempts constant integer := 10;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: valid session required for sync.' USING ERRCODE = '28000';
    END IF;

    v_code := regexp_replace(v_code, '[-[:space:]]', '', 'g');
    IF v_code !~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12,20}$' THEN
        RETURN QUERY SELECT NULL::uuid, false, 'Sync code not found';
        RETURN;
    END IF;

    SELECT * INTO v_row
    FROM public.sync_codes c
    WHERE c.code_hash = encode(extensions.digest(v_code, 'sha256'), 'hex')
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT NULL::uuid, false, 'Sync code not found';
        RETURN;
    END IF;

    IF v_row.status = 'expired' OR (v_row.status = 'active' AND v_row.expires_at <= now()) THEN
        UPDATE public.sync_codes c SET status = 'expired' WHERE c.id = v_row.id AND c.status = 'active';
        RETURN QUERY SELECT NULL::uuid, false, 'Sync code has expired';
        RETURN;
    END IF;

    IF v_row.status = 'revoked' THEN
        RETURN QUERY SELECT NULL::uuid, false, 'Sync code not found';
        RETURN;
    END IF;

    -- Already linked to this very account: idempotent success, nothing to do.
    IF v_row.status = 'claimed' AND v_row.claimed_by = v_uid THEN
        RETURN QUERY SELECT v_row.owner_id, true, 'Device already linked';
        RETURN;
    END IF;

    IF v_row.status <> 'active' THEN
        RETURN QUERY SELECT NULL::uuid, false, 'Sync code has already been used';
        RETURN;
    END IF;

    IF v_row.owner_id = v_uid THEN
        RETURN QUERY SELECT NULL::uuid, false, 'This device already owns the account';
        RETURN;
    END IF;

    IF extensions.crypt(v_pin, v_row.pin_hash) IS DISTINCT FROM v_row.pin_hash THEN
        UPDATE public.sync_codes c
        SET failed_attempts = c.failed_attempts + 1,
            status = CASE WHEN c.failed_attempts + 1 >= v_max_attempts THEN 'revoked' ELSE c.status END
        WHERE c.id = v_row.id;
        RETURN QUERY SELECT NULL::uuid, false, 'Invalid sync code';
        RETURN;
    END IF;

    SELECT * INTO v_existing
    FROM public.linked_devices d
    WHERE d.device_user_id = v_uid;

    IF FOUND THEN
        IF v_existing.owner_id = v_row.owner_id THEN
            UPDATE public.sync_codes c
            SET status = 'claimed', claimed_by = v_uid, claimed_at = now()
            WHERE c.id = v_row.id;
            RETURN QUERY SELECT v_row.owner_id, true, 'Device already linked';
            RETURN;
        END IF;
        RETURN QUERY SELECT NULL::uuid, false, 'This device is already linked to another account';
        RETURN;
    END IF;

    -- No chains: an account that is itself a linked device cannot hand out a code.
    IF EXISTS (
        SELECT 1 FROM public.linked_devices d WHERE d.device_user_id = v_row.owner_id
    ) THEN
        RETURN QUERY SELECT NULL::uuid, false, 'Sync code not found';
        RETURN;
    END IF;

    INSERT INTO public.linked_devices (owner_id, device_user_id, device_name, platform)
    VALUES (
        v_row.owner_id,
        v_uid,
        NULLIF(left(btrim(COALESCE(p_device_name, '')), 160), ''),
        'tv'
    )
    ON CONFLICT (device_user_id) DO UPDATE
    SET owner_id = EXCLUDED.owner_id,
        device_name = COALESCE(EXCLUDED.device_name, public.linked_devices.device_name),
        linked_at = now();

    UPDATE public.sync_codes c
    SET status = 'claimed',
        claimed_by = v_uid,
        claimed_at = now()
    WHERE c.id = v_row.id;

    RETURN QUERY SELECT v_row.owner_id, true, 'Device linked';
END;
$$;

-- TV: unlink_device(p_device_user_id). The 014 overload takes a sync client id,
-- so this is a second signature on the same name, resolved by argument name.
CREATE OR REPLACE FUNCTION public.unlink_device(p_device_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_owner uuid := public.get_sync_owner();
    v_deleted integer;
BEGIN
    IF p_device_user_id = v_owner THEN
        RETURN false;
    END IF;

    DELETE FROM public.linked_devices d
    WHERE d.owner_id = v_owner AND d.device_user_id = p_device_user_id;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_code_features_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
    SELECT COALESCE(
        (
            SELECT lower(value) IN ('1', 'true', 'on', 'yes')
            FROM nuvio_private.instance_settings
            WHERE key = 'sync_code_features_enabled'
        ),
        true
    );
$$;

-- Newer client builds name the pair sync_code_*; both spellings are the same
-- flow, so the older RPCs are the implementation and these delegate.
CREATE OR REPLACE FUNCTION public.sync_code_generate(p_pin text)
RETURNS TABLE (code text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
    SELECT * FROM public.generate_sync_code(p_pin);
$$;

CREATE OR REPLACE FUNCTION public.sync_code_claim(
    p_code text,
    p_pin text,
    p_device_name text DEFAULT NULL
)
RETURNS TABLE (
    result_owner_id uuid,
    success boolean,
    message text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
    SELECT * FROM public.claim_sync_code(p_code, p_pin, p_device_name);
$$;

REVOKE ALL ON FUNCTION public.generate_sync_code(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_sync_code(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_sync_code(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sync_code_generate(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sync_code_claim(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unlink_device(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sync_code_features_enabled() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.generate_sync_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_sync_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_sync_code(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_code_generate(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_code_claim(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unlink_device(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_code_features_enabled() TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- Part 3: Provider setup codes
--
-- Catalog (providers -> packages -> playlists) is operator data: no client
-- writes it, no RLS policy exposes it. Clients only ever see the four RPCs
-- below.
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.iptv_providers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE,
    name text NOT NULL,
    support jsonb NOT NULL DEFAULT '{}'::jsonb,
    active boolean NOT NULL DEFAULT true,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.iptv_provider_packages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id uuid NOT NULL REFERENCES public.iptv_providers(id) ON DELETE CASCADE,
    name text NOT NULL,
    addons jsonb NOT NULL DEFAULT '[]'::jsonb,
    active boolean NOT NULL DEFAULT true,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT iptv_provider_packages_name_key UNIQUE (provider_id, name)
);

CREATE TABLE IF NOT EXISTS public.iptv_provider_playlists (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id uuid NOT NULL REFERENCES public.iptv_provider_packages(id) ON DELETE CASCADE,
    playlist_key text NOT NULL,
    name text,
    source_type text NOT NULL DEFAULT 'xtream'
        CHECK (source_type IN ('xtream', 'm3u_url', 'm3u_file', 'stalker')),
    base_url text,
    username text,
    password text,
    epg_url text,
    dns_provider text NOT NULL DEFAULT 'system',
    auto_refresh_hours integer NOT NULL DEFAULT 24 CHECK (auto_refresh_hours >= 0),
    content_types jsonb NOT NULL DEFAULT '["live","movies","series"]'::jsonb,
    url text,
    user_agent text,
    portal_url text,
    mac_address text,
    stalker_username text,
    stalker_password text,
    backup_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT iptv_provider_playlists_key UNIQUE (package_id, playlist_key)
);

CREATE INDEX IF NOT EXISTS idx_iptv_provider_playlists_order
    ON public.iptv_provider_playlists (package_id, sort_order, playlist_key);

CREATE TABLE IF NOT EXISTS public.iptv_setup_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code_hash text NOT NULL UNIQUE,
    package_id uuid NOT NULL REFERENCES public.iptv_provider_packages(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'redeemed', 'revoked', 'expired')),
    redemption_limit integer NOT NULL DEFAULT 1 CHECK (redemption_limit >= 1),
    redemption_count integer NOT NULL DEFAULT 0 CHECK (redemption_count >= 0),
    expires_at timestamp with time zone NOT NULL DEFAULT now() + interval '30 days',
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_iptv_setup_codes_package
    ON public.iptv_setup_codes (package_id, status);

CREATE TABLE IF NOT EXISTS public.iptv_setup_redemptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    setup_code_id uuid NOT NULL REFERENCES public.iptv_setup_codes(id) ON DELETE CASCADE,
    -- Exactly one of the two flows owns a row: an account redeem, or a device
    -- redeem identified by the sha256 of its claim token.
    user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
    profile_id integer CHECK (profile_id BETWEEN 1 AND 6),
    claim_hash text,
    status text NOT NULL DEFAULT 'redeemed'
        CHECK (status IN ('redeemed', 'delivered', 'claimed')),
    payload jsonb,
    result jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    -- A device row keeps its claim_hash after it is claimed, so a retried
    -- claim with the same token still finds it and reads "already claimed".
    CONSTRAINT iptv_setup_redemptions_owner_check CHECK (
        user_id IS NOT NULL OR claim_hash IS NOT NULL
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_iptv_setup_redemptions_account
    ON public.iptv_setup_redemptions (setup_code_id, user_id)
    WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_iptv_setup_redemptions_claim
    ON public.iptv_setup_redemptions (claim_hash)
    WHERE claim_hash IS NOT NULL;

ALTER TABLE public.iptv_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iptv_provider_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iptv_provider_playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iptv_setup_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iptv_setup_redemptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.iptv_providers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.iptv_provider_packages FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.iptv_provider_playlists FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.iptv_setup_codes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.iptv_setup_redemptions FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.iptv_providers IS
    'Provider catalog. Operator-managed; no client RLS grants.';
COMMENT ON TABLE public.iptv_setup_codes IS
    'sha256 of a provider setup code. Plaintext codes are never stored.';
COMMENT ON TABLE public.iptv_setup_redemptions IS
    'One row per account or device that used a setup code; result/payload make repeat calls idempotent.';

-- ----------------------------------------------------------------------------
-- Setup code helpers
-- ----------------------------------------------------------------------------

-- The 12 characters the clients normalize to: uppercase, no dashes or spaces,
-- optional TUV prefix, alphabet ABCDEFGHJKMNPQRSTUVWXYZ23456789.
CREATE OR REPLACE FUNCTION public.iptv_setup_normalize_code(p_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
    WITH squashed AS (
        SELECT upper(regexp_replace(COALESCE(p_code, ''), '[-[:space:]]', '', 'g')) AS s
    ), stripped AS (
        SELECT CASE
            WHEN char_length(s) = 15 AND left(s, 3) = 'TUV' THEN substr(s, 4)
            ELSE s
        END AS s
        FROM squashed
    )
    SELECT CASE
        WHEN s ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$' THEN s
        ELSE NULL
    END
    FROM stripped;
$$;

-- Reject addresses a server-side fetch must never follow: non-HTTP schemes,
-- credential-bearing URLs, single-label hosts and private, loopback, CGNAT,
-- link-local or metadata targets. The egress proxy is the second line of
-- defense; this stops the obvious ones before a row is ever stored.
CREATE OR REPLACE FUNCTION public.iptv_setup_url_is_safe(p_url text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_url text := btrim(COALESCE(p_url, ''));
    v_rest text;
    v_host text;
    v_octet integer[];
BEGIN
    IF v_url = '' OR v_url !~* '^https?://' THEN
        RETURN false;
    END IF;

    v_rest := substring(v_url FROM '^[a-zA-Z]+://(.*)$');

    -- userinfo (user:pass@host) is never legitimate in a provider address
    IF position('@' IN split_part(v_rest, '/', 1)) > 0 THEN
        RETURN false;
    END IF;

    v_host := lower(split_part(v_rest, '/', 1));
    v_host := split_part(v_host, '?', 1);
    v_host := split_part(v_host, '#', 1);
    v_host := regexp_replace(v_host, ':[0-9]+$', '');
    v_host := regexp_replace(v_host, '^\[|\]$', '', 'g');

    IF v_host = '' OR v_host = 'localhost' THEN
        RETURN false;
    END IF;

    IF v_host IN ('metadata.google.internal', 'metadata.goog', 'instance-data') THEN
        RETURN false;
    END IF;

    -- IPv4 literal: check the private/special ranges explicitly.
    IF v_host ~ '^[0-9]{1,3}(\.[0-9]{1,3}){3}$' THEN
        v_octet := string_to_array(v_host, '.')::integer[];
        IF v_octet[1] = 0
           OR v_octet[1] = 10
           OR v_octet[1] = 127
           OR (v_octet[1] = 169 AND v_octet[2] = 254)
           OR (v_octet[1] = 172 AND v_octet[2] BETWEEN 16 AND 31)
           OR (v_octet[1] = 192 AND v_octet[2] = 168)
           OR (v_octet[1] = 100 AND v_octet[2] BETWEEN 64 AND 127)
           OR (v_octet[1] = 198 AND v_octet[2] BETWEEN 18 AND 19)
           OR v_octet[1] >= 224 THEN
            RETURN false;
        END IF;
        RETURN true;
    END IF;

    -- IPv6 literal: reject loopback, unique-local and link-local.
    IF v_host ~ '^[0-9a-f:]+$' AND position(':' IN v_host) > 0 THEN
        IF v_host = '::1' OR v_host = '::'
           OR v_host ~ '^f[cd]' OR v_host ~ '^fe[89ab]' THEN
            RETURN false;
        END IF;
        RETURN true;
    END IF;

    -- A public hostname needs a dot and a plausible last label.
    RETURN v_host ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$';
END;
$$;

-- Per-playlist verdict for one package row: 'added' when the provider has
-- filled the login and the address is usable, else 'skipped' with a reason the
-- clients already read (missing_login / invalid_url / invalid_service).
CREATE OR REPLACE FUNCTION public.iptv_setup_playlist_verdict(p_item jsonb)
RETURNS TABLE (action text, reason text)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_source text := COALESCE(NULLIF(p_item->>'source_type', ''), 'xtream');
    v_base text := NULLIF(btrim(COALESCE(p_item->>'base_url', '')), '');
    v_url text := NULLIF(btrim(COALESCE(p_item->>'url', '')), '');
    v_portal text := NULLIF(btrim(COALESCE(p_item->>'portal_url', '')), '');
    v_user text := NULLIF(btrim(COALESCE(p_item->>'username', '')), '');
    v_password text := NULLIF(p_item->>'password', '');
    v_mac text := NULLIF(btrim(COALESCE(p_item->>'mac_address', '')), '');
    v_stalker_user text := NULLIF(btrim(COALESCE(p_item->>'stalker_username', '')), '');
    v_ready boolean;
BEGIN
    IF v_source NOT IN ('xtream', 'm3u_url', 'm3u_file', 'stalker') THEN
        RETURN QUERY SELECT 'skipped'::text, 'invalid_service'::text;
        RETURN;
    END IF;

    v_ready := CASE v_source
        WHEN 'xtream' THEN v_base IS NOT NULL AND v_user IS NOT NULL AND v_password IS NOT NULL
        WHEN 'm3u_url' THEN v_url IS NOT NULL
        WHEN 'm3u_file' THEN v_url IS NOT NULL
        WHEN 'stalker' THEN v_portal IS NOT NULL AND (v_mac IS NOT NULL OR v_stalker_user IS NOT NULL)
    END;

    IF v_ready IS NOT TRUE THEN
        RETURN QUERY SELECT 'skipped'::text, 'missing_login'::text;
        RETURN;
    END IF;

    IF NOT public.iptv_setup_url_is_safe(
        CASE v_source
            WHEN 'm3u_url' THEN v_url
            WHEN 'm3u_file' THEN v_url
            WHEN 'stalker' THEN v_portal
            ELSE v_base
        END
    ) THEN
        RETURN QUERY SELECT 'skipped'::text, 'invalid_url'::text;
        RETURN;
    END IF;

    RETURN QUERY SELECT 'added'::text, NULL::text;
END;
$$;

-- ----------------------------------------------------------------------------
-- Install one package payload into a profile. Shared by redeem_setup and
-- claim_device_setup so both flows behave identically, and returns the counts
-- the redeem body is built from.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.iptv_install_setup_payload(
    p_user_id uuid,
    p_profile_id integer,
    p_provider_name text,
    p_service_name text,
    p_support jsonb,
    p_playlists jsonb,
    p_addons jsonb,
    p_skip_addons boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_item jsonb;
    v_ord bigint;
    v_key text;
    v_source text;
    v_verdict record;
    v_action text;
    v_reason text;
    v_existing uuid;
    v_rows jsonb := '[]'::jsonb;
    v_added integer := 0;
    v_updated integer := 0;
    v_unchanged integer := 0;
    v_addons_added integer := 0;
    v_addons_skipped integer := 0;
    v_addon jsonb;
    v_addon_url text;
    v_sort integer;
    v_changed boolean := false;
BEGIN
    FOR v_item, v_ord IN
        SELECT e, ord
        FROM jsonb_array_elements(COALESCE(p_playlists, '[]'::jsonb)) WITH ORDINALITY AS t(e, ord)
    LOOP
        v_key := NULLIF(btrim(COALESCE(v_item->>'playlist_key', '')), '');
        v_source := COALESCE(NULLIF(v_item->>'source_type', ''), 'xtream');

        IF v_key IS NULL THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_verdict FROM public.iptv_setup_playlist_verdict(v_item);
        v_action := v_verdict.action;
        v_reason := v_verdict.reason;

        IF v_action = 'added' THEN
            SELECT p.id INTO v_existing
            FROM public.iptv_playlists p
            WHERE p.user_id = p_user_id
              AND p.profile_id = p_profile_id
              AND p.playlist_key = v_key;

            IF v_existing IS NULL THEN
                SELECT COALESCE(max(p.sort_order), -1) + 1 INTO v_sort
                FROM public.iptv_playlists p
                WHERE p.user_id = p_user_id AND p.profile_id = p_profile_id;

                INSERT INTO public.iptv_playlists (
                    user_id, profile_id, playlist_key, backup_urls, source_type, name,
                    enabled, sort_order, base_url, username, password, epg_url,
                    dns_provider, auto_refresh_hours, content_types, url, user_agent,
                    portal_url, mac_address, stalker_username, stalker_password
                )
                VALUES (
                    p_user_id,
                    p_profile_id,
                    v_key,
                    COALESCE(v_item->'backup_urls', '[]'::jsonb),
                    v_source,
                    NULLIF(btrim(COALESCE(v_item->>'name', '')), ''),
                    true,
                    v_sort,
                    NULLIF(btrim(COALESCE(v_item->>'base_url', '')), ''),
                    NULLIF(btrim(COALESCE(v_item->>'username', '')), ''),
                    NULLIF(v_item->>'password', ''),
                    NULLIF(btrim(COALESCE(v_item->>'epg_url', '')), ''),
                    COALESCE(NULLIF(v_item->>'dns_provider', ''), 'system'),
                    COALESCE((v_item->>'auto_refresh_hours')::integer, 24),
                    COALESCE(v_item->'content_types', '["live","movies","series"]'::jsonb),
                    NULLIF(btrim(COALESCE(v_item->>'url', '')), ''),
                    NULLIF(btrim(COALESCE(v_item->>'user_agent', '')), ''),
                    NULLIF(btrim(COALESCE(v_item->>'portal_url', '')), ''),
                    NULLIF(btrim(COALESCE(v_item->>'mac_address', '')), ''),
                    NULLIF(btrim(COALESCE(v_item->>'stalker_username', '')), ''),
                    NULLIF(v_item->>'stalker_password', '')
                );

                v_added := v_added + 1;
                v_changed := true;
                v_action := 'added';
            ELSE
                -- The provider owns these fields; anything else (enabled,
                -- sort order, overlays) belongs to the person.
                IF EXISTS (
                    SELECT 1
                    FROM public.iptv_playlists p
                    WHERE p.id = v_existing
                      AND p.source_type IS NOT DISTINCT FROM v_source
                      AND p.base_url IS NOT DISTINCT FROM NULLIF(btrim(COALESCE(v_item->>'base_url', '')), '')
                      AND p.username IS NOT DISTINCT FROM NULLIF(btrim(COALESCE(v_item->>'username', '')), '')
                      AND p.password IS NOT DISTINCT FROM NULLIF(v_item->>'password', '')
                      AND p.url IS NOT DISTINCT FROM NULLIF(btrim(COALESCE(v_item->>'url', '')), '')
                      AND p.portal_url IS NOT DISTINCT FROM NULLIF(btrim(COALESCE(v_item->>'portal_url', '')), '')
                      AND p.mac_address IS NOT DISTINCT FROM NULLIF(btrim(COALESCE(v_item->>'mac_address', '')), '')
                      AND p.stalker_username IS NOT DISTINCT FROM NULLIF(btrim(COALESCE(v_item->>'stalker_username', '')), '')
                      AND p.stalker_password IS NOT DISTINCT FROM NULLIF(v_item->>'stalker_password', '')
                      AND p.epg_url IS NOT DISTINCT FROM NULLIF(btrim(COALESCE(v_item->>'epg_url', '')), '')
                      AND p.backup_urls IS NOT DISTINCT FROM COALESCE(v_item->'backup_urls', '[]'::jsonb)
                ) THEN
                    v_unchanged := v_unchanged + 1;
                    v_action := 'unchanged';
                ELSE
                    UPDATE public.iptv_playlists p
                    SET source_type = v_source,
                        base_url = NULLIF(btrim(COALESCE(v_item->>'base_url', '')), ''),
                        username = NULLIF(btrim(COALESCE(v_item->>'username', '')), ''),
                        password = NULLIF(v_item->>'password', ''),
                        url = NULLIF(btrim(COALESCE(v_item->>'url', '')), ''),
                        portal_url = NULLIF(btrim(COALESCE(v_item->>'portal_url', '')), ''),
                        mac_address = NULLIF(btrim(COALESCE(v_item->>'mac_address', '')), ''),
                        stalker_username = NULLIF(btrim(COALESCE(v_item->>'stalker_username', '')), ''),
                        stalker_password = NULLIF(v_item->>'stalker_password', ''),
                        epg_url = NULLIF(btrim(COALESCE(v_item->>'epg_url', '')), ''),
                        backup_urls = COALESCE(v_item->'backup_urls', '[]'::jsonb),
                        updated_at = now()
                    WHERE p.id = v_existing;

                    v_updated := v_updated + 1;
                    v_changed := true;
                    v_action := 'updated';
                END IF;
            END IF;

            INSERT INTO public.iptv_managed_playlists (
                user_id, profile_id, playlist_key, provider_name, service_name, support
            )
            VALUES (
                p_user_id,
                p_profile_id,
                v_key,
                COALESCE(NULLIF(btrim(p_provider_name), ''), 'your provider'),
                NULLIF(btrim(COALESCE(p_service_name, '')), ''),
                COALESCE(p_support, '{}'::jsonb)
            )
            ON CONFLICT (user_id, profile_id, playlist_key) DO UPDATE
            SET provider_name = EXCLUDED.provider_name,
                service_name = EXCLUDED.service_name,
                support = EXCLUDED.support,
                updated_at = now();
        END IF;

        v_rows := v_rows || jsonb_build_object(
            'playlist_key', v_key,
            'name', COALESCE(NULLIF(btrim(COALESCE(v_item->>'name', '')), ''), v_key),
            'action', v_action,
            'reason', v_reason
        );
    END LOOP;

    IF COALESCE(p_skip_addons, false) THEN
        v_addons_skipped := jsonb_array_length(COALESCE(p_addons, '[]'::jsonb));
    ELSE
        FOR v_addon IN SELECT e FROM jsonb_array_elements(COALESCE(p_addons, '[]'::jsonb)) AS t(e)
        LOOP
            v_addon_url := NULLIF(btrim(COALESCE(v_addon->>'url', '')), '');
            CONTINUE WHEN v_addon_url IS NULL OR NOT public.iptv_setup_url_is_safe(v_addon_url);

            IF NOT EXISTS (
                SELECT 1 FROM public.addons a
                WHERE a.user_id = p_user_id
                  AND a.profile_id = p_profile_id
                  AND md5(a.url) = md5(v_addon_url)
            ) THEN
                SELECT COALESCE(max(a.sort_order), -1) + 1 INTO v_sort
                FROM public.addons a
                WHERE a.user_id = p_user_id AND a.profile_id = p_profile_id;

                INSERT INTO public.addons (user_id, profile_id, url, name, enabled, sort_order)
                VALUES (
                    p_user_id,
                    p_profile_id,
                    v_addon_url,
                    NULLIF(btrim(COALESCE(v_addon->>'name', '')), ''),
                    true,
                    v_sort
                );

                v_addons_added := v_addons_added + 1;
                v_changed := true;
            END IF;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'added', v_added,
        'updated', v_updated,
        'unchanged', v_unchanged,
        'added_addons', v_addons_added,
        'skipped_addons', v_addons_skipped,
        'playlists', v_rows,
        'changed', v_changed
    );
END;
$$;

REVOKE ALL ON FUNCTION public.iptv_setup_normalize_code(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.iptv_setup_url_is_safe(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.iptv_setup_playlist_verdict(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.iptv_install_setup_payload(uuid, integer, text, text, jsonb, jsonb, jsonb, boolean)
    FROM PUBLIC, anon, authenticated;

-- The package payload in the shape both flows carry.
CREATE OR REPLACE FUNCTION public.iptv_setup_package_payload(p_package_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'playlist_key', pl.playlist_key,
                'name', pl.name,
                'source_type', pl.source_type,
                'base_url', pl.base_url,
                'username', pl.username,
                'password', pl.password,
                'epg_url', pl.epg_url,
                'dns_provider', pl.dns_provider,
                'auto_refresh_hours', pl.auto_refresh_hours,
                'content_types', pl.content_types,
                'url', pl.url,
                'user_agent', pl.user_agent,
                'portal_url', pl.portal_url,
                'mac_address', pl.mac_address,
                'stalker_username', pl.stalker_username,
                'stalker_password', pl.stalker_password,
                'backup_urls', pl.backup_urls
            )
            ORDER BY pl.sort_order, pl.playlist_key
        ),
        '[]'::jsonb
    )
    FROM public.iptv_provider_playlists pl
    WHERE pl.package_id = p_package_id;
$$;

REVOKE ALL ON FUNCTION public.iptv_setup_package_payload(uuid) FROM PUBLIC, anon, authenticated;

-- Resolve a code into (code row, package, provider), raising the stable error
-- codes the clients map: not_found / expired / revoked / already_used /
-- suspended / unavailable. Locked so two redemptions cannot race the counter.
CREATE OR REPLACE FUNCTION public.iptv_setup_code_require(
    p_code text,
    p_for_update boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_code text := public.iptv_setup_normalize_code(p_code);
    v_row public.iptv_setup_codes%ROWTYPE;
    v_pkg public.iptv_provider_packages%ROWTYPE;
    v_provider public.iptv_providers%ROWTYPE;
BEGIN
    IF v_code IS NULL THEN
        RAISE EXCEPTION 'invalid_code' USING ERRCODE = 'P0001';
    END IF;

    IF p_for_update THEN
        SELECT * INTO v_row
        FROM public.iptv_setup_codes c
        WHERE c.code_hash = encode(extensions.digest(v_code, 'sha256'), 'hex')
        FOR UPDATE;
    ELSE
        SELECT * INTO v_row
        FROM public.iptv_setup_codes c
        WHERE c.code_hash = encode(extensions.digest(v_code, 'sha256'), 'hex');
    END IF;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
    END IF;

    IF v_row.status = 'revoked' THEN
        RAISE EXCEPTION 'revoked' USING ERRCODE = 'P0001';
    END IF;

    IF v_row.status = 'expired' OR v_row.expires_at <= now() THEN
        UPDATE public.iptv_setup_codes c
        SET status = 'expired', updated_at = now()
        WHERE c.id = v_row.id AND c.status = 'active';
        RAISE EXCEPTION 'expired' USING ERRCODE = 'P0001';
    END IF;

    IF v_row.status = 'redeemed' AND v_row.redemption_count >= v_row.redemption_limit THEN
        RAISE EXCEPTION 'already_used' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_pkg
    FROM public.iptv_provider_packages pk
    WHERE pk.id = v_row.package_id;

    IF NOT FOUND OR NOT v_pkg.active THEN
        RAISE EXCEPTION 'unavailable' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_provider
    FROM public.iptv_providers pr
    WHERE pr.id = v_pkg.provider_id;

    IF NOT FOUND OR NOT v_provider.active THEN
        RAISE EXCEPTION 'suspended' USING ERRCODE = 'P0001';
    END IF;

    RETURN jsonb_build_object(
        'code_id', v_row.id,
        'status', v_row.status,
        'redemption_limit', v_row.redemption_limit,
        'redemption_count', v_row.redemption_count,
        'expires_at', v_row.expires_at,
        'package_id', v_pkg.id,
        'package_name', v_pkg.name,
        'addons', v_pkg.addons,
        'provider_name', v_provider.name,
        'support', v_provider.support,
        'normalized_code', v_code
    );
END;
$$;

REVOKE ALL ON FUNCTION public.iptv_setup_code_require(text, boolean) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- preview_setup: what a code would add, names only. This is the RPC twin of
-- the web route the clients call when no backend route exists; it never
-- returns a credential, an address or a URL.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.preview_setup(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_meta jsonb := public.iptv_setup_code_require(p_code, false);
    v_items jsonb;
    v_verdict record;
    v_previews jsonb := '[]'::jsonb;
    v_addons jsonb := '[]'::jsonb;
    v_addon jsonb;
BEGIN
    FOR v_items IN
        SELECT e FROM jsonb_array_elements(public.iptv_setup_package_payload((v_meta->>'package_id')::uuid)) AS t(e)
    LOOP
        SELECT * INTO v_verdict FROM public.iptv_setup_playlist_verdict(v_items);
        IF v_verdict.action <> 'added' THEN
            CONTINUE;
        END IF;
        v_previews := v_previews || jsonb_build_object(
            'name', COALESCE(
                NULLIF(btrim(COALESCE(v_items->>'name', '')), ''),
                NULLIF(btrim(COALESCE(v_items->>'playlist_key', '')), ''),
                'Playlist'
            ),
            'source_type', COALESCE(NULLIF(v_items->>'source_type', ''), 'xtream')
        );
    END LOOP;

    FOR v_addon IN SELECT e FROM jsonb_array_elements(COALESCE(v_meta->'addons', '[]'::jsonb)) AS t(e)
    LOOP
        IF NULLIF(btrim(COALESCE(v_addon->>'name', '')), '') IS NOT NULL THEN
            v_addons := v_addons || to_jsonb(btrim(v_addon->>'name'));
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'ok', true,
        'preview', jsonb_build_object(
            'provider_name', v_meta->>'provider_name',
            'support', COALESCE(v_meta->'support', '{}'::jsonb),
            'package_name', v_meta->>'package_name',
            'playlists', v_previews,
            'addons', v_addons,
            'status', v_meta->>'status',
            'expires_at', to_char((v_meta->>'expires_at')::timestamp with time zone AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        )
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- redeem_setup: install a code into a profile of the signed-in account.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.redeem_setup(
    p_code text,
    p_profile_index integer,
    p_skip_addons boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
    v_meta jsonb;
    v_code_id uuid;
    v_existing public.iptv_setup_redemptions%ROWTYPE;
    v_result jsonb;
    v_body jsonb;
    v_changed boolean;
    v_new_count integer;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'anonymous_not_allowed' USING ERRCODE = 'P0001';
    END IF;

    IF p_profile_index IS NULL OR p_profile_index < 1 OR p_profile_index > 6 THEN
        RAISE EXCEPTION 'Invalid profile id' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = v_user_id AND p.profile_index = p_profile_index
    ) THEN
        RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0001';
    END IF;

    -- Idempotency is checked before the code's own state, so an account that
    -- already used an exhausted code reads "already_redeemed", not
    -- "already_used". The check runs again under the code lock below.
    SELECT c.id INTO v_code_id
    FROM public.iptv_setup_codes c
    WHERE c.code_hash = encode(
        extensions.digest(public.iptv_setup_normalize_code(p_code), 'sha256'), 'hex'
    );

    IF v_code_id IS NOT NULL THEN
        SELECT * INTO v_existing
        FROM public.iptv_setup_redemptions r
        WHERE r.setup_code_id = v_code_id AND r.user_id = v_user_id;

        IF FOUND THEN
            RETURN jsonb_set(v_existing.result, '{status}', '"already_redeemed"'::jsonb);
        END IF;
    END IF;

    v_meta := public.iptv_setup_code_require(p_code, true);
    v_code_id := (v_meta->>'code_id')::uuid;

    SELECT * INTO v_existing
    FROM public.iptv_setup_redemptions r
    WHERE r.setup_code_id = v_code_id AND r.user_id = v_user_id;

    IF FOUND THEN
        RETURN jsonb_set(v_existing.result, '{status}', '"already_redeemed"'::jsonb);
    END IF;

    v_result := public.iptv_install_setup_payload(
        v_user_id,
        p_profile_index,
        v_meta->>'provider_name',
        v_meta->>'package_name',
        COALESCE(v_meta->'support', '{}'::jsonb),
        public.iptv_setup_package_payload((v_meta->>'package_id')::uuid),
        COALESCE(v_meta->'addons', '[]'::jsonb),
        COALESCE(p_skip_addons, false)
    );

    v_changed := COALESCE((v_result->>'changed')::boolean, false);

    v_body := jsonb_build_object(
        'ok', true,
        'status', 'redeemed',
        'profile_index', p_profile_index,
        'added', (v_result->>'added')::integer,
        'updated', (v_result->>'updated')::integer,
        'unchanged', (v_result->>'unchanged')::integer,
        'added_addons', (v_result->>'added_addons')::integer,
        'skipped_addons', (v_result->>'skipped_addons')::integer,
        'playlists', v_result->'playlists'
    );

    INSERT INTO public.iptv_setup_redemptions (
        setup_code_id, user_id, profile_id, status, payload, result
    )
    VALUES (v_code_id, v_user_id, p_profile_index, 'redeemed', v_result->'playlists', v_body);

    v_new_count := (v_meta->>'redemption_count')::integer + 1;

    UPDATE public.iptv_setup_codes c
    SET redemption_count = v_new_count,
        status = CASE WHEN v_new_count >= c.redemption_limit THEN 'redeemed' ELSE c.status END,
        updated_at = now()
    WHERE c.id = v_code_id;

    IF v_changed THEN
        PERFORM public.iptv_sync_state_for(v_user_id, p_profile_index);

        UPDATE public.iptv_sync_state s
        SET revision = s.revision + 1,
            last_mutation_id = NULL,
            last_mutation_hash = NULL,
            updated_at = now()
        WHERE s.user_id = v_user_id AND s.profile_id = p_profile_index;

        PERFORM public.emit_sync_invalidation(
            v_user_id, p_profile_index, 'iptv_playlists',
            jsonb_build_object('source', 'redeem_setup')
        );

        IF (v_result->>'added_addons')::integer > 0 THEN
            PERFORM public.emit_sync_invalidation(
                v_user_id, p_profile_index, 'addons',
                jsonb_build_object('source', 'redeem_setup')
            );
        END IF;
    END IF;

    RETURN v_body;
END;
$$;

-- ----------------------------------------------------------------------------
-- device_redeem_setup: the signed-out device redeem. This is the hub-side twin
-- of the web POST /api/s/redeem route: the device gets the playlists to store
-- locally, and the server keeps only the sha256 of the claim token so the
-- person can move them into an account later.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.device_redeem_setup(
    p_code text,
    p_claim_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_hash text := lower(btrim(COALESCE(p_claim_hash, '')));
    v_code text;
    v_meta jsonb;
    v_code_id uuid;
    v_item jsonb;
    v_verdict record;
    v_rows jsonb := '[]'::jsonb;
    v_existing public.iptv_setup_redemptions%ROWTYPE;
    v_body jsonb;
    v_new_count integer;
    v_addon_count integer;
BEGIN
    IF v_hash !~ '^[a-f0-9]{64}$' THEN
        RAISE EXCEPTION 'invalid_claim' USING ERRCODE = '22023';
    END IF;

    -- The same device retrying with the same token gets the same answer, even
    -- when the code is used up by now.
    SELECT * INTO v_existing
    FROM public.iptv_setup_redemptions r
    WHERE r.claim_hash = v_hash;

    IF FOUND THEN
        v_code := public.iptv_setup_normalize_code(p_code);

        IF v_code IS NULL OR v_existing.setup_code_id IS DISTINCT FROM (
            SELECT c.id FROM public.iptv_setup_codes c
            WHERE c.code_hash = encode(extensions.digest(v_code, 'sha256'), 'hex')
        ) THEN
            RAISE EXCEPTION 'already_used' USING ERRCODE = 'P0001';
        END IF;

        RETURN jsonb_set(v_existing.result, '{status}', '"already_redeemed"'::jsonb);
    END IF;

    v_meta := public.iptv_setup_code_require(p_code, true);
    v_code_id := (v_meta->>'code_id')::uuid;

    IF (v_meta->>'redemption_count')::integer >= (v_meta->>'redemption_limit')::integer THEN
        RAISE EXCEPTION 'already_used' USING ERRCODE = 'P0001';
    END IF;

    FOR v_item IN
        SELECT e FROM jsonb_array_elements(public.iptv_setup_package_payload((v_meta->>'package_id')::uuid)) AS t(e)
    LOOP
        SELECT * INTO v_verdict FROM public.iptv_setup_playlist_verdict(v_item);
        IF v_verdict.action <> 'added' THEN
            v_rows := v_rows || jsonb_build_object(
                'playlist_key', v_item->>'playlist_key',
                'name', v_item->>'name',
                'source_type', COALESCE(NULLIF(v_item->>'source_type', ''), 'xtream'),
                'action', 'skipped',
                'reason', v_verdict.reason
            );
            CONTINUE;
        END IF;

        v_rows := v_rows || (v_item || jsonb_build_object('action', 'added'));
    END LOOP;

    -- A device redeem installs nothing server-side, so every package add-on
    -- is left for the account claim that follows.
    v_addon_count := jsonb_array_length(COALESCE(v_meta->'addons', '[]'::jsonb));

    v_body := jsonb_build_object(
        'status', 'redeemed',
        'provider', v_meta->>'provider_name',
        'skipped_addons', v_addon_count,
        'playlists', v_rows
    );

    INSERT INTO public.iptv_setup_redemptions (
        setup_code_id, claim_hash, status, payload, result
    )
    VALUES (v_code_id, v_hash, 'delivered', v_rows, v_body);

    v_new_count := (v_meta->>'redemption_count')::integer + 1;

    UPDATE public.iptv_setup_codes c
    SET redemption_count = v_new_count,
        status = CASE WHEN v_new_count >= c.redemption_limit THEN 'redeemed' ELSE c.status END,
        updated_at = now()
    WHERE c.id = v_code_id;

    RETURN v_body;
END;
$$;

-- ----------------------------------------------------------------------------
-- claim_device_setup: move a device redeem into a profile of the account.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.claim_device_setup(
    p_claim_token text,
    p_profile_index integer,
    p_skip_addons boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
    v_token text := lower(btrim(COALESCE(p_claim_token, '')));
    v_redemption public.iptv_setup_redemptions%ROWTYPE;
    v_code public.iptv_setup_codes%ROWTYPE;
    v_pkg public.iptv_provider_packages%ROWTYPE;
    v_provider public.iptv_providers%ROWTYPE;
    v_result jsonb;
    v_changed boolean;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'not_authenticated');
    END IF;

    IF v_token !~ '^[a-f0-9]{64}$' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'invalid_claim');
    END IF;

    IF p_profile_index IS NULL OR p_profile_index < 1 OR p_profile_index > 6 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'profile_not_found');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = v_user_id AND p.profile_index = p_profile_index
    ) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'profile_not_found');
    END IF;

    SELECT * INTO v_redemption
    FROM public.iptv_setup_redemptions r
    WHERE r.claim_hash = encode(extensions.digest(v_token, 'sha256'), 'hex')
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'not_found');
    END IF;

    IF v_redemption.status = 'claimed' THEN
        IF v_redemption.user_id = v_user_id THEN
            RETURN jsonb_build_object('ok', true, 'status', 'already_redeemed');
        END IF;
        RETURN jsonb_build_object('ok', false, 'error', 'already_used');
    END IF;

    SELECT * INTO v_code FROM public.iptv_setup_codes c WHERE c.id = v_redemption.setup_code_id;

    IF v_code.status = 'revoked' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'revoked');
    END IF;
    IF v_code.status = 'expired' OR v_code.expires_at <= now() THEN
        RETURN jsonb_build_object('ok', false, 'error', 'expired');
    END IF;

    SELECT * INTO v_pkg FROM public.iptv_provider_packages pk WHERE pk.id = v_code.package_id;
    IF NOT FOUND OR NOT v_pkg.active THEN
        RETURN jsonb_build_object('ok', false, 'error', 'unavailable');
    END IF;

    SELECT * INTO v_provider FROM public.iptv_providers pr WHERE pr.id = v_pkg.provider_id;
    IF NOT FOUND OR NOT v_provider.active THEN
        RETURN jsonb_build_object('ok', false, 'error', 'suspended');
    END IF;

    v_result := public.iptv_install_setup_payload(
        v_user_id,
        p_profile_index,
        v_provider.name,
        v_pkg.name,
        v_provider.support,
        COALESCE(v_redemption.payload, '[]'::jsonb),
        COALESCE(v_pkg.addons, '[]'::jsonb),
        COALESCE(p_skip_addons, false)
    );

    v_changed := COALESCE((v_result->>'changed')::boolean, false);

    UPDATE public.iptv_setup_redemptions r
    SET user_id = v_user_id,
        profile_id = p_profile_index,
        status = 'claimed',
        result = v_result,
        updated_at = now()
    WHERE r.id = v_redemption.id;

    IF v_changed THEN
        PERFORM public.iptv_sync_state_for(v_user_id, p_profile_index);

        UPDATE public.iptv_sync_state s
        SET revision = s.revision + 1,
            last_mutation_id = NULL,
            last_mutation_hash = NULL,
            updated_at = now()
        WHERE s.user_id = v_user_id AND s.profile_id = p_profile_index;

        PERFORM public.emit_sync_invalidation(
            v_user_id, p_profile_index, 'iptv_playlists',
            jsonb_build_object('source', 'claim_device_setup')
        );

        IF (v_result->>'added_addons')::integer > 0 THEN
            PERFORM public.emit_sync_invalidation(
                v_user_id, p_profile_index, 'addons',
                jsonb_build_object('source', 'claim_device_setup')
            );
        END IF;
    END IF;

    RETURN jsonb_build_object('ok', true, 'status', 'claimed');
END;
$$;

REVOKE ALL ON FUNCTION public.preview_setup(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_setup(text, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.device_redeem_setup(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_device_setup(text, integer, boolean) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.preview_setup(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.device_redeem_setup(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_setup(text, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_device_setup(text, integer, boolean) TO authenticated;

COMMENT ON FUNCTION public.redeem_setup(text, integer, boolean) IS
    'Installs a provider setup code into a profile. Refuses with a stable code: invalid_code, not_found, expired, revoked, already_used, suspended, unavailable, profile_not_found.';
COMMENT ON FUNCTION public.preview_setup(text) IS
    'Names-only preview of a setup code for the signed-out entry screen.';
COMMENT ON FUNCTION public.device_redeem_setup(text, text) IS
    'Signed-out device redeem. Returns the playlists; stores only the sha256 of the claim token.';
COMMENT ON FUNCTION public.claim_device_setup(text, integer, boolean) IS
    'Moves a device redeem into a profile of the signed-in account.';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000018')
ON CONFLICT (version) DO NOTHING;

COMMIT;
