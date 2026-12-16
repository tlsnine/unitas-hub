# Run Nuvio on hosted Supabase

The default deployment runs Supabase locally with Docker. This mode keeps only
the account dashboard on your machine and uses a hosted Supabase project for
Auth, PostgREST, Storage, Realtime, Edge Functions, and PostgreSQL.

Use it when you want the data in a Supabase project you control, but do not
want to operate the database and API containers yourself.

## What runs where

| Component | Hosted mode |
| --- | --- |
| Auth, REST, Storage, Realtime, Edge Functions, PostgreSQL | Hosted Supabase project |
| Account dashboard | Local Docker container |
| `./nuvio up`, `./nuvio migrate`, `./nuvio backup` | Not used |
| `./nuvio credentials` | Still works |

The bundled Caddy gateway, Kong, Studio, and the local PostgreSQL volumes are
not used. Clients are configured with the project's own Backend URL and
publishable key directly. If you would rather have one LAN address that answers
both the portal and the API — the shape a TV or phone needs — add the proxy
overlay described in [Serve it on the LAN](#serve-it-on-the-lan).

## 1. Create the project

Create a Supabase project and collect:

- the project URL, such as `https://abcdefghijklmnop.supabase.co`
- the publishable (anon) key, in `sb_publishable_...` form
- the secret (service role) key, in `sb_secret_...` form
- the database password
- the project region

## 2. Configure `.env`

```dotenv
NUVIO_PROXY_MODE=hosted
SUPABASE_PROJECT_REF=<project-ref>
SUPABASE_PUBLIC_URL=https://<project-ref>.supabase.co
API_EXTERNAL_URL=https://<project-ref>.supabase.co
ANON_KEY=sb_publishable_...
SERVICE_ROLE_KEY=sb_secret_...
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
```

### Database connection

`db.<project-ref>.supabase.co` only has an IPv6 address on new projects. Use the
**session pooler** instead, which is IPv4 and supports the DDL in
`database/migrations`:

```dotenv
POSTGRES_HOST=aws-1-<region>.pooler.supabase.com
POSTGRES_PORT=5432
POSTGRES_DB=postgres
POSTGRES_USER=postgres.<project-ref>
POSTGRES_PASSWORD=<database-password>
NUVIO_DATABASE_URL=postgresql://postgres.<project-ref>:<database-password>@aws-1-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

The transaction pooler (port `6543`) cannot run migrations. The region and the
`aws-0`/`aws-1` prefix are visible in the dashboard connection string; a wrong
host answers with `Tenant or user not found`.

## 3. Apply the schema

```sh
sh scripts/hosted-migrate.sh
```

`psql` is not required on the host. If it is missing, the script re-runs itself
inside a temporary `postgres:17-alpine` container with the repo mounted
read-only; Docker is already required for the portal. Temporary migration patches
stay in the container's `/tmp`.

This applies `database/migrations/*.sql` in order, records versions in
`nuvio_migrations.schema_migrations`, and writes
`nuvio_private.instance_settings.default_catalog_url` from
`DEFAULT_CATALOG_URL`.

A hosted project only exposes the `postgres` role, which is not a member of
`supabase_admin` and is not a superuser. The script therefore patches two
statements at apply time and leaves the committed migrations untouched:

- `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin` becomes `FOR ROLE postgres`
- the function-level `nuvio.skip_profile_defaults` setting is applied from
  inside `sync_restore_account_backup` instead of with `ALTER FUNCTION ... SET`

## 4. Seed the avatar catalog

```sh
sh scripts/hosted-seed-avatars.sh
```

Uploads `assets/avatars/*` into the public `avatars` bucket created by the
storage migration.

## 5. Deploy the edge functions

The quickest way is the bundled script. It reads the project ref from `.env`
and needs a Management API token for an owner or admin account (or an
interactive `supabase login` as the owner):

```sh
export SUPABASE_ACCESS_TOKEN=sbp_...
./scripts/hosted-deploy-functions.sh
```

To deploy them by hand instead:

The functions live in `volumes/functions`, and `supabase/functions/<name>`
symlinks point at them. `volumes/functions/main` is the self-hosted Kong router
and is not deployed.

```sh
supabase login
supabase link --project-ref <project-ref>
supabase functions deploy health-check
supabase functions deploy delete-account
supabase functions deploy tv-logins-exchange
supabase functions deploy tracker-tv-logins-exchange
supabase functions deploy content-meta
supabase functions deploy content-search
supabase functions deploy provider-auth
supabase functions deploy radar-fixtures
```

JWT verification per function is declared in `supabase/config.toml`. The public
entry points (`health-check`, `tv-logins-exchange`,
`tracker-tv-logins-exchange`) reject JWT verification because they authorize the
caller themselves. `content-meta` keeps JWT verification on and also checks the
session itself. Franchise grouping works with either a hub-level function secret
or a key saved per profile on the portal's Services page; the secret wins when
both exist. To cover every profile without asking each user for a key:

```sh
supabase secrets set TMDB_API_KEY=<v3 key>
# Optional, only for Premiumize device sign-in:
supabase secrets set PREMIUMIZE_CLIENT_ID=<client id>
# Optional, Sports Centre fixtures/search (defaults to the TheSportsDB test key):
supabase secrets set THESPORTSDB_API_KEY=<key>
```

The CLI account must be a member of the organization that owns the project.
Otherwise `supabase link` fails with "Your account does not have the necessary
privileges to access this endpoint".

## 6. Start the dashboard

```sh
docker compose -f compose.hosted.yml up -d
./nuvio credentials
```

The dashboard listens on `http://localhost:3000`. Point Nuvio clients at the
Backend URL and publishable key printed by `./nuvio credentials`.

## 7. Configure the hosted project

These are project settings, not `.env` values:

- **Authentication → URL Configuration**: Site URL and redirect URLs for the
  dashboard origin.
- **Authentication → Providers → Email**: disable "Confirm email", or configure
  SMTP. Hosted projects confirm email by default, unlike the local deployment.
- **Authentication → Sign In / Providers**: enable anonymous sign-ins if your
  clients rely on them.
- **API → Exposed schemas**: `public, graphql_public`. Add `storage` only if a
  client queries the `storage` schema over REST.

## Serve it on the LAN

Hosted mode leaves clients pointed at the project's `*.supabase.co` hostname and
puts the dashboard on `localhost:3000`. Those are two addresses a TV or phone on
the network cannot use, and a client built against the project hostname bakes it
in. `compose.hosted-lan.yml` puts Caddy in front of both, so one origin answers
the portal, the project's API, and the discovery document client builds read:

```sh
# .env
COMPOSE_FILE=compose.hosted.yml:compose.hosted-lan.yml
NUVIO_LAN_PORT=8089
UNITAS_UPSTREAM=https://<project-ref>.supabase.co
UNITAS_PUBLIC_URL=http://192.0.2.10:8089
UNITAS_PUBLIC_KEY=<publishable key>
UNITAS_SUPABASE_URL=http://192.0.2.10:8089
UNITAS_SITE_URL=http://192.0.2.10:8089
SUPABASE_PUBLIC_URL=http://192.0.2.10:8089
```

```sh
docker compose up -d --wait
curl -s http://192.0.2.10:8089/.well-known/nuvio
```

Requests to `/auth/v1`, `/rest/v1`, `/graphql/v1`, `/realtime/v1`,
`/storage/v1` and `/functions/v1` are forwarded to `UNITAS_UPSTREAM` untouched,
including their `apikey` and bearer token, so nothing about the client contract
changes. Everything else is the portal.

Three things to know:

- The hosted project does not publish `/.well-known/nuvio` — it answers 404 — so
  the front door answers it with the address the client used. Building a client
  against the project's own hostname would bake in `*.supabase.co` instead.
- Caddy rewrites `Host` to the upstream. Supabase's edge answers 403 to a
  request whose `Host` is not the project's, and an ordinary reverse proxy
  forwards the client's `Host` by default.
- Plain http means anything on that network can read and write the project with
  the publishable key, and authentication emails still link to the project's
  configured Site URL (Dashboard → Authentication → URL Configuration), not to
  this address.

## Updating a hosted deployment

The dashboard image and the backend are deployed separately. A `git pull` changes
neither, so all three steps are required after one:

```sh
sh scripts/hosted-migrate.sh                        # schema
./scripts/hosted-deploy-functions.sh <project-ref>  # edge functions
docker compose -f compose.hosted.yml up -d --build  # dashboard image
```

Skipping the function step is the easy one to miss: a freshly pulled dashboard
calls endpoints the project does not have yet, and every request answers 404
(`functions/v1/<name>` in the browser console). `./nuvio up` is not part of this
flow — it drives the local Docker stack, which a hosted deployment does not have.

## Limitations

- Keep `SERVICE_ROLE_KEY`/`SUPABASE_SECRET_KEY` and the database password on the
  server. Only the publishable key is safe in clients.
- `./nuvio up`, `down`, `migrate`, `backup`, `restore`, `doctor`, and
  `import-account` drive the local Docker stack and are not supported in this
  mode.
- Rotating the secret key or the database password requires updating `.env` and
  restarting the dashboard container.
