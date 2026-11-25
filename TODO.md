# Unitas hub — todo

Last updated: 2026-11-15
Current focus: verification and the record. The schema gate runs green against the hosted schema
(58 assertions), the client contract is checked in both directions, and the build tool fails closed.
Still open: authenticated browser coverage (ADR-0010), one real fork build after the keystore change,
the remaining portal items under Now, and the product gaps below.

Legend: `[x]` done · `[ ]` pending · `[~]` in progress · `[!]` blocked

## Now

- [x] `content-meta` reads the profile's TMDB key (`b35c941`), and version 3 is deployed to the
      hosted project. Verified with a throwaway user: `tmdb: false` without a profile credential and
      `tmdb: true` after copying the saved key, then the test user and row were deleted. The hub-level
      `TMDB_API_KEY` secret still wins when set.
- [ ] Portal: issue a sync code for a TV (generate/get + PIN), so a TV can link to the web account.
- [ ] Add runtime smoke scripts for 014/016/017 (`report_device`, `sync_get_surface_versions`,
      `sync_copy_profile_setup`, `sync_swap_profile_index`) — today they only have schema asserts.
- [ ] Playwright E2E and visual checks at 390/834/1440 (the only Phase 3 items without their own gate).

## Phase 0 — Foundation

- [x] New `portal/` app: React 19 + TypeScript + Vite 8 + Ant Design 6.
- [x] Ant Design theme with Unitas tokens.
- [x] Runtime config from `/config.js` (no build-time `VITE_*` bake).
- [x] Auth, route guards, profile switcher, app shell.
- [x] Account pages: overview, watch progress, watched, library, favorites, collections.
- [x] Source pages: addons, plugins, IPTV (read/placeholder), sports (read/placeholder).
- [x] Account lifecycle: profiles, devices, TV sign-in approval, backup/restore, account/password/delete.
- [x] Migration & tools page (backup live; import tools pending).
- [x] Dockerfile + Caddy + entrypoint; compose service replaces the external dashboard image.
- [x] CI job for portal lint/build/test.
- [x] `contracts/client-rpcs.json` + `scripts/check-contracts.mjs`.
- [x] Portal connected to `https://<project-ref>.supabase.co`.
- [x] Docs: `portal/README.md`, `contracts/README.md`, root README, `AGENTS.md`.

## Phase 1 — Backend contract

- [x] `012_iptv_sync.sql` — applied to the target project.
  - [x] `iptv_playlists` + revision/generation + full-replace semantics.
  - [x] `xtream_accounts` compatibility table.
  - [x] `iptv_overlay_events` (append-only, event-id cursor).
  - [x] `iptv_tmdb_map`.
  - [x] `iptv_sync_state`.
  - [x] `sync_invalidations` table + `emit_sync_invalidation` + Realtime publication.
  - [x] v1 RPCs: `sync_push_iptv_playlists`, `sync_push_xtream_accounts`.
  - [x] v2 RPCs: `sync_push_iptv_playlists_v2`, `sync_pull_iptv_playlists_v2`.
  - [x] Overlay RPCs: `sync_push_iptv_overlay`, `sync_pull_iptv_overlay_delta`, `sync_delete_iptv_overlay`.
  - [x] Owner-scoped RLS; anon has no table/RPC access.
  - [x] `tests/smoke-iptv.sh` (wired into CI full-stack).
- [x] `013_sports_announcements.sql` — applied to the target project.
  - [x] `radar_follows`, `radar_team_follows`, `radar_prefs`, `sync_push_radar`.
  - [x] `app_announcements`, `app_announcement_reads`, `get_app_announcements`.
  - [x] `tests/smoke-sports.sh` (wired into CI full-stack).
- [x] `014_devices_surface_versions.sql` — applied to the target project.
  - [x] `sync_devices`, `report_device`, `unlink_device(p_client_id text)`.
  - [x] `sync_get_surface_versions`.
  - [ ] No runtime smoke script yet (schema asserts only).
- [x] `015_iptv_pairing.sql` — applied to the target project.
  - [x] `iptv_pairing_sessions`, `iptv_managed_playlists`.
  - [x] `create_iptv_pairing`, `poll_iptv_pairing`, `submit_iptv_pairing`.
  - [x] `get_managed_playlists`, `detach_managed_playlist`.
  - [x] `tests/smoke-pairing.sh` (wired into CI full-stack).
