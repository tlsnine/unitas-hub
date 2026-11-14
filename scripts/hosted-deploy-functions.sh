#!/bin/sh
# Deploy the hub's edge functions to the hosted Supabase project.
#
# Hosted mode runs only the portal: Caddy forwards /functions/v1/* to the
# project, so the functions have to exist there. Without them the Sports page,
# the TV sign-in exchange, library enrichment, provider auth and account
# deletion all return 404.
#
# Needs a Management API credential for an account that can reach the project:
#   export SUPABASE_ACCESS_TOKEN=sbp_...          (personal access token)
# or an interactive `supabase login` as the owner.
#
# Usage: ./scripts/hosted-deploy-functions.sh [project-ref]

set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

[ -f .env ] || { echo "Error: .env does not exist" >&2; exit 1; }
. ./lib/env-load.sh
ut_load_env ./.env

REF=${1:-${SUPABASE_PROJECT_REF:-}}
if [ -n "${1:-}" ]; then
    shift
fi
if [ -z "$REF" ]; then
    echo "Error: no project ref. Pass one or set SUPABASE_PROJECT_REF in .env" >&2
    exit 1
fi

command -v supabase >/dev/null 2>&1 || {
    echo "Error: the Supabase CLI is not on PATH (brew install supabase/tap/supabase)" >&2
    exit 1
}

# `main` is the Kong router for the self-hosted stack, not a stand-alone
# function; deploying it would only create a dead endpoint.
FUNCTIONS="content-meta delete-account health-check provider-auth radar-fixtures tracker-tv-logins-exchange tv-logins-exchange"
# Optional: deploy only the named functions (all of them when none are given).
if [ "$#" -gt 0 ]; then
    FUNCTIONS="$*"
fi

# Fail with an actionable message rather than a 403 halfway through the loop.
if ! supabase functions list --project-ref "$REF" >/dev/null 2>&1; then
    cat >&2 <<EOF
Error: the Supabase CLI cannot manage functions for $REF.

  The CLI is logged in, but not as an account with access to this project.
  Either:
    supabase login                      # as the project owner
    export SUPABASE_ACCESS_TOKEN=sbp_.. # token for that account, then re-run
EOF
    exit 1
fi

# `supabase functions deploy` reads supabase/functions/<name>; this repo keeps
# the sources in volumes/functions (mounted into the self-hosted stack) and
# symlinks them here. The three newest functions were never symlinked, so they
# were never deployable — create the link rather than failing on a path.
mkdir -p supabase/functions
for f in $FUNCTIONS; do
    [ -e "supabase/functions/$f" ] || ln -s "../../volumes/functions/$f" "supabase/functions/$f"
done

echo "==> deploying to $REF: $FUNCTIONS"
for f in $FUNCTIONS; do
    printf '  %-30s ' "$f"
    if supabase functions deploy "$f" --project-ref "$REF" >/tmp/unitas-deploy.log 2>&1; then
        echo "deployed"
    else
        echo "FAILED" >&2
        sed -n 's/^/    /p' /tmp/unitas-deploy.log | tail -15 >&2
        exit 1
    fi
done
rm -f /tmp/unitas-deploy.log

# A deploy that the gateway still 404s is the failure we are here to prevent.
HUB=${UNITAS_PUBLIC_URL:-}
if [ -n "$HUB" ]; then
    echo "==> verifying through $HUB"
    FAIL=0
    for f in $FUNCTIONS; do
        code=$(curl -sS -o /dev/null -m 15 -w '%{http_code}' "${HUB%/}/functions/v1/$f" || echo 000)
        # 401/400 is good: the function exists and enforces its JWT setting.
        case "$code" in
            404|000) printf '  FAIL %-30s %s\n' "$f" "$code" >&2; FAIL=$((FAIL + 1)) ;;
            *)       printf '  ok   %-30s %s\n' "$f" "$code" ;;
        esac
    done
    [ "$FAIL" = "0" ] || { echo "error: $FAIL function(s) still missing" >&2; exit 1; }
fi

echo "ok functions deployed"
