#!/bin/sh
# Every page and base a build points at must answer on the hub.
#
# A key that is written but unserved is exactly as broken as a missing key: the
# QR would encode a URL that lands on NotFound, or the avatar base would 404.
# start_device_login_session in particular *requires* '/link' in the redirect
# base, so the portal has to serve that page or the whole flow is a dead end.

set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

HUB=${1:-}
if [ -z "$HUB" ]; then
    echo "Usage: $0 <hub-url>   (e.g. http://192.0.2.123:8089)" >&2
    exit 2
fi
HUB=${HUB%/}

FAIL=0
PASS=0

# check <label> <url> <expected>
# expected is an exact status, or "2xx" for any success.
check() {
    c_label=$1
    c_url=$2
    c_want=$3
    c_code=$(curl -sS -o /dev/null -m 10 -w '%{http_code}' "$c_url" 2>/dev/null || echo 000)
    case "$c_want" in
        2xx) case "$c_code" in 2*) c_ok=1 ;; *) c_ok=0 ;; esac ;;
        *) [ "$c_code" = "$c_want" ] && c_ok=1 || c_ok=0 ;;
    esac
    if [ "$c_ok" = "1" ]; then
        printf '  ok   %-30s %s\n' "$c_label" "$c_code"
        PASS=$((PASS + 1))
    else
        printf '  FAIL %-30s %s (expected %s)\n' "$c_label" "$c_code" "$c_want" >&2
        printf '       %s\n' "$c_url" >&2
        FAIL=$((FAIL + 1))
    fi
}

echo "==> hub links: $HUB"
check "discovery"                  "$HUB/.well-known/nuvio" 200
check "tv-login (TV QR)"           "$HUB/tv-login" 200
check "link (device-login QR)"     "$HUB/link" 200
check "pair (IPTV pairing)"        "$HUB/pair" 200
check "explore (catalog search)"   "$HUB/explore" 200
# The bucket root has no listing permission; a 400 still proves the storage
# route is mounted and answering (a missing bucket or route is 404).
check "avatars base" \
    "$HUB/storage/v1/object/public/avatars" 400

# Hosted mode forwards /functions/v1/* to the project. A function that is not
# deployed answers 404; 401/400 means it is there and enforcing its JWT
# setting, which is success for this check.
check_function() {
    cf_name=$1
    cf_code=$(curl -sS -o /dev/null -m 15 -w '%{http_code}' "$HUB/functions/v1/$cf_name" 2>/dev/null || echo 000)
    case "$cf_code" in
        404|000)
            printf '  FAIL %-30s %s (not deployed)\n' "$cf_name" "$cf_code" >&2
            FAIL=$((FAIL + 1))
            ;;
        *)
            printf '  ok   %-30s %s\n' "$cf_name" "$cf_code"
            PASS=$((PASS + 1))
            ;;
    esac
}

check_function "radar-fixtures"
check_function "tv-logins-exchange"
check_function "tracker-tv-logins-exchange"
check_function "content-meta"
check_function "content-search"
check_function "provider-auth"
check_function "delete-account"
check_function "health-check"

printf '\n%s passed, %s failed\n' "$PASS" "$FAIL"
[ "$FAIL" = "0" ]