- [x] `016_profile_setup_copy.sql` — applied to the target project.
  - [x] `sync_copy_profile_setup` (settings blobs + provider credentials).
  - [ ] No runtime smoke script yet (schema asserts only).
- [x] `017_profile_swap.sql` — applied to the target project.
  - [x] `sync_swap_profile_index` (profiles + all per-profile tables).
  - [ ] No runtime smoke script yet (schema asserts only).
- [x] `018_setup_and_sync_codes.sql` — applied to the target, live E2E green.
  - [x] `linked_devices` + `sync_effective_owner`; `get_sync_owner`/`can_access_user_data` follow a link.
  - [x] Sync codes: `generate_sync_code`, `get_sync_code`, `claim_sync_code`, `unlink_device(uuid)`,
        `sync_code_features_enabled` and the `sync_code_*` aliases. PIN is bcrypt-hashed, ten wrong
        PINs retire the code, one live code per account, no link chains.
  - [x] Provider catalog: `iptv_providers`, `iptv_provider_packages`, `iptv_provider_playlists`,
        `iptv_setup_codes`, `iptv_setup_redemptions`, all operator-only (no client grants).
  - [x] `preview_setup` (names only, anon), `redeem_setup` (P0001 codes the clients map),
        `device_redeem_setup` (hub twin of the web `/api/s/redeem`) and `claim_device_setup`.
  - [x] `iptv_setup_url_is_safe` URL guard; skipped services name `missing_login` / `invalid_url`.
  - [x] Idempotency: one redemption row per account, one per claim token.
  - [x] `tests/smoke-setup-codes.sh` (wired into CI full-stack) and
        `tests/e2e-target-setup-codes.sh` (hosted, creates and deletes its own users).
- [x] `019_party.sql` — applied to the target, live E2E green.
  - [x] `watch_parties`, `watch_party_members`, `watch_party_messages`; members are devices, seats are
        never deleted (chat keeps its author), removal is a permanent bar.
  - [x] All 14 RPCs answer in band (`party_not_found`, `party_full`, `removed`, `not_member`,
        `party_ended`, `rate_limited`, `sign_in_required`, `not_host`, `invalid_*`) instead of raising.
  - [x] Host role moves to the oldest live member; a party with no live member ends.
  - [x] Stale seats (no heartbeat in 10 minutes) are swept on the next heartbeat or join.
  - [x] Chat: 500-character cap, 10 messages per 10 seconds per seat, `(party, client_id)` idempotency.
  - [x] Playback is a Lamport sequence: an older `seq` never rolls the party back, and `host_only`
        drops a guest's playback.
  - [x] Realtime: the private `watch-party:<id>` channel is authorized by `realtime.messages`
        policies scoped to live membership.
- [x] `020_party_realtime_topic.sql` — applied to the target.
  - [x] Realtime evaluates the topic with a `realtime:` scheme prefix; the 019 parser rejected every
        real subscription (members included). 020 strips the prefix.
- [x] `022_linked_device_addons.sql` — applied to the target.
  - [x] The desktop pulls addons and plugins with a direct REST read, and both policies used
        `auth.uid()`, so a linked TV resolved every RPC surface and then saw no addons or plugins.
        Both now use `can_access_user_data(user_id)`; every other table was audited and keeps its rule.
- [x] `021_device_preferences.sql` — applied to the target, live E2E green.
  - [x] `device_setups` (client id + sha256 device binding + generation), `device_sources` (stable ids
        per account/profile/kind/ref) and `device_setup_preferences` (append-only choice log whose row
        id IS the revision the clients page by).
  - [x] `device_setup_create` (idempotent per binding, optional `p_copy_from` inheritance),
        `device_setup_restore` (generation bump), `device_setups_list`, `device_sources_list`
        (addons + media servers + IPTV playlists, `account_enabled` from the live row).
  - [x] `device_preferences_read`: snapshot when `p_cursor` is null, otherwise `id > cursor` pages
        pinned by `p_until`, `has_more` on a full page.
  - [x] `device_preference_write`: idempotent by mutation id, `{ok:false,error:conflict}` on a stale
        `p_expected_revision`, and raises the tokens the clients parse (`binding_replaced`,
        `setup_not_found`, `source_not_visible`).
  - [x] A removed source keeps its id but refuses new choices until it is live again.
  - [x] `tests/smoke-device-preferences.sh` (CI) + `tests/e2e-target-device-preferences.sh`.
