BEGIN;

-- ============================================================================
-- Let the edge tier resolve an owner the same way every RPC does
--
-- A linked device shares its owner's account. The database enforces that in one
-- place: get_sync_owner() -> sync_effective_owner(), which maps a device's auth
-- uid to the account it may act for, and every sync_* RPC and link-following RLS
-- policy goes through it.
--
-- The edge functions bypassed it. They resolve the caller with the raw
-- auth.uid() from their own token check and then use the service role, so a linked
-- TV calling content-meta built its addon allowlist from the *device's* user id —
-- which owns no addons, so metadata lookup silently returned nothing for exactly
-- the clients the link exists to serve — and provider-auth would have written a
-- credential under the device's id instead of the account's.
--
-- The fix belongs in the functions (they now call sync_effective_owner), and this
-- grant is what makes the call possible: 018 revoked the function from PUBLIC,
-- anon and authenticated, which also removed service_role's access via PUBLIC.
--
-- Safe to grant: it is a read-only lookup derived from linked_devices, and
-- service_role already has full table access including that table. It reveals
-- nothing a service-role caller could not read directly.
-- ============================================================================

GRANT EXECUTE ON FUNCTION public.sync_effective_owner(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000034')
ON CONFLICT (version) DO NOTHING;

COMMIT;
