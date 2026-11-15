BEGIN;

-- ============================================================================
-- New functions are not callable by PUBLIC, anon or authenticated
--
-- PostgreSQL grants EXECUTE on a new function to PUBLIC, which on a PostgREST
-- surface means callable by anon. Migration 004 swept the functions that existed
-- then and granted back a list; every function created since has depended on its
-- own migration remembering to REVOKE. That has held (0 of 184 functions in the
-- live catalog are reachable through the built-in default) but nothing enforced it.
--
-- The declarative fix is ALTER DEFAULT PRIVILEGES -- with one critical detail:
--   it must be GLOBAL, not IN SCHEMA.
--
-- Per-schema default privileges are ADDED to the global ones (PostgreSQL docs,
-- ALTER DEFAULT PRIVILEGES: "Default privileges that are specified per-schema are
-- added to whatever the global default privileges are for the particular object
-- type"). The global default for functions is EXECUTE to PUBLIC, so a per-schema
-- REVOKE has nothing to subtract: it stores no pg_default_acl row at all, the new
-- function keeps proacl = NULL, and anon retains EXECUTE. Tom Lane, pgsql-general
-- 2011-02-15: "If you want to revoke the default execute privileges for functions,
-- you have to do it globally, ie, not per-schema. There's no way to reduce the
-- default privileges at the per-schema level."
--
-- Measured on PostgreSQL 16 and 17.6:
--   global form     -> proacl = {owner=X/owner}, anon cannot execute
--   IN SCHEMA form  -> proacl = NULL,              anon CAN execute
--
-- Defaults are PER OWNING ROLE, so every role that creates functions needs the
-- statement: a function created by postgres is unaffected by supabase_admin's
-- defaults and vice versa. Migrations run as supabase_admin locally and as postgres
-- on hosted, so both are covered, guarded by role existence rather than hardcoded.
--
-- Consequence for authors: a new RPC now needs an explicit GRANT to be callable.
-- That is the intended direction -- a function is callable because someone wrote a
-- GRANT, which is the line a reviewer reads.
-- ============================================================================

DO $do$
DECLARE
    owner_role text;
    applied int := 0;
BEGIN
    -- Only roles the current user may act for. On a hosted project
    -- supabase_admin exists but postgres is not a member of it, and touching its
    -- defaults raises "permission denied to change default privileges" — the
    -- whole migration would abort for the sake of a role this deploy cannot see.
    FOR owner_role IN
        SELECT r.rolname FROM pg_catalog.pg_roles AS r
        WHERE r.rolname IN ('postgres', 'supabase_admin')
          AND pg_has_role(current_user, r.oid, 'MEMBER')
        ORDER BY r.rolname
    LOOP
        -- PUBLIC only. Revoking the default from anon/authenticated as well is
        -- not portable: on a hosted project the owning role is not a superuser
        -- and has no grant authority over those roles, so the statement fails
        -- with "permission denied to change default privileges". PUBLIC is the
        -- one that carries the built-in grant, so removing it is sufficient —
        -- anon and authenticated then only have what a migration explicitly
        -- grants them.
        EXECUTE format(
            'ALTER DEFAULT PRIVILEGES FOR ROLE %I REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC',
            owner_role);
        applied := applied + 1;
    END LOOP;

    IF applied = 0 THEN
        RAISE EXCEPTION
            'no role to set function default privileges on (none of postgres/supabase_admin is a role % can act for)',
            current_user;
    END IF;
END
$do$;

-- ----------------------------------------------------------------------------
-- The statement above is silent when it does not work: the whole reason a
-- per-schema REVOKE went unnoticed was that it reported success and changed
-- nothing. Assert that a default-privileges row for functions now exists for
-- every role that creates them.
-- ----------------------------------------------------------------------------
DO $do$
DECLARE
    missing text;
BEGIN
    SELECT string_agg(r.rolname, ', ' ORDER BY r.rolname)
    INTO missing
    FROM pg_catalog.pg_roles AS r
    WHERE r.rolname IN ('postgres', 'supabase_admin')
      AND NOT EXISTS (
          SELECT 1
          FROM pg_catalog.pg_default_acl AS d
          WHERE d.defaclrole = r.oid
            AND d.defaclobjtype = 'f'
      );

    IF missing IS NOT NULL THEN
        RAISE EXCEPTION
            'default function privileges did not take for: %', missing
            USING HINT = 'ALTER DEFAULT PRIVILEGES cannot reduce per-schema defaults; it must be global (no IN SCHEMA).';
    END IF;
END
$do$;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000035')
ON CONFLICT (version) DO NOTHING;

COMMIT;