- [x] `tests/assert-schema.sh` counts and lists updated for 012–036 (52 tables, 31 policies,
      37 migrations, 13 anon RPCs, 58 assertions) plus the extended grant/exposure hardening lists.
- [~] One smoke script per domain: IPTV, sports, pairing, setup codes, parties and device preferences
      are covered; 014, 016 and 017 are not (see Now).

## Phase 2 — Portal completion

- [x] Design system: one `h1` per page, one type scale and one space scale as tokens, control borders
      at ≥ 3:1, one accent focus ring, a placeholder contrast floor, and a reduced-motion path
      (ADR-0014–0017, 0019). Measured in Chromium at 1440/834/390; not yet part of a CI gate.
- [x] IPTV: playlist list/add/edit/delete/toggle with revision conflict handling.
- [x] IPTV: QR/web pairing page (`/pair`) and one-shot payload delivery.
- [x] Profiles: create primary profile / additional profile.
- [x] Profiles: copy settings + provider credentials between profiles.
- [x] Profiles: promote a profile to primary (server swap + portal action).
- [x] Sports: follows visible (read-only in the portal).
- [x] Announcements: banner on Overview.
- [ ] IPTV: EPG sources, overlay editor, managed-playlist controls.
- [ ] IPTV: seal playlist passwords and Stalker MACs with Vault (currently owner-scoped plaintext).
- [ ] Sports: follow/unfollow, reorder, preferences from the portal.
- [ ] Announcements: read state and admin authoring.
- [x] Party: create from a library title, join by code with preview, member list, host controls
      (host-only, remove, end) and polled chat — `portal/src/pages/PartyPage.tsx`.
- [ ] Settings: editable forms with guarded conflict handling (`40001`).
- [x] Profiles: delete, PIN management, and the APK's locked-profile switch gate.
- [x] Profiles: preset/custom avatar editing and uses-primary addons/plugins flags.
- [x] Profiles: create with an optional copy of another profile's setup and provider credentials.
- [x] Tools: clone profile from the portal (`sync_clone_profile`); Nuvio import stays the
      server-side `./nuvio import-account`. Stremio import and Simkl export are out of scope — the
      hub has no contract or stored OAuth token for them, so they are not surfaced in the portal.
- [x] Devices: review and revoke linked devices — `unlink_device(p_device_user_id)`, RLS read verified
      live (owner sees the link, another account sees nothing).
- [ ] Providers: read-only catalog view and setup-code issuance for provider packages (018 tables are
      operator-only today; codes are inserted by hand with `sha256`).
- [ ] Empty/loading/error states verified on every route.
- [ ] Route-level code splitting (bundle is ~491 KB gzip today).

## Phase 3 — Verification and hardening

- [ ] Contract replay tests with sanitized client payloads.
- [x] RLS matrix and cross-account isolation — `tests/e2e-target-security.sh` (20 tables, object
      attacks, profile scope 0/7, anon denial on 35 RPCs).
- [x] Linked-device boundary: a link shares the account through the RPCs, unlinking restores the
      device's own identity, and a code generated by a linked device still resolves to the account root
      (no chains).
- [x] Secret tests: playlist credentials are owner-only, and no list RPC carries them
      (`get_managed_playlists` asserted credential-free).
- [ ] SSRF tests for EPG/playlist URL validation: `iptv_setup_url_is_safe` guards provider payloads,
      but `sync_push_iptv_playlists` still accepts any URL a client sends.
- [ ] Linked-device boundary tests: a linked device can read/write the owner's rows, and an unlinked
      device cannot; a device cannot be linked into a chain.
- [ ] Playwright E2E: login, profile switch, IPTV add, library edit, TV pairing, backup.
- [ ] Visual checks at 390/834/1440.
- [x] `node scripts/check-contracts.mjs --strict` passes (no drift, no stale entries).
- [x] Contract checker detects generic `call<T>(…)` RPCs (this is how the six device-preference calls
      became visible).
- [x] Portal job and contract job are blocking in `.github/workflows/validate.yml` (the contract
      job enforces the hub side, since the native clients are not checked out in CI).

## Phase 4 — Release

- [ ] Publish multi-arch `unitas-portal` image; pin by digest.
- [ ] Compose production/hosted cutover; keep the legacy image switchable for one release.
- [ ] Backup → restore drill on a copy of the live project.
- [x] Deployment docs and operator runbook — `docs/operator-runbook.md` (migrations, switches, setup
      codes, linked devices, parties, backups, verification suites, troubleshooting, retention).
