#!/bin/sh
# Verify that `./nuvio up --skip-db-updates` starts services without writing to
# the database, including the optional account import.

set -eu

TESTS_DIR=$(cd -- "$(dirname -- "$0")" && pwd)
HUB_DIR=$(cd -- "$TESTS_DIR/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

CALLS="$TMP/calls"
: > "$CALLS"

export NUVIO_SOURCE_ONLY=1
caller_dir=$(pwd)
. "$HUB_DIR/nuvio"
cd "$caller_dir"

record() { printf '%s\n' "$*" >> "$CALLS"; }
require_env() { :; }
require_docker() { :; }
ensure_external_proxy_network() { :; }
deployment_proxy_mode() { printf 'selfhosted\n'; }
docker() { record "docker $*"; }
migrate() { record migrate; }
configure_instance() { record configure_instance; }
seed_avatar_assets() { record seed_avatar_assets; }
sync_db_credentials_if_needed() { record sync_db_credentials_if_needed; }
startup_doctor() { record startup_doctor; }
import_account() { record import_account; }
env_value() { printf 'true\n'; }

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

check_absent() {
    a_label=$1
    a_pattern=$2
    if grep -qx "$a_pattern" "$CALLS"; then
        printf '  FAIL %s\n' "$a_label" >&2
        FAIL=$((FAIL + 1))
    else
        printf '  ok   %s\n' "$a_label"
        PASS=$((PASS + 1))
    fi
}

: > "$CALLS"
up_stack --skip-db-updates > "$TMP/skip.out" 2>&1
check_absent "skip: no migrations" migrate
check_absent "skip: no catalog sync" configure_instance
check_absent "skip: no avatar seeding" seed_avatar_assets
check_absent "skip: no credential sync" sync_db_credentials_if_needed
check_absent "skip: no account import" import_account
check "skip: still starts containers" grep -qx 'docker compose up -d --wait --remove-orphans' "$CALLS"
check "skip: still runs health check" grep -qx 'startup_doctor' "$CALLS"
check "skip: reports database skipping" grep -q 'Skipping database migrations' "$TMP/skip.out"
check "skip: reports import skipping" grep -q 'Skipping the optional account import' "$TMP/skip.out"

: > "$CALLS"
up_stack > "$TMP/normal.out" 2>&1
check "normal: runs migrations" grep -qx 'migrate' "$CALLS"
check "normal: runs catalog sync" grep -qx 'configure_instance' "$CALLS"
check "normal: seeds avatars" grep -qx 'seed_avatar_assets' "$CALLS"
check "normal: syncs credentials" grep -qx 'sync_db_credentials_if_needed' "$CALLS"
check "normal: runs account import" grep -qx 'import_account' "$CALLS"
check "normal: starts containers" grep -qx 'docker compose up -d --wait --remove-orphans' "$CALLS"

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
