#!/bin/sh

# End-to-end check of migration 021 against the HOSTED project in .env.
#
# One throwaway confirmed user, one addon, the whole setup/preference lifecycle,
# then everything is deleted. Reads .env (never prints it) and needs
# NUVIO_DATABASE_URL, SUPABASE_PUBLIC_URL, ANON_KEY and SERVICE_ROLE_KEY.
#
#   ./tests/e2e-target-device-preferences.sh

set -eu

command -v jq >/dev/null 2>&1 || { echo "jq is required" >&2; exit 1; }
command -v psql >/dev/null 2>&1 || { echo "psql (libpq) is required" >&2; exit 1; }

root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"
[ -f .env ] || { echo "Error: .env does not exist" >&2; exit 1; }
. ./lib/env-load.sh
ut_load_env ./.env

: "${NUVIO_DATABASE_URL:?set NUVIO_DATABASE_URL in .env}"
: "${SUPABASE_PUBLIC_URL:?set SUPABASE_PUBLIC_URL in .env}"
: "${ANON_KEY:?set ANON_KEY in .env}"
: "${SERVICE_ROLE_KEY:?set SERVICE_ROLE_KEY in .env}"

query() { psql "$NUVIO_DATABASE_URL" -Atc "$1"; }

stamp=$(date -u +%s)
password="DeviceE2E-$(openssl rand -hex 10)"
email="device-e2e-$stamp@example.invalid"
setup_id="11111111-1111-1111-1111-111111111111"
setup2_id="22222222-2222-2222-2222-222222222222"
binding="binding-$(openssl rand -hex 16)"
user_id=""

cleanup() {
    query "delete from auth.users where email = '$email'" >/dev/null 2>&1 || true
}
trap cleanup EXIT

create_user() {
    curl --fail-with-body -sS -X POST \
        -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
        -H "Content-Type: application/json" \
        --data "{\"email\":\"$email\",\"password\":\"$password\",\"email_confirm\":true}" \
        "$SUPABASE_PUBLIC_URL/auth/v1/admin/users"
}

token_for() {
    curl --fail-with-body -sS -X POST \
        -H "apikey: $ANON_KEY" -H "Content-Type: application/json" \
        --data "{\"email\":\"$email\",\"password\":\"$password\"}" \
        "$SUPABASE_PUBLIC_URL/auth/v1/token?grant_type=password" | jq -er '.access_token'
}

rpc() {
    function_name=$1
    body=$2
    curl --fail-with-body -sS -X POST \
        -H "apikey: $ANON_KEY" -H "Authorization: Bearer $access_token" \
        -H "Content-Type: application/json" --data "$body" \
        "$SUPABASE_PUBLIC_URL/rest/v1/rpc/$function_name"
}

user_id=$(create_user | jq -er '.id')
access_token=$(token_for)
echo "OK  one temporary user created"

rpc sync_push_profiles '{"p_profiles":[{"profile_index":1,"name":"Device E2E"}],"p_client_max_profiles":6,"p_origin_client_id":"device-e2e"}' >/dev/null
query "insert into public.addons (user_id, profile_id, url, name, enabled)
       values ('$user_id', 1, 'https://addons.example.com/manifest.json', 'E2E Addon', true)" >/dev/null

rpc device_setup_create "{\"p_setup\":\"$setup_id\",\"p_label\":\"E2E Mac\",\"p_platform\":\"macos\",\"p_binding\":\"$binding\"}" \
    | jq -e --arg id "$setup_id" '.id == $id and .generation == 1' >/dev/null
rpc device_setup_create "{\"p_setup\":\"$setup_id\",\"p_label\":\"E2E Mac\",\"p_platform\":\"macos\",\"p_binding\":\"$binding\"}" \
    | jq -e '.generation == 1' >/dev/null
echo "OK  setup created and idempotent"

rpc device_setups_list '{}' | jq -e 'length == 1 and .[0].revision == 0 and .[0].platform == "macos"' >/dev/null
echo "OK  setup listed"

sources=$(rpc device_sources_list '{"p_profile":1}')
source_id=$(printf '%s' "$sources" | jq -er '[.[] | select(.kind == "addon")][0].source_id')
[ "$(rpc device_sources_list '{"p_profile":1}' | jq -r --arg id "$source_id" '[.[] | select(.source_id == $id)] | length')" = "1" ]
echo "OK  source listed with a stable id"

rpc device_preferences_read "{\"p_setup\":\"$setup_id\",\"p_limit\":200}" \
    | jq -e '.snapshot == true and (.values | length) == 0 and .cursor == 0' >/dev/null
echo "OK  first read is an empty snapshot"

rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-1\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":false,\"p_expected_revision\":0}" \
    | jq -e '.ok == true and .enabled == false and .revision == 1' >/dev/null
rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-1\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":false,\"p_expected_revision\":0}" \
    | jq -e '.revision == 1' >/dev/null
rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-2\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":true,\"p_expected_revision\":0}" \
    | jq -e '.ok == false and .error == "conflict" and .revision == 1' >/dev/null
echo "OK  write, retry and conflict"

rpc device_preferences_read "{\"p_setup\":\"$setup_id\",\"p_limit\":200}" \
    | jq -e '.snapshot == true and (.values | length) == 1 and .values[0].enabled == false' >/dev/null
rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-3\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":true,\"p_expected_revision\":1}" \
    | jq -e '.ok == true and .revision == 2' >/dev/null
rpc device_preferences_read "{\"p_setup\":\"$setup_id\",\"p_cursor\":1,\"p_limit\":200}" \
    | jq -e '.snapshot == false and (.values | length) == 1 and .values[0].revision == 2' >/dev/null
echo "OK  snapshot and delta agree"

rpc device_setup_restore "{\"p_setup\":\"$setup_id\",\"p_expected_generation\":1,\"p_binding\":\"$binding\"}" \
    | jq -e '.generation == 2' >/dev/null
set +e
stale=$(rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-4\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":false,\"p_expected_revision\":2}" 2>&1)
set -e
printf '%s' "$stale" | grep -q 'binding_replaced'
rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":2,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-4\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":false,\"p_expected_revision\":2}" \
    | jq -e '.ok == true and .revision == 3' >/dev/null
echo "OK  restore bumps the generation and the old one is refused"

rpc device_setup_create "{\"p_setup\":\"$setup2_id\",\"p_label\":\"E2E TV\",\"p_platform\":\"android-tv\",\"p_binding\":\"$binding-2\",\"p_copy_from\":\"$setup_id\"}" \
    | jq -e '.generation == 1' >/dev/null
rpc device_preferences_read "{\"p_setup\":\"$setup2_id\",\"p_limit\":200}" \
    | jq -e '.snapshot == true and (.values | length) == 1 and .values[0].enabled == false' >/dev/null
rpc device_setups_list '{}' | jq -e 'length == 2' >/dev/null
echo "OK  copied setup inherits the choices"

query "update public.addons set name = 'E2E Addon Renamed' where user_id = '$user_id'" >/dev/null
rpc device_sources_list '{"p_profile":1}' \
    | jq -e --arg id "$source_id" '[.[] | select(.source_id == $id and .name == "E2E Addon Renamed")] | length == 1' >/dev/null
echo "OK  a rename keeps the source id"

echo "Target device preference E2E passed"
