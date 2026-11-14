BEGIN;

-- ============================================================================
-- Portal service management: a secret-free credential summary, and Realtime
-- invalidations for provider credentials.
--
-- The apps read provider keys through sync_pull_provider_credentials, which
-- returns them in clear for the owner. A portal list must never do that
-- (AGENTS: no sealed/secret values in portal list views), so it reads this
-- metadata-only view: provider, last update, and a tracker username when the
-- row is an OAuth tracker rather than a stored key.
--
-- Provider credentials had no invalidation either: a new key made in the portal
-- waited for the client's next foreground pull, and two apps never saw each
-- other's edit. One statement-level trigger per operation emits a single row per
-- affected profile instead of one per credential in a 16-row push.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_service_credentials(p_profile_id integer)
RETURNS TABLE (
    kind text,
    provider text,
    account text,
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
           NULL::text AS account,
           pc.updated_at
    FROM public.provider_credentials pc
    WHERE pc.user_id = public.get_sync_owner()
      AND pc.profile_id = p_profile_id
    UNION ALL
    SELECT 'tracker'::text AS kind,
           utt.tracker,
           utt.tracker_username AS account,
           utt.updated_at
    FROM public.user_tracker_tokens utt
    WHERE utt.user_id = public.get_sync_owner()
      AND utt.profile_id = p_profile_id
    ORDER BY 2;
END;
$$;

REVOKE ALL ON FUNCTION public.get_service_credentials(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_service_credentials(integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.notify_provider_credentials_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    r record;
BEGIN
    FOR r IN SELECT DISTINCT user_id, profile_id FROM changed_rows LOOP
        PERFORM public.emit_sync_invalidation(r.user_id, r.profile_id, 'provider_credentials');
    END LOOP;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_provider_credentials_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_provider_credentials_insert ON public.provider_credentials;
CREATE TRIGGER notify_provider_credentials_insert
    AFTER INSERT ON public.provider_credentials
    REFERENCING NEW TABLE AS changed_rows
    FOR EACH STATEMENT
    EXECUTE FUNCTION public.notify_provider_credentials_change();

DROP TRIGGER IF EXISTS notify_provider_credentials_update ON public.provider_credentials;
CREATE TRIGGER notify_provider_credentials_update
    AFTER UPDATE ON public.provider_credentials
    REFERENCING NEW TABLE AS changed_rows
    FOR EACH STATEMENT
    EXECUTE FUNCTION public.notify_provider_credentials_change();

DROP TRIGGER IF EXISTS notify_provider_credentials_delete ON public.provider_credentials;
CREATE TRIGGER notify_provider_credentials_delete
    AFTER DELETE ON public.provider_credentials
    REFERENCING OLD TABLE AS changed_rows
    FOR EACH STATEMENT
    EXECUTE FUNCTION public.notify_provider_credentials_change();

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000027')
ON CONFLICT (version) DO NOTHING;

COMMIT;