- [ ] Production smoke: auth, sync, IPTV, backup, TV login.

## Current gaps

- [x] No required client surface is missing: `node scripts/check-contracts.mjs` reports
      "Required client surface is fully implemented" and `--strict` exits 0.
- [x] Authenticated target E2E passed with a temporary admin-created user: profile creation, IPTV
      v2 push/pull, Radar push, announcements, pairing create/poll/submit; the user and rows were
      deleted afterwards.
- [x] Repeatable target E2E scripts for setup/sync codes (`tests/e2e-target-setup-codes.sh`).
- [x] Target E2E for watch parties, RPC and Realtime (`tests/e2e-target-party.sh`,
      `tests/e2e-target-party-realtime.mjs`).
- [ ] Repeatable target E2E scripts for the other domains (IPTV, sports, pairing, devices).
- [x] Profile deletion erases every profile-scoped table. `032` replaced the hand-written list in
      `delete_profile_scoped_data` with `nuvio_private.profile_scoped_tables` (27 tables, ordered so
      the source-before-event rule still holds) plus `profile_scope_exempt` (4, one reason each).
      Nine tables added after `011` — every IPTV and radar table, plus device sources and
      preferences — were never being erased, so a deleted profile kept its plaintext playlist
      passwords and Stalker MACs. `assert-schema.sh` now fails on an unclassified profile-scoped
      table and on any public table without RLS.
- [x] Function `EXECUTE` is deny-by-default (ADR-0027, migrations `035`/`036`). ADR-0003 was wrong:
      it measured the per-schema form of `ALTER DEFAULT PRIVILEGES ... REVOKE EXECUTE ... FROM
      PUBLIC`, which has nothing to subtract from the global default. The global revoke works, and
      on a hosted project a second revoke is needed for the schema-scoped `anon`/`authenticated`
      defaults. Both migrations assert the result from `pg_default_acl`, and the gate now enforces
      two invariants: no `public` function default grants `anon`/`authenticated`, and no function is
      reachable through the built-in `PUBLIC` default. Cost: every new RPC must be explicitly
      `GRANT`ed — a forgotten grant makes it dead, which surfaces immediately.
- [x] `/functions/v1` requires a credential on both topologies. Kong `key-auth` + ACL covers
      self-hosted; `Caddyfile.proxy` covers hosted. Verified live on the LAN hub: a request without
      `apikey` now returns 401 instead of answering.
- [x] Every edge function that acts on account data resolves the caller through
      `sync_effective_owner(uuid)`, the same primitive as `get_sync_owner()` in every `sync_*` RPC.
      `content-meta` read the linked device's own (empty) addon list, `provider-auth` saved
      credentials under the device's id, and `tracker-tv-logins-exchange` answered
      `403 owner_mismatch` to a linked TV. `034` grants `service_role` the call — `018`'s revoke
      from `PUBLIC` had removed it. `delete-account` stays on the raw uid on purpose.
- [x] Every profile-scoped table bounds `profile_id` to 1..6 (`033`, 16 tables). Two push RPCs
      accepted any integer and wrote rows no pull can read; the constraint fixes every write path,
      including the overloads, instead of one RPC at a time. Added `NOT VALID` so the migration
      cannot fail on rows the old path already wrote — run the counting query in the migration
      header, then `VALIDATE CONSTRAINT` per table.
- [x] RLS consistency audited. Every table the clients read over REST follows the link; the rest stay
      first-party on purpose (they are only written/read through `sync_*` RPCs). `022` fixed the two
      that were accidental (`addons`, `plugins`), and `assert-schema.sh` now fails if an `auth.uid()`
      policy comes back to either table.
- [ ] Audit existing sync surfaces so they emit `emit_sync_invalidation`; today
      `sync_get_surface_versions` only advances for surfaces that do.
- [ ] Playlist credentials are owner-scoped plaintext today; seal them in a follow-up migration.
- [ ] `sync_codes.code` is stored in plaintext so `get_sync_code` can re-show it; seal it (Vault or
      pgp_sym_encrypt) once the clients stop relying on repeat display.
- [x] `/functions/v1` requires a credential on **both** topologies. `kong.yml` covers the
      self-hosted stack; in hosted mode there is no Kong, so `Caddyfile.proxy` now returns 401
      for a `/functions/v1` request carrying neither `apikey` nor `Authorization`. Before this,
      `health-check` answered 200 and `radar-fixtures` answered unkeyed on the live LAN hub.
