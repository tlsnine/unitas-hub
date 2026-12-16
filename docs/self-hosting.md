# Self-hosting Nuvio: the complete guide

This guide takes you from an empty server to a running Nuvio backend that your
TV, phone, and browser can sign in to. You don't need to be a server
expert. You do need to be comfortable copying commands into a terminal.

Each step says what it does and how to check that it worked. If something goes
wrong, look in [Troubleshooting](#troubleshooting) first.

## Contents

1. [How it works](#how-it-works)
2. [Choose a setup](#choose-a-setup)
3. [Prepare the server](#prepare-the-server)
4. [Setup A: HTTPS with a domain](#setup-a-https-with-a-domain)
5. [Setup B: Home network without a domain](#setup-b-home-network-without-a-domain)
6. [Setup C: Local test](#setup-c-local-test)
7. [Create your account](#create-your-account)
8. [Connect your apps](#connect-your-apps)
9. [Keep it safe](#keep-it-safe)
10. [Backups and restore](#backups-and-restore)
11. [Updates](#updates)
12. [Change settings later](#change-settings-later)
13. [Optional features](#optional-features)
14. [Command reference](#command-reference)
15. [Troubleshooting](#troubleshooting)
16. [Uninstall](#uninstall)

## How it works

Nuvio's backend stores your accounts, profiles, library, watch progress, and
settings, and keeps them in sync between your devices. It runs in **Docker**,
a tool that runs each part of the backend in its own isolated container, so
you don't install the parts one by one.

One script, `./nuvio`, does everything: setup, start, health checks, backups,
and updates. Run every `./nuvio` command from inside the `unitas-hub` folder
you download in the setup steps.

Your server will run:

- **The account dashboard**: a website where you create accounts, manage
  profiles, and approve TV sign-ins
- **The backend API**: what the Nuvio apps talk to
- **A database and file storage**: your data, kept on your server's disk

## Choose a setup

| | **A. HTTPS with a domain** | **B. Home network** | **C. Local test** |
| --- | --- | --- | --- |
| Best for | Most people | A home server, no domain | Trying it out |
| Devices that can connect | Any device, anywhere | Only devices on your home Wi-Fi/network | Only the server itself |
| Needs a domain name | Yes | No | No |
| Encrypted (HTTPS) | Yes | **No** | No |
| Typical server | A rented cloud server (VPS), or a home server with port forwarding | A home PC, mini PC, NAS, or Raspberry Pi | Any |

If you're unsure, choose **A** on a small rented cloud server. It is the
simplest setup that works everywhere, and the certificate is handled for you.

You can switch setups later without losing data. See
[Change settings later](#change-settings-later).

## Prepare the server

### What you need

- **A 64-bit Linux server.** Ubuntu 22.04/24.04 LTS or Debian 12 is
  recommended. Raspberry Pi 4/5 works with the **64-bit** Raspberry Pi OS.
- **At least 2 GB of RAM and 10 GB of free disk space.** 4 GB of RAM is more
  comfortable. These are suggestions, not measured minimums.
- **A user account that can run `sudo`.** Not `root` directly.
- **A way to type commands on it.** Either the server's own terminal, or SSH
  from your computer (`ssh yourname@server-address`).

Windows and macOS are not supported as servers. Use a Linux machine or a
Linux VPS.

### Step 1: Install the basic tools

On **Ubuntu or Debian** (including Raspberry Pi OS):

```sh
sudo apt update
sudo apt install -y git openssl curl jq dnsutils
```

On **Fedora, Rocky, or AlmaLinux**:

```sh
sudo dnf install -y git openssl curl jq bind-utils
```

### Step 2: Install Docker

Docker's official install script works on all of the distributions above:

```sh
curl -fsSL https://get.docker.com | sh
```

For other methods, see
[docs.docker.com/engine/install](https://docs.docker.com/engine/install/).
Use Docker **Engine**, not Docker Desktop.

On Fedora, Rocky, or AlmaLinux, also start Docker and turn it on at boot:

```sh
sudo systemctl enable --now docker
```

### Step 3: Let your user run Docker

```sh
sudo usermod -aG docker "$USER"
```

Now **log out and log back in**, or close your SSH session and reconnect. The
change only applies to new sessions.

### Step 4: Check that it worked

```sh
docker version
docker compose version
```

Both commands must print version information with no errors.

- `permission denied`: you haven't logged out and back in yet.
- `docker: 'compose' is not a docker command`: your Docker is too old. Install
  it again with the script from step 2.

Now continue with the setup you chose: [A](#setup-a-https-with-a-domain),
[B](#setup-b-home-network-without-a-domain), or [C](#setup-c-local-test).

## Setup A: HTTPS with a domain

You need a domain or subdomain you control, for example `nuvio.example.com`.
Cheap domains cost a few dollars a year from any domain registrar. A
subdomain of a domain you already own works just as well.

### A1. Make sure the server is reachable from the internet

**On a rented cloud server (VPS):** it already has a public IP address. It
is shown in your provider's control panel. Skip to [A2](#a2-point-your-domain-at-the-server).

**On a server at home:** three things must be true.

1. **Your home connection has a real public IP address.** Many internet
   providers, especially mobile and fiber providers, put customers behind
   *CGNAT*: one shared address that cannot accept incoming connections. To
   check, compare the "WAN" or "Internet" IP address on your router's status
   page with the address shown at a site such as `ifconfig.me`. If they
   differ, or the router's address starts with `100.64`–`100.127`, `10.`, or
   `192.168.`, you are behind CGNAT. Setup A won't work at home. Use a
   cheap VPS instead, ask your provider for a public IP, or use
   [Setup B](#setup-b-home-network-without-a-domain).
2. **Your router forwards ports 80 and 443 to the server.** In your router's
   settings, look for *Port forwarding* (sometimes *Virtual server* or *NAT*).
   Forward TCP port `80` and TCP port `443` to the server's local address.
   [B1](#b1-give-the-server-a-fixed-address) shows how to find that address
   and keep it from changing.
3. **Your domain follows your home IP if it changes.** Most home connections
   get a new public IP now and then. Use a *dynamic DNS* (DDNS) service, which
   many routers and domain providers have built in, so your domain always
   points at the current address.

### A2. Point your domain at the server

At your domain provider's DNS settings, create a record:

| Type | Name | Value |
| --- | --- | --- |
| `A` | `nuvio` (for `nuvio.example.com`) | your server's public IPv4 address |

If your server has an IPv6 address, you can also add an `AAAA` record with
it. Leave out the `AAAA` record if you're not sure. A wrong one breaks HTTPS.

If your DNS provider offers a "proxy" or "CDN" mode (for example Cloudflare's
orange cloud), **turn it off** for this record. Use "DNS only".

DNS changes take from a few minutes to an hour to spread. Check from the server:

```sh
dig +short nuvio.example.com
```

It must print your server's public IP address. **Don't continue until it
does.** Otherwise the HTTPS certificate can't be issued.

### A3. Open ports 80 and 443

Nuvio gets a free HTTPS certificate from Let's Encrypt. Let's Encrypt must
reach your server on port `80` or `443`, and your apps connect on port `443`.

- **Cloud server:** in your provider's control panel, find the *firewall*,
  *security group*, or *network rules*. Allow incoming TCP `80` and TCP `443`.
  Many providers (AWS, Google Cloud, Azure, Oracle) block them by default.
- **Home server:** the port forwarding from [A1](#a1-make-sure-the-server-is-reachable-from-the-internet)
  is enough.

You don't need to change `ufw` or `firewalld` on the server for these ports.
Docker manages the rules for the ports it publishes.

### A4. Download Nuvio

```sh
cd ~
git clone https://github.com/tlsnine/unitas-hub
cd unitas-hub
```

From now on, run every `./nuvio` command inside this `~/unitas-hub` folder.

### A5. Configure Nuvio

Use your own domain, without `https://` and without a trailing `/`:

```sh
./nuvio setup --domain nuvio.example.com
```

Setup does three things:

- **Checks that ports 80 and 443 are free.** If another program, such as an
  existing website, is using them, setup names it and stops without changing
  anything. See [If ports 80 and 443 are already in use](#if-ports-80-and-443-are-already-in-use).
- **Creates the passwords and keys** for your server and saves them in a file
  called `.env`. This file is the key to your whole server. See
  [Keep it safe](#keep-it-safe).
- **Asks whether to import an account from official Nuvio.** Press `Enter`
  for *No* if you're not sure. You can import later with `./nuvio import-account`.

### A6. Start Nuvio

```sh
./nuvio up
```

The first start downloads the container images and builds the dashboard, so
it can take **5 to 15 minutes** (longer on a Raspberry Pi). Then it prepares the
database, gets the HTTPS certificate, and checks that everything works. A
successful start ends with:

```text
OK  Avatar catalog assets (... present, ... uploaded)
OK  Account Dashboard
OK  Backend Discovery
OK  Auth
OK  Database and REST API
OK  Storage
OK  Edge Functions
```

If it stops with an error instead, read the last few lines, then check
[Troubleshooting](#troubleshooting). It's always safe to run `./nuvio up`
again.

### A7. Note your connection details

```sh
./nuvio credentials
```

```text
Account dashboard:  https://nuvio.example.com
Backend URL:       https://nuvio.example.com
Discovery endpoint: https://nuvio.example.com/.well-known/nuvio
Publishable key:   <a long key>
Studio:            disabled
```

Open the **Account dashboard** address in your browser, then continue with
[Create your account](#create-your-account).

### If ports 80 and 443 are already in use

If the server already runs a website with Nginx, Apache, Caddy, Traefik, or a
hosting panel, Nuvio can run behind it. Replace step A5 with:

```sh
./nuvio setup --domain nuvio.example.com --proxy external
./nuvio up
```

Nuvio then listens only on the server itself, at `http://127.0.0.1:8080`.
Your existing web server keeps handling HTTPS and must forward
`nuvio.example.com` to that address.
[Use an existing reverse proxy](external-proxy.md) has copy-and-paste
configurations for each web server. If port `8080` is also taken, add
`--proxy-port 18080` (or any free port) to the setup command.

## Setup B: Home network without a domain

Use this when every device that uses Nuvio is on the same home network as
the server. Nuvio is served at an address such as `http://192.168.1.20:8089`.

> **Important:** this setup uses plain HTTP. Anyone on the same network can
> read the traffic, including passwords. Only use it on a network you
> control and trust, such as your own home Wi-Fi. **Never use it on a cloud
> server with a public IP address.** The port would be open to the whole
> internet without encryption.

### B1. Give the server a fixed address

Find the server's address on your network:

```sh
hostname -I
```

Use the first address shown. It usually starts with `192.168.` or `10.`.

Then, in your router's settings, give the server a **DHCP reservation**
(sometimes called *static lease* or *address reservation*) so it always
keeps this address. Without one, the router may hand out a new address
after a restart, and every app stops connecting.

### B2. Download Nuvio

```sh
cd ~
git clone https://github.com/tlsnine/unitas-hub
cd unitas-hub
```

### B3. Configure and start Nuvio

Replace `192.168.1.20` with your server's address from B1:

```sh
./nuvio setup --lan --lan-ip 192.168.1.20
./nuvio up
```

- If you leave out `--lan-ip`, setup detects the address, prints it, and asks
  you to pass it yourself if it can't. Check that the printed address matches B1.
- Nuvio uses port `8089`. To pick another, add `--lan-port PORT` to the setup
  command.
- Setup asks about importing an account from official Nuvio. Press `Enter` for
  *No* if you're not sure.

The first start takes 5 to 15 minutes. It succeeds when it ends with the `OK`
lines shown in [A6](#a6-start-nuvio).

If the server runs a firewall such as `ufw`, Docker usually manages the
published port for you. If other devices still can't connect, see
[Troubleshooting](#troubleshooting).

### B4. Check from another device

On a phone or computer **on the same network**, open
`http://192.168.1.20:8089` in a browser. The account dashboard should appear.

Then note your connection details on the server:

```sh
./nuvio credentials
```

Continue with [Create your account](#create-your-account).

## Setup C: Local test

Local mode runs Nuvio for the server only. Nothing is reachable from other
devices. Use it to look around before choosing setup A or B.

```sh
cd ~
git clone https://github.com/tlsnine/unitas-hub
cd unitas-hub
./nuvio setup
./nuvio up
./nuvio credentials
```

The dashboard is at `http://localhost:3000` and the backend at
`http://localhost:8000`, on the server only. To open them from your own
computer, connect with an SSH tunnel and leave that window open:

```sh
ssh -L 3000:localhost:3000 -L 8000:localhost:8000 yourname@server-address
```

Then browse to `http://localhost:3000` on your computer.

Phones and TVs can't use local mode. When you're ready, switch to setup A or B
([Change settings later](#change-settings-later)). Your data is kept.

## Create your account

1. Open the **Account dashboard** address from `./nuvio credentials`.
2. Choose **Create account**, and enter an email address and a password of at
   least 6 characters.
3. Sign in.

No confirmation email is sent. Your server has no email set up yet, so
accounts are activated straight away. For the same reason, **"Forgot
password" doesn't send anything until you set up email**. Use a password
manager, or [set up email](#set-up-email).

**Anyone who can open your dashboard can create an account.** With setup A,
that's anyone on the internet. After your household has its accounts,
[close sign-ups](#close-sign-ups).

## Connect your apps

Your apps need two values from `./nuvio credentials`:

- **Backend URL**: enter it exactly as printed, including `https://` or `http://`
- **Publishable key**: safe to share with your apps. It's designed to be public.

Apps that support self-hosted servers only need the Backend URL. They read
the rest from `<Backend URL>/.well-known/nuvio`. You can open that address in a
browser to check that it works.

**Signing in on a TV:** the TV shows a QR code. Scan it with your phone, sign in
to your dashboard there, and approve the TV. You can also sign in with email
and password directly on the TV.

Some apps must have the server address built in. See
[Connect Nuvio apps](client-configuration.md) for each app.

## Keep it safe

- **`.env` holds every password and key for your server.** Never share it,
  post it online, or put it in a public repository. Keep a copy somewhere safe
  off the server (see [Backups](#backups-and-restore)). If you lose it, apps and
  accounts can't be recovered from a backup alone.
- **The publishable key is fine to share.** The other keys in `.env`, such as
  `SERVICE_ROLE_KEY` and `POSTGRES_PASSWORD`, give full control of your server.
  Never paste them into an app or a support request.
- **Close sign-ups** once everyone has an account ([how](#close-sign-ups)).
- **Keep the server updated:** run `sudo apt update && sudo apt upgrade`
  regularly, and update Nuvio ([how](#updates)).
- **Use SSH keys** instead of passwords to log in to a cloud server, if your
  provider offers it.

The database and internal services listen only on the server itself
(`127.0.0.1`), so the network can't reach them. You don't need to block their
ports.

## Backups and restore

### Make a backup

```sh
./nuvio backup
```

This pauses Nuvio for a moment (usually under a minute), saves the database and
uploaded files, starts everything again, and prints where the backup went:

```text
Backup written to /home/you/unitas-hub/backups/nuvio-20261215T120000Z-a1b2c3
```

### Keep backups off the server

A backup on the same disk is lost with that disk. Copy the `backups` folder
**and** the `.env` file to another computer regularly. For example, run this
from your own computer:

```sh
scp -r yourname@server-address:unitas-hub/backups ./nuvio-backups
scp yourname@server-address:unitas-hub/.env ./nuvio-backups/env-copy
```

Keep these copies private. `.env` contains your server's secrets.

### Make backups automatic

To back up every night at 3:30 and keep the last 14 backups, run `crontab -e` on
the server and add this line (change `/home/you` to your home folder, shown by
`echo ~`):

```text
30 3 * * * cd /home/you/unitas-hub && ./nuvio backup >> backups/backup.log 2>&1 && ls -1d backups/nuvio-* | head -n -14 | xargs -r rm -rf
```

### Restore a backup

Restoring **replaces all current data** with the backup. Nuvio takes a safety
backup of the current data first, automatically.

```sh
./nuvio restore backups/nuvio-20261215T120000Z-a1b2c3 --yes
```

**On a new server:** follow the setup steps, but before `./nuvio up`, put
your old `.env` back into the `unitas-hub` folder in place of the new one. Then
run `./nuvio up`, copy the backup folder into `unitas-hub/backups/`, and restore
it. Keeping the old `.env` means your apps keep working without being set up
again.

A backup can only be restored into the same or a newer version of Nuvio. If
restore reports a newer schema, [update](#updates) first.

### Where your data lives

| What | Where |
| --- | --- |
| Database | `unitas-hub/volumes/db/data/` |
| Uploaded files (avatars and so on) | Docker volume `unitas_storage-data` |
| Passwords, keys, and settings | `unitas-hub/.env` |
| Backups | `unitas-hub/backups/` |

## Updates

Make a backup first, then download and apply the new version:

```sh
cd ~/unitas-hub
./nuvio backup
git pull --ff-only
./nuvio pull
./nuvio up
```

`./nuvio up` applies database changes, rebuilds the dashboard, and runs the
health checks. Wait for the `OK` lines.

- **`git pull` complains about local changes:** a file other than `.env` was
  edited. Run `git status` to see which. Put your settings in `.env`, which
  updates never touch, and undo the other edits with `git checkout -- <file>`.
- **The update fails:** run `./nuvio up` again first, because a failed download is
  the usual cause. If it still fails, you can go back to the previous version:

  ```sh
  git log --oneline -5          # find the commit you were on before
  git checkout <commit>
  ./nuvio up --skip-db-updates
  ```

  Database changes the new version already made are not undone. If the old
  version doesn't work with them, restore the backup you made before
  updating. When a fixed version is available, return with
  `git checkout main`, then follow the update steps again.

## Change settings later

### After editing `.env`

Apply changes to `.env` with:

```sh
./nuvio up
```

`./nuvio restart` is **not** enough. It restarts the containers with their old
settings.

To edit `.env`, use a text editor on the server, for example `nano .env`. Save
with `Ctrl+O` then `Enter`, and exit with `Ctrl+X`.

### Add or change a domain

To move from setup B or C to setup A, or to change your domain: first do
steps [A1](#a1-make-sure-the-server-is-reachable-from-the-internet) to
[A3](#a3-open-ports-80-and-443), then run:

```sh
./nuvio down
./nuvio set-domain nuvio.example.com
./nuvio up
./nuvio credentials
```

To use an existing web server instead, run
`./nuvio set-domain nuvio.example.com --proxy external`.

Your accounts, data, and keys are kept. Apps need the new Backend URL and may
ask you to sign in again. Apps with the address built in must be rebuilt.

### Switch to a home network setup, or change its address

```sh
./nuvio down
./nuvio setup --force --lan --lan-ip 192.168.1.20
./nuvio up
```

### Run setup again

`./nuvio setup` refuses to run while `.env` exists, so it can't replace your
keys by accident. `--force` runs it anyway:

- It first saves your current file as `.env.bak.<date>`.
- It keeps your passwords, keys, and any API keys you added.
- Other changes you made to `.env` by hand are **not** carried over. Compare
  with the `.env.bak.*` file and copy them back.

## Optional features

Each of these is a line in `.env`. After adding one, run `./nuvio up`.

### Close sign-ups

```text
DISABLE_SIGNUP=true
```

Existing accounts keep working. Set it back to `false` to add someone new,
then close it again.

### Set up email

Without email, "Forgot password" and email-change messages are never sent. To
enable them, use an email provider that offers SMTP. Many have a free tier for
small volumes, and you can also use your own email account's SMTP settings. Fill
in the values from your provider:

```text
SMTP_HOST=smtp.your-provider.com
SMTP_PORT=587
SMTP_USER=your-smtp-username
SMTP_PASS=your-smtp-password
SMTP_ADMIN_EMAIL=nuvio@example.com
SMTP_SENDER_NAME=Nuvio
```

`SMTP_ADMIN_EMAIL` is the "from" address. Your provider must allow sending from
it. To test, use "Forgot password" on the dashboard. If no email arrives,
`./nuvio logs auth` shows the error.

### Reset a password without email

If someone is locked out and email isn't set up, reset their password on the
server. Replace the password and email address in this command:

```sh
docker compose exec -T db psql -U supabase_admin -d postgres -c \
  "UPDATE auth.users SET encrypted_password = extensions.crypt('NEW-PASSWORD', extensions.gen_salt('bf')) WHERE email = 'person@example.com';"
```

It prints `UPDATE 1` when it worked. `UPDATE 0` means no account has that
email address.

### Movie collections (TMDB)

```text
TMDB_API_KEY=<your TMDB v3 API key>
```

This groups films from the same collection (for example, all *Lord of the
Rings* films) into one library row. Get a free key from
[themoviedb.org](https://www.themoviedb.org/settings/api). Without it, each
user can still add their own key on the dashboard's **Services** page.

### Sports Centre

```text
THESPORTSDB_API_KEY=<your key>
```

This makes Sports Centre search and fixtures reliable. Without it, a limited
shared test key is used.

### Default catalog

```text
DEFAULT_CATALOG_URL=https://catalog.example.com/manifest.json
```

This sets the catalog new users start with.

### Import an account from official Nuvio

```sh
./nuvio import-account
```

This copies your existing Nuvio Cloud account into your server. Follow the
prompts.

## Command reference

| Command | What it does |
| --- | --- |
| `./nuvio up` | Start Nuvio, apply updates and `.env` changes, and run health checks |
| `./nuvio down` | Stop Nuvio. All data is kept |
| `./nuvio restart` | Restart the containers (does **not** apply `.env` changes) |
| `./nuvio status` | Show whether each part is running and healthy |
| `./nuvio logs [PART]` | Show live logs, for example `./nuvio logs auth`. Press `Ctrl+C` to stop |
| `./nuvio doctor` | Check that the dashboard, sign-in, database, storage, and functions work |
| `./nuvio credentials` | Show the dashboard address, Backend URL, and publishable key |
| `./nuvio backup` | Make a backup |
| `./nuvio restore FOLDER --yes` | Replace all data with a backup |
| `./nuvio set-domain DOMAIN` | Move to HTTPS with a domain, or change the domain |
| `./nuvio import-account` | Import an account from official Nuvio |
| `./nuvio help` | List every command and option |

Nuvio starts by itself after the server reboots. You don't need to run
`./nuvio up` again.

## Troubleshooting

**Where to look first:**

```sh
./nuvio status        # which part is unhealthy or restarting?
./nuvio doctor        # which check fails?
./nuvio logs caddy    # HTTPS and certificates
./nuvio logs auth     # sign-in and email
./nuvio logs db       # database
```

| Problem | Likely cause | What to do |
| --- | --- | --- |
| `permission denied ... docker.sock` | Your user isn't in the `docker` group yet | Run `sudo usermod -aG docker "$USER"`, then log out and back in |
| `Error: not configured; run ./nuvio setup first` | You're in the wrong folder, or setup hasn't run | `cd ~/unitas-hub`, then try again |
| `Port 80 is already in use by ...` during setup | Another web server uses ports 80/443 | Stop it, or follow [If ports 80 and 443 are already in use](#if-ports-80-and-443-are-already-in-use) |
| `.env already exists; setup will not overwrite it` | Setup has already run | Use `./nuvio set-domain`, edit `.env`, or see [Run setup again](#run-setup-again) |
| `domain must be a valid hostname` | The domain includes `https://`, a `/`, or a port | Enter only the name, such as `nuvio.example.com` |
| `could not detect this server's LAN address` | The address couldn't be read automatically | Pass it yourself, for example `--lan-ip 192.168.1.20` ([B1](#b1-give-the-server-a-fixed-address)) |
| `./nuvio up` fails at `Account Dashboard`, or the browser shows a certificate warning (setup A) | DNS doesn't point at the server yet, or ports 80/443 are blocked | Check `dig +short <domain>`, your provider's firewall, and router port forwarding. Wait a few minutes and run `./nuvio up` again. `./nuvio logs caddy` shows the exact certificate error |
| Too many failed certificate attempts | Let's Encrypt rate limit after repeated failures | Fix DNS and ports first, then wait an hour before trying again |
| The first start is very slow or stops during the download | A slow connection, or a Raspberry Pi | Run `./nuvio up` again. Downloads resume where they stopped |
| `Backend discovery URL does not match SUPABASE_PUBLIC_URL` | Addresses in `.env` were edited by hand and no longer agree | Use `./nuvio set-domain` or `./nuvio setup --force ...` instead of editing addresses |
| A TV or phone can't connect (setup B) | Wrong address, the server's address changed, or the device is on a guest network | Open `http://<server-address>:8089` in the device's browser. Check the router's DHCP reservation, and keep devices off the guest Wi-Fi |
| A TV or phone can't connect (setup A) | Wrong Backend URL in the app | Use the exact Backend URL from `./nuvio credentials`, including `https://` |
| A change in `.env` has no effect | `./nuvio restart` was used | Run `./nuvio up` |
| "Forgot password" email never arrives | Email isn't set up | [Set up email](#set-up-email), or [reset the password on the server](#reset-a-password-without-email) |
| The dashboard says the backend isn't ready | Database updates didn't finish | Run `./nuvio up` again and read its output |
| The server is out of disk space | Old backups and unused Docker images | Delete old folders in `backups/` (keep off-server copies), then run `docker image prune` |

Still stuck? Run `./nuvio status` and `./nuvio doctor`, and note the last 50
lines of the relevant `./nuvio logs ...` output. **Remove any keys or
passwords** before sharing it. For deeper topics, see the
[operator runbook](operator-runbook.md).

## Uninstall

This **permanently deletes** all accounts and data on this server. Make and
copy a backup first if you might want it back.

```sh
cd ~/unitas-hub
docker compose down --remove-orphans
docker volume ls -q --filter name=unitas_ | xargs -r docker volume rm
docker volume ls -q --filter name=nuvio_ | xargs -r docker volume rm
docker network rm unitas-proxy 2>/dev/null || true
cd ~
sudo rm -rf ~/unitas-hub
docker image prune -a
```

The `nuvio_` volumes exist only on servers that were upgraded from an older
release. If you set up DNS records, router port forwarding, or provider
firewall rules for Nuvio, remove them too.
