BEGIN;

-- ============================================================================
-- Only real credentials count as configured
--
-- The TV seeds a credential row for every provider it knows, filling the ones
-- without a key with an empty string. The hub stored those blanks, so the portal
-- showed TorBox, Premiumize, Real-Debrid, MDBList and AnimeSkip as "configured"
-- on an account that had never entered a key.
--
-- The trigger below drops blank writes (and deletes the row when a blank update
-- arrives), so a cleared key removes the entry instead of looking connected.
-- Verified credentials also carry the account label and verification time the
-- provider-auth function records after a real API check.
-- ============================================================================

ALTER TABLE public.provider_credentials
    ADD COLUMN IF NOT EXISTS account_label text,
    ADD COLUMN IF NOT EXISTS verified_at timestamptz;

DELETE FROM public.provider_credentials
WHERE coalesce(credential_json ->> 'api_key', '') = ''
  AND coalesce(credential_json ->> 'client_id', '') = '';

CREATE OR REPLACE FUNCTION public.prune_blank_provider_credential()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
BEGIN
    IF coalesce(NEW.credential_json ->> 'api_key', '') = ''
        AND coalesce(NEW.credential_json ->> 'client_id', '') = ''
    THEN
        DELETE FROM public.provider_credentials
        WHERE user_id = NEW.user_id
          AND profile_id = NEW.profile_id
          AND provider = NEW.provider;
        RETURN NULL;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_blank_provider_credential() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS prune_blank_provider_credential ON public.provider_credentials;
CREATE TRIGGER prune_blank_provider_credential
    BEFORE INSERT OR UPDATE ON public.provider_credentials
    FOR EACH ROW
    EXECUTE FUNCTION public.prune_blank_provider_credential();

DROP FUNCTION IF EXISTS public.get_service_credentials(integer);

CREATE FUNCTION public.get_service_credentials(p_profile_id integer)
RETURNS TABLE (
    kind text,
    provider text,
    account text,
    verified_at timestamptz,
    updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
BEGIN
    IF p_profile_id < 1 OR p_profile_id > 6 THEN
        RAISE EXCEPTION 'Invalid profile id' USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT 'credential'::text AS kind,
           pc.provider,
           pc.account_label AS account,
           pc.verified_at,
           pc.updated_at
    FROM public.provider_credentials pc
    WHERE pc.user_id = public.get_sync_owner()
      AND pc.profile_id = p_profile_id
      AND NOT (
          coalesce(pc.credential_json ->> 'api_key', '') = ''
          AND coalesce(pc.credential_json ->> 'client_id', '') = ''
      )
    UNION ALL
    SELECT 'tracker'::text AS kind,
           utt.tracker,
           utt.tracker_username AS account,
           NULL::timestamptz AS verified_at,
           utt.updated_at
    FROM public.user_tracker_tokens utt
    WHERE utt.user_id = public.get_sync_owner()
      AND utt.profile_id = p_profile_id
    ORDER BY 2;
END;
$$;

REVOKE ALL ON FUNCTION public.get_service_credentials(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_service_credentials(integer) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000029')
ON CONFLICT (version) DO NOTHING;

COMMIT;
