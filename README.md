# Self-hosting Nuvio

Run Nuvio on your own server with Docker Compose. The deployment includes the
backend, account dashboard, authentication, sync, and storage services.

This project is for users who prefer to keep their Nuvio account, library, and
synced data on infrastructure they control. The official Nuvio-hosted backend
is `https://api.nuvio.tv`. Self-hosted deployments are intended for personal
use. We do not recommend connecting to unofficial public backends operated by
third parties, as Nuvio cannot verify or support those services.

## Docker naming

The Compose project is `unitas-hub`, while containers use explicit `unitas-*`
names and named volumes use the `unitas_*` prefix. Upgrading from older releases
that used `nuvio-*` is automatic on `./nuvio up`: old containers are retired,
persistent volumes are copied to their `unitas_*` names, and the old volumes are
retained as a rollback copy.

## Deployment

The recommended deployment uses HTTPS with a domain. Each client then has one
stable Backend URL, with a certificate trusted by browsers, phones, and TVs.

### Requirements

- A 64-bit Linux server (`amd64` or `arm64`)
- Docker Engine with Docker Compose v2
- Git, OpenSSL, and curl
- A domain or subdomain pointed at the server
- TCP ports `80` and `443` available for bundled Caddy, or an existing HTTPS
  reverse proxy

Create an `A` or `AAAA` record such as `backend.example.com`, then run:

```sh
git clone https://github.com/tlsnine/unitas-hub
cd unitas-hub
./nuvio setup --domain backend.example.com
./nuvio up
./nuvio credentials
```

Once Nuvio starts, open `https://backend.example.com` for the account
dashboard. Enter that same address as the Backend URL in Nuvio clients. Caddy
handles HTTPS and sends dashboard and API requests to the correct services.

Supported clients can use the discovery endpoint at
`https://backend.example.com/.well-known/nuvio`. See
[Connect Nuvio apps](docs/client-configuration.md) for details.

New to self-hosting? The [self-hosting guide](docs/self-hosting.md) walks
through installing Docker, DNS, firewalls, a home-network (LAN) setup without
a domain, backups, updates, and troubleshooting.

## Existing reverse proxy

If Nginx, Caddy, Traefik, or a hosting panel already uses ports `80` and `443`,
run Nuvio behind that proxy:

```sh
./nuvio setup --domain backend.example.com --proxy external
./nuvio up
```

Point the proxy at `http://127.0.0.1:8080`, then run `./nuvio doctor`. In this
mode, the existing proxy manages the HTTPS certificates. See
[Use an existing reverse proxy](docs/external-proxy.md) for example
configurations and instructions for running Traefik in Docker.

## Local setup

Use local mode for testing on the server itself or through an SSH tunnel:

```sh
git clone https://github.com/tlsnine/unitas-hub
cd unitas-hub
./nuvio setup
./nuvio up
./nuvio credentials
```

The dashboard is available at `http://localhost:3000`, and the backend is at
`http://localhost:8000`. Both listen only on the server's localhost interface.

## Account portal

The account portal is the Ant Design app in [`portal/`](portal/). `./nuvio up` builds it
from source, and Caddy serves it at the dashboard address. It talks to the same
PostgREST RPCs as the clients.

```sh
cd portal
npm ci
npm run dev   # http://localhost:5174
```

Set `UNITAS_SUPABASE_URL` and `UNITAS_SUPABASE_ANON_KEY` for the container, or
`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `portal/.env.local` for the dev server.
The `UNITAS_*` values override the stack's `SUPABASE_PUBLIC_URL` / `ANON_KEY` for the
portal only; leave them empty to use the bundled backend.

Program status and next steps: [TODO.md](TODO.md).

## Guides

- [Self-hosting guide](docs/self-hosting.md)
- [Operator runbook](docs/operator-runbook.md)
- [Run Nuvio on hosted Supabase](docs/hosted-supabase.md)
- [Use an existing reverse proxy](docs/external-proxy.md)
- [Connect Nuvio apps](docs/client-configuration.md)
- [Architecture](docs/architecture.md)
- [Security](SECURITY.md)

## License

Licensed under the Apache License 2.0. See [LICENSE](LICENSE) and
[NOTICE](NOTICE).
