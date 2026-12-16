# Caveat and Notes

This is my vision of the official Nuvio backend with some QoL changes that I'm looking for. 
It's designed to be largely compatible with the official Nuvio clients along with most of the forks for the basics. 
However, a lot of the forks have started including a bunch of new features that may or may not be included in this build at this time.
That said, there are provisions for IPTV playlist management. 
You can check https://github.com/tlsnine/unitas-hub/blob/main/docs/unitas-schema.md to see which tables are already included. 

Will it work for you? Yeah. Probably. I guess, but YMMV and like everyone else, I'm not responsible for anything bad to your server/code/pizza/haircut/etc. 

Also, I'm not taking any fix requests.  
I expect you to pull a copy of this repo and mess around with it yourself.  
If you want to open up your repo and make it a collaborative project with others, have at it, but maybe give a quick shoutout to me in your notes.  

My coding is crap so various LLMs have been heavily used to assist me; especially regarding code security.
To the best of my ability, this project is likely safe enough for private hosting as long as the other touch points such as domain and server configs are solid.

Even though you can host everything locally, including Supabase and such, I strongly suggest signing up for a free Supabase account and let them deal with all that extra stuff.

Guess that's it for now. Hope this helps someone out. Have fun!

# Self-hosting Nuvio

Run Nuvio on your own server with Docker Compose. The deployment includes the
backend, account dashboard, authentication, sync, and storage services.

This project is for users who prefer to keep their Nuvio account, library, and
synced data on infrastructure they control. The official Nuvio-hosted backend
is `https://api.nuvio.tv`. Self-hosted deployments are intended for personal
use. We do not recommend connecting to unofficial public backends operated by
third parties, as Nuvio cannot verify or support those services.

## Get started

**New to self-hosting? Start with the
[complete self-hosting guide](docs/self-hosting.md).** It walks you through
preparing a Linux server, installing Docker, choosing between a domain and a
home-network setup, creating your account, connecting apps, backups, updates,
and troubleshooting.

### Quick start (experienced users)

You need a 64-bit Linux server with Docker Engine and Compose v2, `git`,
`openssl`, and `curl`. You also need a DNS record pointing at the server, and
TCP `80`/`443` free (or see the [existing reverse proxy](docs/external-proxy.md)
guide).

```sh
git clone https://github.com/tlsnine/unitas-hub
cd unitas-hub
./nuvio setup --domain nuvio.example.com    # or: --lan --lan-ip 192.168.1.20
./nuvio up
./nuvio credentials
```

Open the printed dashboard address to create an account. Enter the Backend
URL in Nuvio apps. Supported apps read the rest from
`<Backend URL>/.well-known/nuvio` (see [Connect Nuvio apps](docs/client-configuration.md)).

### Docker naming

The Compose project is `unitas-hub`. Containers are named `unitas-*` and
volumes `unitas_*`. Older releases used `nuvio-*` names. `./nuvio up` upgrades
them automatically: old containers are retired, and volumes are copied to their
`unitas_*` names. The old volumes are kept as a rollback copy.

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
