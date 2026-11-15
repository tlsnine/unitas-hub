BEGIN;

-- ============================================================================
-- Finish what 035 started: deny-by-default for the public schema
--
-- 035 removed PUBLIC's implicit EXECUTE at the GLOBAL default level. That is
-- necessary and not sufficient: a Supabase deployment also ships *schema-scoped*
-- function defaults that grant EXECUTE to anon, authenticated and service_role
-- explicitly, and per-schema defaults are ADDED to the global ones. So a new
-- function in public inherited `{owner=X, anon=X, authenticated=X, service_role=X}`
-- and stayed callable by everyone, no matter what the global row said.
--
-- Measured on the hosted project after 035 alone:
--   create function public.zz_probe() …
--   proacl = postgres=X/postgres | anon=X/postgres | authenticated=X/postgres
--   has_function_privilege('anon', …) = true          <-- still callable
--
-- After the schema-scoped revoke below:
--   proacl = postgres=X/postgres
--   anon = false, authenticated = false               <-- deny by default
--
-- Both statements are needed together. Removing PUBLIC alone never helped on a
-- managed deployment, which is exactly the failure that was invisible when the
-- per-schema form was tried in isolation.
--
-- Scope: the `public` schema only — that is the API surface this project owns.
-- `storage` also carries a per-schema function default for postgres, and
-- `graphql`/`graphql_public` for supabase_admin. Those belong to Supabase's own
-- upgrades, this project creates no functions there, and revoking them could break
-- a future storage-api or graphql function that expects the grant. Left alone
-- deliberately, and noted so the next reader does not "finish the job".
-- ============================================================================

DO $do$
DECLARE
    owner_role text;
    grantee text;
BEGIN
    -- Only roles the current user may act for: on a hosted project supabase_admin
    -- exists but postgres is not a member, and touching it raises "permission
    -- denied to change default privileges".
    FOR owner_role IN
        SELECT r.rolname FROM pg_catalog.pg_roles AS r
        WHERE r.rolname IN ('postgres', 'supabase_admin')
          AND pg_has_role(current_user, r.oid, 'MEMBER')
        ORDER BY r.rolname
    LOOP
        -- (1) the built-in implicit grant, which lives at the global level
        EXECUTE format(
            'ALTER DEFAULT PRIVILEGES FOR ROLE %I REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC',
            owner_role);

        -- (2) the named grants a managed deployment stores per schema
        FOR grantee IN
            SELECT r.rolname FROM pg_catalog.pg_roles AS r
            WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
        LOOP
            EXECUTE format(
                'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM %I',
                owner_role, grantee);
        END LOOP;
    END LOOP;
END
$do$;

-- ----------------------------------------------------------------------------
-- Assert the result rather than trusting the statement. Every form of this
-- operation so far has reported success while changing nothing, so the check
-- inspects the catalog: for each role that creates functions here, the public
-- schema's function default must name neither anon nor authenticated.
-- ----------------------------------------------------------------------------
DO $do$
DECLARE
    still_open text;
BEGIN
    SELECT string_agg(r.rolname, ', ' ORDER BY r.rolname)
    INTO still_open
    FROM pg_catalog.pg_roles AS r
    WHERE r.rolname IN ('postgres', 'supabase_admin')
      AND pg_has_role(current_user, r.oid, 'MEMBER')
      AND EXISTS (
          SELECT 1
          FROM pg_catalog.pg_default_acl AS d
          WHERE d.defaclrole = r.oid
            AND d.defaclobjtype = 'f'
            AND d.defaclnamespace = 'public'::regnamespace
            AND array_to_string(d.defaclacl, ',') ~ '(^|,)(anon|authenticated)='
      );

    IF still_open IS NOT NULL THEN
        RAISE EXCEPTION
            'public-schema function defaults still grant EXECUTE to anon/authenticated for: %',
            still_open
            USING HINT = 'Revoke them IN SCHEMA public for that owner role; a global revoke does not override a schema-scoped default.';
    END IF;
END
$do$;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000036')
ON CONFLICT (version) DO NOTHING;

COMMIT;