- [x] A truncated list says so. Library, Watched and Watch progress fetched fixed windows and
      rendered the fetched count as the account total ("500 items" for an account with 3,000).
      The footer now reads "500 of 3000 items" from `get_sync_overview`, Library and Watched gained
      a Load-more control (`p_offset` / `p_page_size`), and Watch progress — whose RPC takes a limit
      but no offset — states its cap. Note: the live deployment holds 1 library item and 20 watched
      items, so no window is reached yet and the path is unexercised outside its unit tests.
- [x] The client contract is checked in both directions. `check-contracts.mjs --db-functions`
      asserts that every RPC callable by `authenticated` appears in `contracts/client-rpcs.json`,
      and the schema gate feeds it the live catalog. Fifteen RPCs were undeclared — including the
      two RLS/Realtime policy predicates, which are granted because policies run as the caller,
      not because a client calls them.
- [x] The portal image builds from a clean context. `portal/.dockerignore` excludes `node_modules`,
      `dist`, `.env*` and logs; without it `COPY . .` ran after `npm ci` and overwrote the Linux
      install with the host's macOS `node_modules`, whose Vite/rolldown binaries are
      platform-specific. Verified by rebuilding `unitas-portal:local` and probing the deployed
      login; the image is built on this developer machine, which is where the failure occurred.
- [ ] A linked device shares the owner's whole account; there is no per-surface scope and the portal
      has no revoke surface (the TV can unlink itself).
- [ ] Party broadcast is a fast path only: when a client cannot subscribe (no Realtime policies on a
      deployment that forbids `CREATE POLICY` on `realtime.messages`), sync degrades to the heartbeat
      (2 minutes) and `watch_party_update`, and chat only refreshes on connect.
- [ ] `watch_party_members` rows accumulate per party (they are kept for chat authors); a party row
      is otherwise never pruned. Add retention once production usage is known.
- [ ] `device_setup_preferences` is an append-only log with no retention: it grows by one row per
      choice change. Add compaction (e.g. keep the newest row per slot older than 30 days) once real
      usage is known.
- [ ] `device_sources` keeps an id after a source is renamed or removed (by design); rows for sources
      that never come back are never pruned.
- [ ] Device source preferences have no portal page, on purpose: the portal is not a playback client, so
      a browser-scoped source switch would gate nothing. The 021 RPCs serve the desktop and TV apps.
- [ ] Unique-constraint edge: the same account redeeming a code by account *and* claiming a device
      redeem of the same code (only possible with `redemption_limit > 1`) collides on
      `iptv_setup_redemptions` (setup_code_id, user_id) and surfaces as a 500.

## Verification commands

```sh
# Portal
cd portal && npm run lint && npm run build && npm run test

# Contract: required surface complete; --strict also checks drift and stale entries
# (drift checks are skipped when the native client trees are absent, e.g. CI)
node scripts/check-contracts.mjs
node scripts/check-contracts.mjs --strict

# Hosted target: apply pending migrations, then the live end-to-end runs
sh scripts/hosted-migrate.sh
./tests/e2e-target-setup-codes.sh
./tests/e2e-target-party.sh
node tests/e2e-target-party-realtime.mjs
./tests/e2e-target-device-preferences.sh
./tests/e2e-target-security.sh

# Compose
docker compose --env-file .env.example -f compose.yml -f compose.local.yml config --quiet
docker compose --env-file .env.example -f compose.yml -f compose.hosted.yml config --quiet

# Database, once the local stack is running
docker compose up -d --wait
./tests/assert-schema.sh
./tests/smoke-workflows.sh
./tests/smoke-iptv.sh
./tests/smoke-sports.sh
./tests/smoke-pairing.sh
./tests/smoke-setup-codes.sh
./tests/smoke-party.sh
./tests/smoke-device-preferences.sh
./tests/smoke-security.sh
```

## Environment

- Portal dev: `http://127.0.0.1:5174`
- Target Supabase host: `<project-ref>.supabase.co`
- Migrations through `00000000000022` are applied to the target project.
- Portal-only overrides live in `unitas-hub/.env` (`UNITAS_SUPABASE_*`), dev values in `portal/.env.local`; neither is committed.
- `.env` is in hosted mode (`NUVIO_PROXY_MODE=hosted`), so `./nuvio up` / `migrate` do not apply here;
  use `scripts/hosted-migrate.sh`.
