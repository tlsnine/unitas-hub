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

REF=${SUPABASE_PROJECT_REF:-}
# The first argument is a project ref only when it looks like one; otherwise it
# and the rest are function names. Without this, `./script content-meta` treated
# the function name as a project ref and deployed everything to a bogus target.
if [ "$#" -gt 0 ] && [ "${#1}" -eq 20 ]; then
    case "$1" in
        *[!a-z0-9]*) ;;
        *) REF=$1; shift ;;
    esac
fi
if [ -z "$REF" ]; then
    echo "Error: no project ref. Pass one or set SUPABASE_PROJECT_REF in .env" >&2
    exit 1
fi

command -v supabase >/dev/null 2>&1 || {
    echo "Error: the Supabase CLI is not on PATH (brew install supabase/tap/supabase)" >&2
    exit 1
}

# The CLI refuses to act without a confirmation when stdout is not a TTY, which
# is exactly how this script runs. --remote supersedes --project-ref in v3 and
# is required in v4; fall back on older CLIs that only know the old flag.
if supabase functions deploy --help 2>&1 | grep -q -- '--remote'; then
    REF_ARG="--remote=$REF"
else
    REF_ARG="--project-ref=$REF"
fi

# `main` is the Kong router for the self-hosted stack, not a stand-alone
# function; deploying it would only create a dead endpoint. Every function the
# portal calls must be in this list, or a hosted upgrade silently leaves an
# endpoint 404 behind.
FUNCTIONS="content-meta content-search delete-account health-check provider-auth radar-fixtures tracker-tv-logins-exchange tv-logins-exchange"
# Optional: deploy only the named functions (all of them when none are given).
if [ "$#" -gt 0 ]; then
    FUNCTIONS="$*"
fi

# Fail with an actionable message rather than a 403 halfway through the loop.
if ! supabase functions list "$REF_ARG" >/dev/null 2>&1; then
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
# `../_shared/...` resolves next to the link as well as next to the real
# directory, depending on how the bundler follows it. Without this link a function
# whose imports live in _shared can deploy as an incomplete bundle and 500 at boot.
[ -e "supabase/functions/_shared" ] || ln -s "../../volumes/functions/_shared" "supabase/functions/_shared"

# A hosted function cannot read the hub's .env: its secrets live on the project.
# Push the ones these functions read when the operator has them here, so a key
# added to .env behaves the same as it does for the local stack. --env-file
# keeps the values out of argv (and out of `ps`).
tmp_secrets=$(mktemp)
chmod 600 "$tmp_secrets"
trap 'rm -f "$tmp_secrets" /tmp/unitas-deploy.log' EXIT
{
    [ -n "${TMDB_API_KEY:-}" ] && printf 'TMDB_API_KEY=%s\n' "$TMDB_API_KEY"
    [ -n "${PREMIUMIZE_CLIENT_ID:-}" ] && printf 'PREMIUMIZE_CLIENT_ID=%s\n' "$PREMIUMIZE_CLIENT_ID"
    [ -n "${THESPORTSDB_API_KEY:-}" ] && printf 'THESPORTSDB_API_KEY=%s\n' "$THESPORTSDB_API_KEY"
} >"$tmp_secrets"

if [ -s "$tmp_secrets" ]; then
    echo "==> function secrets from .env"
    if supabase secrets set --env-file "$tmp_secrets" "$REF_ARG" --yes >/tmp/unitas-secret.log 2>&1; then
        sed -n 's/^/  /p' /tmp/unitas-secret.log | tail -5
    else
        echo "  FAILED to set function secrets" >&2
        sed -n 's/^/    /p' /tmp/unitas-secret.log | tail -10 >&2
        exit 1
    fi
fi
rm -f "$tmp_secrets" /tmp/unitas-secret.log

echo "==> deploying to $REF: $FUNCTIONS"
for f in $FUNCTIONS; do
    printf '  %-30s ' "$f"
    if supabase functions deploy "$f" "$REF_ARG" --yes >/tmp/unitas-deploy.log 2>&1; then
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
