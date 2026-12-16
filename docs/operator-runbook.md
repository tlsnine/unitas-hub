# Operator runbook

Day-2 operations for the account backend: applying migrations, the switches that
turn features on and off, provider setup codes, linked devices, watch parties,
backups, and what to do when something answers with an error code.

Setup is elsewhere: [self-hosting](self-hosting.md) for the bundled stack,
[hosted Supabase](hosted-supabase.md) for the hosted mode. This page assumes the
stack is already running and the schema is applied.

## Where the time goes

| Task | Local stack | Hosted project |
| --- | --- | --- |
| Apply migrations | `./nuvio up` (or `./nuvio migrate`) | `sh scripts/hosted-migrate.sh` |
| Seed avatar images | automatic on `up` | `sh scripts/hosted-seed-avatars.sh` |
| Database shell | `docker compose exec -T db psql -U supabase_admin -d postgres` | `psql "$NUVIO_DATABASE_URL"` after `set -a; . ./.env; set +a` |
| Backups | `./nuvio backup` / `./nuvio restore DIR --yes` | your provider's Postgres backups |
| Health | `./nuvio doctor`, `./nuvio status` | client smoke scripts (below) |

`./nuvio up`, `migrate` and `backup` are **no-ops in hosted mode**. `.env` is the
source of truth for which mode is active (`NUVIO_PROXY_MODE`).

`./nuvio up --skip-db-updates` starts the services but leaves the database
untouched: no migrations, catalog sync, avatar seeding, credential re-sync, or
account import.

## Migrations

`database/migrations/NNNN_slug.sql`, applied in filename order, each recorded in
`nuvio_migrations.schema_migrations`. Both runners skip a version that is already
recorded, so re-running is safe.

Rules that keep this boring:

1. **Never edit an applied migration.** Add the next number instead. `020` exists
   only because `019` was already on the target when its Realtime topic parser
   turned out to be wrong.
2. Both runners rewrite two files at apply time (`hosted-migrate.sh`): `0000`
   retargets `supabase_admin` default privileges, `0007` moves a GUC into the
   function body because a hosted project has no superuser. Change the patcher
   with the migration, not the other way round.
3. A migration that adds a table, policy, function grant or RPC changes the counts
   in `tests/assert-schema.sh`. Update them in the same change, or CI fails.
