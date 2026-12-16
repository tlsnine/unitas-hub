# Use an existing reverse proxy

Use this page when your server **already runs a website** with Nginx, Caddy,
Traefik, or a hosting panel, so ports `80` and `443` are taken. Nuvio runs
behind your existing web server instead of handling HTTPS itself.

If the server runs nothing else, you don't need this page. Use
[Setup A in the self-hosting guide](self-hosting.md#setup-a-https-with-a-domain),
where Nuvio handles HTTPS for you.

## How it works

```text
Apps and browsers --HTTPS--> your web server (port 443) --HTTP--> Nuvio (127.0.0.1:8080)
```

- Nuvio listens only on the server itself, at `http://127.0.0.1:8080`.
  Nothing outside the server can reach that address directly.
- Your existing web server receives the HTTPS traffic for your Nuvio domain,
  handles the certificate, and forwards everything to that address.

## Step 1: Configure and start Nuvio

First complete [Prepare the server](self-hosting.md#prepare-the-server) and
steps [A1 to A4](self-hosting.md#a1-make-sure-the-server-is-reachable-from-the-internet)
of the self-hosting guide. Then run:

```sh
./nuvio setup --domain nuvio.example.com --proxy external
./nuvio up
```

If port `8080` is already used by something else, setup says so. Pick another
port and use it everywhere this page says `8080`:

```sh
./nuvio setup --domain nuvio.example.com --proxy external --proxy-port 18080
```

When `./nuvio up` finishes, it has checked Nuvio through `127.0.0.1:8080` and
prints `OK  External proxy upstream`. The public HTTPS address doesn't work
yet. That's the next step.

## Step 2: Configure your web server

Pick the section for your web server. In every example, replace
`nuvio.example.com` with your domain.

### Nginx

**1. Get a certificate.** If you don't have one for this domain yet, Certbot can
get one:

```sh
sudo apt install -y certbot python3-certbot-nginx
sudo certbot certonly --nginx -d nuvio.example.com
```

Certbot prints where it saved the certificate, usually
`/etc/letsencrypt/live/nuvio.example.com/`. It renews the certificate
automatically.

**2. Add WebSocket support once.** Put this in the `http { ... }` section of
`/etc/nginx/nginx.conf`, unless a similar `map $http_upgrade` block is already
there:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
```

**3. Add a site for Nuvio.** Create `/etc/nginx/sites-available/nuvio` (on
Fedora/Rocky: `/etc/nginx/conf.d/nuvio.conf`):

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name nuvio.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name nuvio.example.com;

    ssl_certificate     /etc/letsencrypt/live/nuvio.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/nuvio.example.com/privkey.pem;

    client_max_body_size 55m;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_read_timeout 3600s;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
    }
}
```

**4. Turn it on and reload:**

```sh
sudo ln -s /etc/nginx/sites-available/nuvio /etc/nginx/sites-enabled/nuvio   # Debian/Ubuntu only
sudo nginx -t
sudo systemctl reload nginx
```

`nginx -t` must say `syntax is ok` and `test is successful` before you reload.

If you use a hosting panel (Plesk, cPanel, CloudPanel, and so on), create a
site or subdomain for `nuvio.example.com` in the panel, turn on its HTTPS
certificate, and set it up as a *reverse proxy* to `http://127.0.0.1:8080`.
Make sure the panel passes WebSocket connections through.

### Caddy

Add this to your Caddyfile, usually `/etc/caddy/Caddyfile`:

```caddyfile
nuvio.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Then reload:

```sh
sudo systemctl reload caddy
```

Caddy gets the certificate and handles WebSockets automatically.

### Traefik installed on the server

Add a file-provider configuration that uses Traefik's existing certificate
resolver. The resolver name, `letsencrypt` below, must match your Traefik
configuration:

```yaml
http:
  routers:
    nuvio:
      rule: Host(`nuvio.example.com`)
      entryPoints:
        - websecure
      service: nuvio
      tls:
        certResolver: letsencrypt

  services:
    nuvio:
      loadBalancer:
        servers:
          - url: http://127.0.0.1:8080
```

### Traefik running in Docker

Inside a container, `127.0.0.1` means the container itself, not the server.
So Traefik reaches Nuvio over a shared Docker network instead. `./nuvio up`
creates a network named `unitas-proxy`.

Attach the Traefik service to it in Traefik's Compose file:

```yaml
services:
  traefik:
    networks:
      - default
      - unitas-proxy

networks:
  unitas-proxy:
    external: true
    name: unitas-proxy
```

Point the file-provider service at `http://unitas-gateway:80`:

```yaml
http:
  routers:
    nuvio:
      rule: Host(`nuvio.example.com`)
      entryPoints:
        - websecure
      service: nuvio
      tls:
        certResolver: letsencrypt

  services:
    nuvio:
      loadBalancer:
        servers:
          - url: http://unitas-gateway:80
```

Restart Traefik with `docker compose up -d` in its own folder.

If you set `NUVIO_PROXY_NETWORK` in Nuvio's `.env`, use that name instead of
`unitas-proxy`. Servers upgraded from older releases may still use the
`nuvio-proxy` network. `nuvio-gateway` remains available as an alias there.

## Step 3: Check it works

From the server:

```sh
curl https://nuvio.example.com/health
./nuvio doctor
./nuvio credentials
```

`./nuvio doctor` must end with `OK  Edge Functions`. Then open the
**Account dashboard** address from `./nuvio credentials` in a browser and
continue with [Create your account](self-hosting.md#create-your-account).

## Troubleshooting

| Problem | Likely cause | What to do |
| --- | --- | --- |
| `502 Bad Gateway` | Nuvio isn't running, or the port in the web server config is wrong | Run `./nuvio status`. Check that the port matches `--proxy-port` (default `8080`) |
| `./nuvio doctor` fails but `http://127.0.0.1:8080/health` works on the server | The web server isn't forwarding the domain, or its certificate is wrong | Check the server block or site, reload the web server, and check `curl -v https://nuvio.example.com/health` |
| Dashboard loads but sign-in or sync breaks | WebSocket headers or `Host` aren't passed through | Use the full Nginx example above, including the `Upgrade`, `Connection`, and `Host` lines |
| Uploading an avatar fails | Upload size limit | Keep `client_max_body_size 55m;` (Nginx) or the panel's equivalent |
| Traefik in Docker returns `Bad Gateway` | Traefik isn't on the `unitas-proxy` network | Run `docker network inspect unitas-proxy` and check that the Traefik container is listed |
| `Port 8080 is already in use` during setup | Another program uses 8080 | Rerun setup with `--proxy-port 18080` (or another free port) |

For everything else, see the
[self-hosting guide's troubleshooting](self-hosting.md#troubleshooting).
