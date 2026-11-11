BEGIN;

-- ============================================================================
-- Watch party channel authorization: accept the Realtime topic prefix
--
-- 019 authorizes the private channel by parsing the topic as
-- `watch-party:<party_id>`. Realtime does not deliver that string verbatim: the
-- clients subscribe with a topic that carries a scheme prefix
-- (`realtime:watch-party:<id>` from supabase-js, and the same shape is what the
-- Realtime server evaluates). The 019 helper therefore rejected every real
-- subscription, member or not — the non-member denial looked correct only
-- because everybody was denied.
--
-- This replaces the parser: strip an optional `realtime:` scheme, then require
-- the `watch-party:` prefix and a uuid. The policies from 019 call this
-- function by name, so they pick the fix up unchanged.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.watch_party_topic_member(p_topic text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_topic text := COALESCE(p_topic, '');
    v_party_id uuid;
    v_owner uuid;
BEGIN
    -- Realtime evaluates the topic as the client subscribed to it, which is
    -- `realtime:<channel name>` for the JavaScript clients.
    IF v_topic LIKE 'realtime:%' THEN
        v_topic := substring(v_topic FROM '^realtime:(.*)$');
    END IF;

    IF v_topic NOT LIKE 'watch-party:%' THEN
        RETURN false;
    END IF;

    v_owner := public.sync_effective_owner(auth.uid());
    IF v_owner IS NULL THEN
        RETURN false;
    END IF;

    BEGIN
        v_party_id := substring(v_topic FROM '^watch-party:(.*)$')::uuid;
    EXCEPTION WHEN others THEN
        RETURN false;
    END;

    RETURN EXISTS (
        SELECT 1
        FROM public.watch_party_members m
        WHERE m.party_id = v_party_id
          AND m.user_id = v_owner
          AND m.left_at IS NULL
          AND m.removed_at IS NULL
    );
END;
$$;

REVOKE ALL ON FUNCTION public.watch_party_topic_member(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.watch_party_topic_member(text) TO authenticated;

COMMENT ON FUNCTION public.watch_party_topic_member(text) IS
    'Realtime authorization: true when the caller has a live seat in the party named by a watch-party topic (with or without the realtime: scheme prefix).';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000020')
ON CONFLICT (version) DO NOTHING;

COMMIT;
