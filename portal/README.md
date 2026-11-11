# Unitas portal

The self-hosted account portal for Unitas. React + TypeScript + Vite + Ant Design.

The portal talks to the same PostgREST RPCs as the native clients. It does not have a
private API. Anything the clients sync, the portal reads or writes through the same
contract.

## Local development

```sh
cd portal
cp .env.example .env.local
# fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

Open `http://localhost:5174`.

## Checks

```sh
npm run lint
npm run build
npm run test
```

## Production image

The Dockerfile builds the SPA, then serves it from Caddy on port `8080`. The entrypoint
writes `/config.js` from runtime environment variables, so the same image works against
any deployment:

| Variable | Purpose |
| --- | --- |
| `UNITAS_SUPABASE_URL` | Public Supabase/Kong URL |
| `UNITAS_SUPABASE_ANON_KEY` | Publishable key |
| `UNITAS_SITE_URL` | Public portal URL |
| `UNITAS_IPTV_BASE_URL` | Optional IPTV service base URL |

Build and run:

```sh
docker build -t unitas-portal .
docker run --rm -p 3000:8080 \
  -e UNITAS_SUPABASE_URL=http://localhost:8000 \
  -e UNITAS_SUPABASE_ANON_KEY=... \
  unitas-portal
```

## Layout

```text
src/
  api/        typed RPC wrappers and query hooks
  auth/       Supabase session and route guards
  components/ shared Ant Design UI
  lib/        query client, Supabase client, pure helpers (party codes, errors)
  pages/      one file per portal surface
  profiles/   active profile selection
  theme/      Ant Design tokens
  config/     runtime configuration
```

## Rules

- Ant Design is the only component system. No Tailwind, no raw card/table markup.
- Server state goes through TanStack Query. No fetching in `useEffect`.
- Use the RPC contract, not direct writes to sync-owned tables.
- Never render or log provider credentials.
