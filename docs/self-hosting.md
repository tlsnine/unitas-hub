# Self-hosting Nuvio

This guide takes you from an empty server to a running Nuvio backend that your
TV, phone, and browser can sign in to. Each step says what it does and how to
check that it worked. If something goes wrong, see
[Troubleshooting](#troubleshooting) at the end.

Everything runs in Docker containers. A single script, `./nuvio`, sets up,
starts, checks, backs up, and updates the deployment. Run every `./nuvio`
command from inside the folder you clone in step 1.

## Choose a setup

| Setup | Use it when | Who can connect |
| --- | --- | --- |
| [HTTPS with a domain](#https-with-a-domain) (recommended) | You own a domain or subdomain and the server has a public IP address | Any device, anywhere, over HTTPS |
| [Home network (LAN)](#home-network-lan-without-a-domain) | There is no domain, and every device is on the same home network as the server | Devices on that network, over plain HTTP |
| [Local test](#local-test-mode) | You want to try Nuvio on the server itself | Only the server, or your computer through an SSH tunnel |

You can start with one setup and switch later without losing data. See
[Change settings later](#change-settings-later).

If a web server such as Nginx, Traefik, or a hosting panel already uses ports
`80` and `443` on this machine, follow the domain setup with
[an existing reverse proxy](#use-an-existing-reverse-proxy).

## Before you start

You need:

- A 64-bit Linux server (`amd64` or `arm64`). We suggest at least 2 GB of RAM
  and 10 GB of free disk space
- A user account that can run `sudo`
- Docker Engine with Docker Compose v2
- `git`, `openssl`, and `curl`
- `sha256sum` (part of coreutils on every common Linux distribution), for backups
- `jq`, only if you plan to import an account from official Nuvio

### Install the tools

On Debian or Ubuntu:

```sh
sudo apt update
sudo apt install -y git openssl curl jq
```

Install Docker with Docker's official script (see
[docs.docker.com/engine/install](https://docs.docker.com/engine/install/) for
other methods):

```sh
curl -fsSL https://get.docker.com | sh
```

Let your user run Docker without `sudo`, then **log out and log back in** so
the change takes effect:

```sh
sudo usermod -aG docker "$USER"
```

After logging back in, check that both commands print a version:

```sh
docker version
docker compose version
```

If `docker version` reports `permission denied`, you have not logged out and
back in yet.

### Ports

The internal services (dashboard `3000`, API `8000`, PostgreSQL `5432` and
`6543`) listen only on the server's own `127.0.0.1` address. They are never
reachable from the network, so you do not need to block them. The only ports
other devices use are:

- `80` and `443` for HTTPS with a domain
- `8089` (or the port you choose) for the home network setup

## HTTPS with a domain

You need a domain or subdomain, such as `backend.example.com`, and a server
with a public IP address.

### 1. Point your domain at the server

At your DNS provider, create an `A` record (IPv4) or an `AAAA` record (IPv6)
for the server's public IP address:

```text
backend.example.com -> 203.0.113.10
```

DNS changes can take a few minutes to an hour to spread. Check them from the
server. This command must print the server's IP address:

```sh
dig +short backend.example.com
```

(Without `dig`, use `nslookup backend.example.com`.) Do not continue until
the address is correct. Otherwise the HTTPS certificate cannot be issued.

### 2. Open ports 80 and 443

The HTTPS certificate comes from Let's Encrypt, which must reach the server on
port `80`. Clients then connect on port `443`.

If the server uses `ufw`, allow SSH **first** so you do not lock yourself out,
then allow the web ports:

```sh
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

On a cloud server (AWS, Google Cloud, Azure, Oracle, Hetzner, DigitalOcean,
and so on), also allow TCP `80` and `443` in the provider's firewall or
security group. Many providers block them by default.

### 3. Download Nuvio

```sh
git clone https://github.com/tlsnine/unitas-hub
cd unitas-hub
```

Run every later command from this `unitas-hub` folder.

### 4. Configure Nuvio

Use your own hostname, without `https://` and without a trailing `/`:

```sh
./nuvio setup --domain backend.example.com
```

Setup:

- Checks that ports `80` and `443` are free. If another program uses them,
  setup names it and stops without changing anything (see
  [an existing reverse proxy](#use-an-existing-reverse-proxy)).
- Generates the passwords and keys for this deployment and saves them in
  `.env`. **Treat `.env` like a password file.** Anyone with it controls your
  backend.
- Asks whether to import an account from official Nuvio after the first
  start. Answer `N` if you are not sure. You can import later.

### 5. Start Nuvio

```sh
./nuvio up
```

The first start downloads the container images and builds the account
dashboard, so it can take 5 to 15 minutes. It then sets up the database and
requests the HTTPS certificate. It finishes with a health check. A successful
start ends like this:

```text
OK  Avatar catalog assets (... present, ... uploaded)
OK  Account Dashboard
OK  Backend Discovery
OK  Auth
OK  Database and REST API
OK  Storage
OK  Edge Functions
```

If `./nuvio up` stops with an error, read the last lines it printed, then see
[Troubleshooting](#troubleshooting). Running `./nuvio up` again is safe.

### 6. Get the connection details

```sh
./nuvio credentials
```

```text
Account dashboard:  https://backend.example.com
Backend URL:       https://backend.example.com
Discovery endpoint: https://backend.example.com/.well-known/nuvio
Publishable key:   <generated public key>
Studio:            disabled
```

The **Backend URL** and **Publishable key** are what Nuvio apps need. The
publishable key is meant to be public. The other secrets in `.env` (such as
`SERVICE_ROLE_KEY` and `POSTGRES_PASSWORD`) must never leave the server.

### 7. Create your account

Open the account dashboard URL in a browser, choose **Create account**, and
sign up with an email address and password. No confirmation email is needed.

Anyone who can reach the dashboard can create an account. Once you and your
household have accounts, you can close sign-ups. See
[Close sign-ups](#close-sign-ups).

Next, [connect your apps](#connect-nuvio-apps).

## Use an existing reverse proxy

If Nginx, Caddy, Traefik, or a hosting panel already uses ports `80` and
`443`, Nuvio can sit behind it. Replace step 4 above with:

```sh
./nuvio setup --domain backend.example.com --proxy external
./nuvio up
```

Nuvio then listens only on `http://127.0.0.1:8080`. Your existing proxy
handles HTTPS and must forward `backend.example.com` to that address. If
`8080` is taken, add `--proxy-port 18080` (or any free port) to the setup
command.

After configuring the proxy, check the public route:

```sh
./nuvio doctor
./nuvio credentials
```

[Use an existing reverse proxy](external-proxy.md) has ready-made Nginx,
Caddy, and Traefik configurations.

## Home network (LAN) without a domain

Use this when every device that uses Nuvio is on the same home network as the
server. Nuvio is served on one address, such as `http://192.168.1.20:8089`.

> **Plain HTTP warning:** traffic, including passwords, is not encrypted.
> Only use this on a network you control, such as your own home Wi-Fi. For
> anything else, use [HTTPS with a domain](#https-with-a-domain).

### 1. Give the server a fixed address

Find the server's address on your network:

```sh
hostname -I
```

The first address, often `192.168.x.x` or `10.x.x.x`, is the one to use. In
your router's settings, create a **DHCP reservation** (sometimes called a
*static lease*) for the server. If the address changes later, every app and
built APK stops connecting.

### 2. Download, configure, and start

```sh
git clone https://github.com/tlsnine/unitas-hub
cd unitas-hub
./nuvio setup --lan --lan-ip 192.168.1.20
./nuvio up
```

Replace `192.168.1.20` with your server's address. If you leave out
`--lan-ip`, setup detects the address, prints it, and stops if it cannot
detect one. To use a port other than `8089`, add `--lan-port PORT`.

If the server runs a firewall, allow the port from your network:

```sh
sudo ufw allow 8089/tcp
```

### 3. Check it from another device

From another computer on the same network:

```sh
curl http://192.168.1.20:8089/.well-known/nuvio
```

It must print a short JSON document with `backend_url` and `publishable_key`.
On the same network you can also open `http://192.168.1.20:8089` in a
browser to reach the account dashboard, and continue with
[step 6](#6-get-the-connection-details) of the domain setup.

This JSON document is also what `unitas-build` reads, so it can build a
ready-to-install APK from `--hub 192.168.1.20:8089` alone.

To serve a **hosted** Supabase project on one LAN address, see
[hosted-supabase.md](hosted-supabase.md#serve-it-on-the-lan).

## Local test mode

Local mode is for trying Nuvio on the server itself. Nothing is reachable from
the network.

```sh
git clone https://github.com/tlsnine/unitas-hub
cd unitas-hub
./nuvio setup
./nuvio up
./nuvio credentials
```

```text
Account dashboard: http://localhost:3000
Backend URL:       http://localhost:8000
```

To open the dashboard from your own computer, start an SSH tunnel to the
server and leave it running:

```sh
ssh -L 3000:localhost:3000 -L 8000:localhost:8000 user@server
```

Then browse to `http://localhost:3000`. Phones and TVs cannot use local mode.
Switch to a domain or LAN setup first (see
[Change settings later](#change-settings-later)).

## Connect Nuvio apps

Use the two values printed by `./nuvio credentials`:

- **Backend URL**: enter it exactly as printed
- **Publishable key**

Supported clients fetch both values from `<Backend URL>/.well-known/nuvio`.
See [Connect Nuvio apps](client-configuration.md) for each app and for manual
build settings.

## Change settings later

### Edit `.env`

Settings live in `.env`. After editing it, apply the change with:

```sh
./nuvio up
```

`./nuvio restart` is **not** enough: it restarts the containers with their
old settings.

### Add or change a domain

Point the domain at the server ([step 1](#1-point-your-domain-at-the-server)),
open the ports ([step 2](#2-open-ports-80-and-443)), then run:

```sh
./nuvio down
./nuvio set-domain backend.example.com
./nuvio up
./nuvio credentials
```

To use an existing reverse proxy instead, run
`./nuvio set-domain backend.example.com --proxy external`.

Your database, files, and secrets are kept. Apps may need to sign in again,
and APKs built for the old address must be rebuilt.

### Run setup again

`./nuvio setup` refuses to run when `.env` exists, so that it never replaces
your secrets by accident. To switch setups (for example from LAN to a
domain), add `--force`:

```sh
./nuvio setup --force --domain backend.example.com
./nuvio up
```

`--force` saves the old file as `.env.bak.<date>` and keeps the generated
passwords and keys and any API keys you added. Other hand edits to `.env` are
not copied over. Compare them with the backup file.

## Optional features

Add any of these to `.env`, then run `./nuvio up`.

| Setting | What it does |
| --- | --- |
| `TMDB_API_KEY=<v3 key>` | Groups movies in the same TMDB collection (for example, all *Lord of the Rings* films) into one library row. Without it, users can still add their own key on the dashboard's **Services** page. |
| `THESPORTSDB_API_KEY=<key>` | Makes Sports Centre search and fixtures reliable. Without it, a shared test key is used. |
| `DEFAULT_CATALOG_URL=<url>` | The default catalog for new users. You can also set it with `./nuvio setup --catalog-url URL`. |

### Close sign-ups

After everyone who needs an account has one, stop new sign-ups by setting
this in `.env`:

```sh
DISABLE_SIGNUP=true
```

Then run `./nuvio up`. Existing accounts keep working.

### Import an account from official Nuvio

```sh
./nuvio import-account
```

This copies an existing Nuvio Cloud account into your server. It needs `jq`.

## Backups, restore, and updates

### Back up

```sh
./nuvio backup
```

This briefly stops the services (the database keeps running), saves the
database and uploaded files, starts everything again, and prints the backup
folder, for example `backups/nuvio-20261215T120000Z-a1b2c3`.

A backup on the same disk does not survive a disk failure. Copy the
`backups/` folder **and** `.env` to another machine regularly. Without
`.env`, a restored server cannot use the old keys, and apps need to be set up
again.

Where the data lives:

| Data | Location |
| --- | --- |
| Database | `volumes/db/data/` |
| Uploaded files | Docker volume `unitas_storage-data` |
| Secrets and settings | `.env` |
| Backups | `backups/` |

### Restore

Restoring **replaces** all current data with the backup. Nuvio first takes a
safety backup automatically.

```sh
./nuvio restore backups/nuvio-20261215T120000Z-a1b2c3 --yes
```

A backup can only be restored into a Nuvio version that is the same or newer.
Update first if restore reports a newer schema.

### Update

Back up first, then download and apply the new version:

```sh
./nuvio backup
git pull --ff-only
./nuvio pull
./nuvio up
```

`./nuvio up` applies any database changes and rebuilds the dashboard. If
`git pull` complains about local changes, you edited a tracked file. Settings
belong in `.env`, which `git pull` never touches.

## Common commands

| Command | Purpose |
| --- | --- |
| `./nuvio up` | Start, apply updates and `.env` changes, and run health checks |
| `./nuvio down` | Stop Nuvio. All data is kept |
| `./nuvio restart` | Restart the containers without reloading `.env` |
| `./nuvio status` | Show whether each service is running and healthy |
| `./nuvio logs [SERVICE]` | Follow logs. Press `Ctrl+C` to stop |
| `./nuvio doctor` | Check the dashboard, discovery, auth, database, storage, and functions |
| `./nuvio credentials` | Show the connection details |
| `./nuvio backup` | Back up the database and uploaded files |
| `./nuvio restore DIR --yes` | Replace all data with a backup |
| `./nuvio help` | List every command and option |

## Troubleshooting

Start with `./nuvio status` to see which service is unhealthy, then
`./nuvio logs SERVICE` (for example `./nuvio logs caddy` or `./nuvio logs
auth`) to see why.

| Problem | Cause | Fix |
| --- | --- | --- |
| `permission denied while trying to connect to the Docker daemon socket` | Your user is not in the `docker` group yet | Run `sudo usermod -aG docker "$USER"`, log out, and log back in |
| `Port 80 is already in use by ...` during setup | Another web server owns ports 80/443 | Stop that program, or use [an existing reverse proxy](#use-an-existing-reverse-proxy) |
| `.env already exists; setup will not overwrite it` | Setup has already run | Use `./nuvio set-domain`, edit `.env`, or rerun with `--force` (see [Run setup again](#run-setup-again)) |
| `domain must be a valid hostname` | The domain includes `https://`, a path, or a port | Pass only the name, such as `backend.example.com` |
| `could not detect this server's LAN address` | The network address could not be read | Pass it yourself: `--lan-ip 192.168.1.20` |
| The browser shows a certificate error, or `./nuvio up` fails at `Account Dashboard` | DNS does not point at this server yet, or port 80/443 is blocked | Check `dig +short <domain>` and both firewalls, wait a few minutes, then rerun `./nuvio up`. `./nuvio logs caddy` shows the certificate error |
| `Backend discovery URL does not match SUPABASE_PUBLIC_URL` | URLs in `.env` were edited by hand and no longer agree | Use `./nuvio set-domain` or `./nuvio setup --force ...` instead of editing the URLs |
| A TV or phone cannot connect (LAN) | Wrong IP, the server's IP changed, a firewall blocks the port, or the device is on a guest network | Run the `curl` check from [step 3](#3-check-it-from-another-device) on another device. Set a DHCP reservation |
| A change in `.env` has no effect | `./nuvio restart` was used | Run `./nuvio up` |
| The dashboard says the backend is not ready | Database updates did not finish | Run `./nuvio up` again and read its output |

For deeper operational topics (migrations, feature switches, verification
suites), see the [operator runbook](operator-runbook.md).
