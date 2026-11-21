#!/bin/sh
# Verify the nuvio -> unitas-hub Docker naming migration without a real Docker daemon.

set -eu

TESTS_DIR=$(cd -- "$(dirname -- "$0")" && pwd)
HUB_DIR=$(cd -- "$TESTS_DIR/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

LOG="$TMP/docker.log"
CREATED="$TMP/created-volumes"
RETIRE_IDS="$TMP/retire-ids"
: > "$LOG"
: > "$CREATED"
: > "$RETIRE_IDS"

export NUVIO_SOURCE_ONLY=1
caller_dir=$(pwd)
. "$HUB_DIR/nuvio"
cd "$caller_dir"
ROOT=/test/hub; export ROOT

record() { printf '%s\n' "$*" >> "$LOG"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

docker() {
    record "docker $*"
    case "${1:-} ${2:-}" in
        "volume inspect")
            case "${3:-}" in
                nuvio_storage-data|nuvio_caddy-data) return 0 ;;
                unitas_*)
                    if grep -qx "${3:-}" "$CREATED"; then return 0; fi
                    return 1
                    ;;
                *) return 1 ;;
            esac
            ;;
        "volume create")
            printf '%s\n' "${3:-}" >> "$CREATED"
            return 0
            ;;
        "ps -aq")
            if [ -s "$RETIRE_IDS" ]; then cat "$RETIRE_IDS"; fi
            return 0
            ;;
        "network inspect") return 0 ;;
        "run "*) return 0 ;;
        "stop "*) return 0 ;;
        "rm "*) return 0 ;;
        "network rm") return 0 ;;
        *) return 0 ;;
    esac
}

PASS=0
FAIL=0

check() {
    c_label=$1
    shift
    if "$@"; then
        printf '  ok   %s\n' "$c_label"
        PASS=$((PASS + 1))
    else
        printf '  FAIL %s\n' "$c_label" >&2
        FAIL=$((FAIL + 1))
    fi
}

check_eq() {
    eq_label=$1
    eq_want=$2
    eq_got=$3
    if [ "$eq_want" = "$eq_got" ]; then
        printf '  ok   %s\n' "$eq_label"
        PASS=$((PASS + 1))
    else
        printf '  FAIL %s (want %s, got %s)\n' "$eq_label" "$eq_want" "$eq_got" >&2
        FAIL=$((FAIL + 1))
    fi
}

# ------------------------------------------------------- retire old containers
printf 'cid1\ncid2\n' > "$RETIRE_IDS"
retire_legacy_stack >/dev/null
check "retire: stops old containers" grep -q 'docker stop cid1 cid2' "$LOG"
check "retire: removes old containers" grep -q 'docker rm cid1 cid2' "$LOG"
check "retire: removes old default network" grep -q 'docker network rm nuvio_default' "$LOG"

# ------------------------------------------------------------ volume migration
: > "$LOG"
: > "$CREATED"
migrate_legacy_volumes >/dev/null
check "volumes: copies storage data" grep -q 'docker run .*nuvio_storage-data:/from:ro.*unitas_storage-data:/to' "$LOG"
check "volumes: copies caddy data" grep -q 'docker run .*nuvio_caddy-data:/from:ro.*unitas_caddy-data:/to' "$LOG"
check "volumes: does not copy missing db config" test "$(grep -c 'nuvio_db-config:/from:ro' "$LOG" || true)" -eq 0
check "volumes: creates unitas storage volume" grep -qx 'unitas_storage-data' "$CREATED"

# Already-migrated volumes are left alone.
: > "$LOG"
: > "$CREATED"
printf 'unitas_storage-data\nunitas_caddy-data\n' > "$CREATED"
migrate_legacy_volumes >/dev/null
check "volumes: skips an existing target" test "$(grep -c 'docker run ' "$LOG" || true)" -eq 0

# ------------------------------------------------------- external proxy naming
env_value() { printf '\n'; }
deployment_proxy_mode() { printf 'external\n'; }
docker() {
    record "docker $*"
    case "${1:-} ${2:-}" in
        "network inspect")
            case "${3:-}" in
                nuvio-proxy) return 0 ;;
                *) return 1 ;;
            esac
            ;;
        *) return 0 ;;
    esac
}
: > "$LOG"
ensure_external_proxy_network >/dev/null 2>&1
check_eq "proxy: legacy network is reused" "nuvio-proxy" "$NUVIO_PROXY_NETWORK"

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
