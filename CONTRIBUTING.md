# Contributing

Short version: `main` is the only branch, commits follow Conventional
Commits, and every change has to pass the same gates CI runs.

## Set up

```sh
git clone <this repository> unitas-hub
cd unitas-hub
cp .env.example .env
./scripts/generate-secrets.sh
./nuvio up            # local stack: migrations, avatars, doctor
cd portal && npm ci   # portal dependencies
```

Hosted mode (`.env` with `NUVIO_PROXY_MODE=hosted`) does not run `./nuvio up`;
apply schema changes with `sh scripts/hosted-migrate.sh` instead.

Enable the repository's hooks once per clone:

```sh
git config core.hooksPath .githooks
```

- `.githooks/pre-commit` runs the cheap checks before a commit (env files,
  migration names, shell syntax, executable bits, the hub-side contract check).
- `.githooks/pre-push` refuses to rewrite or delete `main`. GitHub does not offer
  branch protection or rulesets on a private repository without a paid plan, so
  this is the guard against an accidental force-push. Intended rewrites need
  `git push --no-verify`.

CI runs the full matrix; the hooks only catch what is fast and local.

## Gates

Run what your change touches. CI runs all of it.

```sh
# schema, policies, grants, hardening
./tests/assert-schema.sh            # needs the local stack
node scripts/check-contracts.mjs --strict

# scripts stay POSIX
for f in nuvio scripts/*.sh tests/*.sh; do sh -n "$f"; done

# portal
cd portal && npm run lint && npm run build && npm run test

# hosted-only end-to-end suites (create and delete their own users)
sh scripts/hosted-migrate.sh
./tests/e2e-target-setup-codes.sh
./tests/e2e-target-device-preferences.sh
./tests/e2e-target-party.sh
node tests/e2e-target-party-realtime.mjs
./tests/e2e-target-security.sh
```

## Commits

Conventional Commits, imperative mood, one logical change per commit:

```
fix: keep the party channel readable under the realtime topic prefix
feat(portal): issue a sync code for a TV
chore: pin dependabot to the two ecosystems this repo uses
```

Common types: `feat`, `fix`, `test`, `docs`, `chore`, `refactor`, `perf`.
A scope is optional and names the area (`portal`, `db`, `ci`, `docs`).
Explain *why* in the body when the diff does not make it obvious; never commit
a change that leaves `main` failing.

## Database changes

1. Add a new file `database/migrations/NNNNNNNNNNNNNN_slug.sql`. Never edit a
   migration that has been applied anywhere — add the next number instead.
2. Keep the file idempotent where it can be re-run, record its version in
   `nuvio_migrations.schema_migrations`, and end with
   `NOTIFY pgrst, 'reload schema';`.
3. Every `SECURITY DEFINER` function must set
   `search_path = pg_catalog, public, auth, extensions, pg_temp`.
4. Grant nothing to `anon` by default. If a function must be public, add it to
   the exact allow-list in `tests/assert-schema.sh` in the same commit.
5. Update the counts and lists in `tests/assert-schema.sh` (tables, policies,
   migrations, RPC names) — they are hard-coded on purpose.
6. Add or extend a smoke suite for the new surface, and a hosted end-to-end
   suite if the behaviour depends on real Auth/Realtime.
7. If the change alters what the native clients call, update
   `contracts/client-rpcs.json` in the same commit and run
   `node scripts/check-contracts.mjs --strict`.

## Secrets

`.env` and `.env.*` are ignored and must stay that way; `.env.example` carries
placeholders only. The one literal key in the repository is the public
`sb_publishable_...` catalogue key, allow-listed in `.gitleaks.toml`. Never
commit a service-role key, JWT secret, provider credential, or a database dump:
CI runs gitleaks over the whole history.

## Pull requests

Keep them reviewable: one concern per PR, a body that says what changed and how
it was verified, and screenshots for portal changes. The PR template lists the
gates; tick the ones your change actually needs.
