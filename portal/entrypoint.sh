#!/bin/sh
set -eu

json_escape() {
    printf '%s' "${1:-}" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

supabase_url=${UNITAS_SUPABASE_URL:-${SUPABASE_PUBLIC_URL:-}}
supabase_key=${UNITAS_SUPABASE_ANON_KEY:-${ANON_KEY:-}}

cat > /srv/config.js <<EOF
window.__UNITAS_CONFIG__ = {
  supabaseUrl: "$(json_escape "$supabase_url")",
  supabaseAnonKey: "$(json_escape "$supabase_key")",
  siteUrl: "$(json_escape "${UNITAS_SITE_URL:-}")",
  iptvBaseUrl: "$(json_escape "${UNITAS_IPTV_BASE_URL:-}")"
};
EOF

exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