4. `CREATEd` objects must be idempotent where the runtime can call the file twice
   (`CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, `ON CONFLICT DO
   NOTHING` on the migration row).

Check what a deployment has:

```sh
psql "$NUVIO_DATABASE_URL" -Atc "select version from nuvio_migrations.schema_migrations order by version"
```

## Feature switches

`nuvio_private.instance_settings` holds instance-wide values. They are read by
`SECURITY DEFINER` functions, so no client can write them.

| Key | Default | Effect |
| --- | --- | --- |
| `default_catalog_url` | `https://catalog.nuvio.tv/manifest.json` | addon installed for a new profile |
| `watch_party_enabled` | `true` | `watch_party_enabled()`; `false` hides every party entry point at the next app start |
| `watch_party_max_members` | `8` (2..32) | seats per new party; existing parties keep their value |
| `sync_code_features_enabled` | `true` | the TV "Sync Code" buttons |

```sh
psql "$NUVIO_DATABASE_URL" <<'SQL'
insert into nuvio_private.instance_settings (key, value) values ('watch_party_enabled', 'false')
on conflict (key) do update set value = excluded.value, updated_at = now();
SQL
```

The clients cache the answer: a switch takes effect on the next app start or the
next foreground refresh, not instantly. To stop a party that is running right now,
see below.

## Provider setup codes

A provider sells a package; the customer types a 12-character code. The catalog
is operator data (no client grants at all):

```
iptv_providers (slug, name, support)
└── iptv_provider_packages (name, addons jsonb [{name,url}])
    └── iptv_provider_playlists (playlist_key, source_type, connection fields)
        iptv_setup_codes (code_hash, package_id, expires_at, redemption_limit)
```

The server stores **sha256 of the normalized code only** — uppercase, dashes and
spaces removed, optional `TUV` prefix stripped, alphabet
`ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0, O, 1, I).

```sh
psql "$NUVIO_DATABASE_URL" <<'SQL'
-- One provider, one package, one playlist.
insert into public.iptv_providers (slug, name, support)
values ('acme', 'Acme TV', '{"telegram":"acmetv"}'::jsonb);

insert into public.iptv_provider_packages (provider_id, name, addons)
select id, 'Acme Gold', '[{"name":"Acme Addon","url":"https://addons.example.com/manifest.json"}]'::jsonb
from public.iptv_providers where slug = 'acme';

insert into public.iptv_provider_playlists
    (package_id, playlist_key, name, source_type, base_url, username, password, sort_order)
select id, 'acme-gold', 'Acme Gold', 'xtream', 'https://portal.example.com', 'cust', 'secret', 0
from public.iptv_provider_packages where name = 'Acme Gold';

-- The code the customer reads out.
insert into public.iptv_setup_codes (code_hash, package_id, expires_at, redemption_limit)
select encode(extensions.digest('ABCDEFGHJKMN', 'sha256'), 'hex'), id, now() + interval '30 days', 1
from public.iptv_provider_packages where name = 'Acme Gold';
SQL
```

Operations on a code:

```sql
-- Retire a code without touching redemptions.
update public.iptv_setup_codes set status = 'revoked', updated_at = now()
where code_hash = encode(extensions.digest('ABCDEFGHJKMN', 'sha256'), 'hex');
```

Behaviour worth knowing:

- `redemption_limit` counts *devices and accounts together*. `1` means the code
  works once; the same device retrying with its claim token gets the same answer
  (`already_redeemed`) instead of a second redemption.
- A playlist the provider has not finished configuring (no login) is skipped with
  `missing_login`; an address that fails the URL guard is skipped with
  `invalid_url`. Both are visible in `redeem_setup`'s answer, not errors.
- The URL guard rejects loopback, RFC1918, CGNAT, link-local and metadata targets.
  The egress proxy is the second line of defence, not this function.

Who used a code:

```sql
select c.status, c.redemption_count, c.redemption_limit, c.expires_at,
       r.user_id, r.profile_id, r.status, r.created_at
from public.iptv_setup_codes c
join public.iptv_setup_redemptions r on r.setup_code_id = c.id
order by r.created_at desc;
```

## Linked devices (sync codes)

The TV "Sync Code" flow lets a device use an account without sharing a password:
the account generates a code protected by a PIN, the device claims it, and
`get_sync_owner()` then resolves that device to the account.

- The code is shown by `generate_sync_code` / `get_sync_code` only after the PIN
  checks out; the PIN is stored as a bcrypt hash and ten wrong PINs retire the
  code. One active code per account — generating again retires the previous one.
- A code is 30 minutes old at most.
- Links never chain: a code generated *by* a linked device still resolves to the
  account root, so claiming it links to the account, not to that device.

Review and revoke from the portal (**Account → Devices → Linked devices**) or:

```sql
select device_name, platform, linked_at, device_user_id
from public.linked_devices order by linked_at desc;
```

```sh
# Revoke from a client (the owner's own session):
curl -sS -X POST "$SUPABASE_PUBLIC_URL/rest/v1/rpc/unlink_device" \
  -H "apikey: $ANON_KEY" -H "Authorization: Bearer $OWNER_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"p_device_user_id":"<device auth user id>"}'
```

## Watch parties

- A party is joined by a 6-character code, seats are **devices**, and a seat goes
  stale after 10 minutes without a heartbeat (clients heartbeat every 2 minutes).
  The sweep runs on the next heartbeat or join, so a crashed client frees its
  seat without any operator action.
- Broadcast and presence use the private channel `watch-party:<id>`, authorized by
  two policies on `realtime.messages` that the migration creates. Where the
  migration role cannot create them (a project that does not allow DDL on that
  table), members still sync through heartbeats and `watch_party_update`, chat
  still works, but faster updates degrade. Check with:

```sql
select policyname from pg_policies where schemaname = 'realtime' and tablename = 'messages';
```

Stop a party that is stuck open:

```sql
update public.watch_parties
set status = 'ended', ended_at = now(), updated_at = now()
where code = 'ABCDEF' and status = 'open';
```

Chat is capped at 500 characters and 10 messages per 10 seconds per seat. Party
rows and their seats are kept so chat keeps its author; there is no automatic
pruning yet (see Retention).

## Backups and restore

`./nuvio backup` writes a directory with `database.dump`, `storage.tar.gz`,
`manifest.env` and `SHA256SUMS`; it also records the migration count, which
restore refuses to go below. `./nuvio restore DIR --yes` checks the checksums,
takes a safety backup, truncates the application schemas and replays the dump.

A restore drill you can run against a copy (never the live project):

```sh
./nuvio backup
./nuvio restore backups/nuvio-<stamp> --yes
./nuvio doctor
./tests/assert-schema.sh
./tests/smoke-workflows.sh
```

In hosted mode, backups are the provider's; what matters locally is that the
**database and the storage bucket stay in sync** — a restore of one without the
other leaves avatar URLs pointing at objects that no longer exist.

## Verification

Pick the suite that matches the deployment. All of them read `.env`; the hosted
ones create and delete their own users.

| What | Local stack | Hosted project |
| --- | --- | --- |
| Schema counts and hardening | `./tests/assert-schema.sh` | — |
| Feature smoke tests | `./tests/smoke-*.sh` | — |
| Client contract | `node scripts/check-contracts.mjs --strict` (hub side without the client trees) | same |
| Setup codes, devices, parties | — | `./tests/e2e-target-*.sh`, `node tests/e2e-target-party-realtime.mjs` |
| Isolation, anon surface, credentials | — | `./tests/e2e-target-security.sh` |

`tests/e2e-target-security.sh` is the one to run after any policy change: it
proves that a second account sees none of the first account's rows, that a linked
device shares exactly the account, that unlinking restores its own identity, and
that the anonymous RPC allow-list is still the short list.

## Troubleshooting

| Symptom | Likely cause | Action |
| --- | --- | --- |
| `PGRST202` / "Could not find the function" | migration not applied, or PostgREST cache stale | apply migrations; the migration ends with `NOTIFY pgrst, 'reload schema'` |
| `42501 permission denied for function` | called as `anon` (or a JWT without a session) | sign in; the client shows a sign-in prompt |
| `42P01 relation does not exist` | schema behind the client build | apply migrations before deploying the client |
| Linked TV shows no addons or plugins | policy on `addons`/`plugins` stopped following the link | `./tests/e2e-target-security.sh`; see `022` |
| Party members do not sync quickly | no `watch_party%` policies on `realtime.messages` | run the policy block from `019` as the table owner |
| Portal says the backend is not ready | `PGRST202`/`42P01` from the first query | check `UNITAS_SUPABASE_*` and that migrations ran |
| `redeem_setup` answers `already_used` | code exhausted (`redemption_limit`) | issue a new code |

## Retention and known limits

Nothing prunes itself yet; all of these grow slowly and are safe to trim by age:

- `device_setup_preferences` — one row per device choice change. Keep the newest
  row per `(setup_id, profile_id, source_id)` and drop older ones after ~30 days.
- `device_sources` — keeps an id after a source is renamed or deleted; rows for
  sources that never return are dead weight.
- `watch_parties` / `watch_party_members` / `watch_party_messages` — kept for chat
  authorship. Ended parties older than a few weeks can be deleted; the FKs cascade.
- `sync_codes` — retired and expired rows are kept for auditing; they are small.
- Playlist passwords and Stalker MACs are stored in plain columns today, readable
  only by the owner (RLS/RPCs). Sealing them with Vault is a planned follow-up and
  changes no wire contract.
