#!/bin/sh

# End-to-end check of migration 018 against the HOSTED project in .env.
#
# The CI smoke scripts assume the local compose stack (docker compose exec db).
# This one talks to the hosted project with psql + the REST API instead, creates
# two throwaway confirmed users, exercises the sync-code and setup-code flows,
# and deletes everything it made. Run it after `sh scripts/hosted-migrate.sh`:
#
#   ./tests/e2e-target-setup-codes.sh
#
# It reads .env (never prints it) and needs NUVIO_DATABASE_URL, SUPABASE_PUBLIC_URL,
# ANON_KEY and SERVICE_ROLE_KEY.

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
password="SetupE2E-$(openssl rand -hex 10)"
owner_email="setup-e2e-owner-$stamp@example.invalid"
device_email="setup-e2e-device-$stamp@example.invalid"
provider_slug="setup-e2e-$stamp"
setup_code="ABCDEFGHJKMN"
device_code="MNPRSTUVWXYZ"
claim_token="a1b2c3d4e5f60718a1b2c3d4e5f60718a1b2c3d4e5f60718a1b2c3d4e5f60718"
owner_id=""
device_id=""

cleanup() {
    query "delete from public.iptv_providers where slug = '$provider_slug'" >/dev/null 2>&1 || true
    query "delete from auth.users where email in ('$owner_email','$device_email')" >/dev/null 2>&1 || true
}
trap cleanup EXIT

create_user() {
    curl --fail-with-body -sS -X POST \
        -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
        -H "Content-Type: application/json" \
        --data "{\"email\":\"$1\",\"password\":\"$password\",\"email_confirm\":true}" \
        "$SUPABASE_PUBLIC_URL/auth/v1/admin/users"
}

token_for() {
    curl --fail-with-body -sS -X POST \
        -H "apikey: $ANON_KEY" -H "Content-Type: application/json" \
        --data "{\"email\":\"$1\",\"password\":\"$password\"}" \
        "$SUPABASE_PUBLIC_URL/auth/v1/token?grant_type=password"
}

rpc() {
    function_name=$1
    body=$2
    token=${3:-$owner_token}
    curl --fail-with-body -sS -X POST \
        -H "apikey: $ANON_KEY" -H "Authorization: Bearer $token" \
        -H "Content-Type: application/json" --data "$body" \
        "$SUPABASE_PUBLIC_URL/rest/v1/rpc/$function_name"
}

rpc_anon() {
    function_name=$1
    body=$2
    curl --fail-with-body -sS -X POST \
        -H "apikey: $ANON_KEY" -H "Authorization: Bearer $ANON_KEY" \
        -H "Content-Type: application/json" --data "$body" \
        "$SUPABASE_PUBLIC_URL/rest/v1/rpc/$function_name"
}

owner_id=$(create_user "$owner_email" | jq -er '.id')
device_id=$(create_user "$device_email" | jq -er '.id')
owner_token=$(token_for "$owner_email" | jq -er '.access_token')
device_token=$(token_for "$device_email" | jq -er '.access_token')
echo "OK  two temporary users created"

# --- Account sync codes ----------------------------------------------------
sync_code=$(rpc generate_sync_code '{"p_pin":"1234"}' | jq -er '.[0].code')
printf '%s' "$sync_code" | grep -Eq '^[A-Z2-9]{4}(-[A-Z2-9]{4}){4}$'
echo "OK  sync code generated"

rpc get_sync_code '{"p_pin":"1234"}' | jq -e --arg c "$sync_code" '.[0].code == $c' >/dev/null
echo "OK  get_sync_code returns the live code"

rpc claim_sync_code "{\"p_code\":\"$sync_code\",\"p_pin\":\"1234\",\"p_device_name\":\"E2E TV\"}" "$device_token" \
    | jq -e --arg o "$owner_id" '.[0].success == true and .[0].result_owner_id == $o' >/dev/null
[ "$(query "select count(*) from public.linked_devices where owner_id = '$owner_id' and device_user_id = '$device_id'")" = "1" ]
echo "OK  device linked to the owner"

rpc claim_sync_code "{\"p_code\":\"$sync_code\",\"p_pin\":\"1234\"}" "$device_token" \
    | jq -e '.[0].success == true' >/dev/null
echo "OK  repeat claim is idempotent"

rpc unlink_device "{\"p_device_user_id\":\"$device_id\"}" | jq -e '. == true' >/dev/null
[ "$(query "select count(*) from public.linked_devices where device_user_id = '$device_id'")" = "0" ]
echo "OK  unlink removes the link"

# --- Provider setup codes --------------------------------------------------
query "insert into public.iptv_providers (slug, name, support)
       values ('$provider_slug', 'E2E TV', '{\"telegram\":\"e2etv\"}'::jsonb)" >/dev/null
query "insert into public.iptv_provider_packages (provider_id, name, addons)
       select id, 'E2E Gold',
              '[{\"name\":\"E2E Addon\",\"url\":\"https://addons.example.com/manifest.json\"}]'::jsonb
       from public.iptv_providers where slug = '$provider_slug'" >/dev/null
query "insert into public.iptv_provider_playlists
           (package_id, playlist_key, name, source_type, base_url, username, password, sort_order)
       select id, 'e2e-1', 'E2E Live', 'xtream', 'https://portal.example.com', 'cust', 'secret', 0
       from public.iptv_provider_packages where provider_id = (select id from public.iptv_providers where slug = '$provider_slug')" >/dev/null
query "insert into public.iptv_provider_playlists
           (package_id, playlist_key, name, source_type, base_url, sort_order)
       select id, 'e2e-2', 'E2E Pending', 'xtream', 'https://pending.example.com', 1
       from public.iptv_provider_packages where provider_id = (select id from public.iptv_providers where slug = '$provider_slug')" >/dev/null
query "insert into public.iptv_setup_codes (code_hash, package_id)
       select encode(extensions.digest('$setup_code', 'sha256'), 'hex'), id
       from public.iptv_provider_packages where provider_id = (select id from public.iptv_providers where slug = '$provider_slug')" >/dev/null
query "insert into public.iptv_setup_codes (code_hash, package_id)
       select encode(extensions.digest('$device_code', 'sha256'), 'hex'), id
       from public.iptv_provider_packages where provider_id = (select id from public.iptv_providers where slug = '$provider_slug')" >/dev/null

preview=$(rpc_anon preview_setup "{\"p_code\":\"$setup_code\"}")
printf '%s' "$preview" | jq -e '.preview.provider_name == "E2E TV"' >/dev/null
printf '%s' "$preview" | jq -e '(.preview.playlists | length) == 1' >/dev/null
if printf '%s' "$preview" | grep -q secret; then
    echo "preview leaked a credential" >&2
    exit 1
fi
echo "OK  anonymous preview names the package and leaks nothing"

rpc sync_push_profiles '{"p_profiles":[{"profile_index":1,"name":"Main"}],"p_client_max_profiles":6,"p_origin_client_id":"setup-e2e"}' >/dev/null
rpc redeem_setup "{\"p_code\":\"$setup_code\",\"p_profile_index\":1}" \
    | jq -e '.ok == true and .status == "redeemed" and .added == 1' >/dev/null
[ "$(query "select count(*) from public.iptv_playlists where user_id = '$owner_id' and profile_id = 1")" = "1" ]
[ "$(query "select count(*) from public.addons where user_id = '$owner_id' and profile_id = 1 and url = 'https://addons.example.com/manifest.json'")" = "1" ]
[ "$(query "select count(*) from public.iptv_managed_playlists where user_id = '$owner_id'")" = "1" ]
echo "OK  redeem installs the playlist, the add-on and the managed link"

rpc redeem_setup "{\"p_code\":\"$setup_code\",\"p_profile_index\":1}" | jq -e '.status == "already_redeemed"' >/dev/null
[ "$(query "select count(*) from public.iptv_playlists where user_id = '$owner_id' and profile_id = 1")" = "1" ]
echo "OK  second redeem is idempotent"

claim_hash=$(printf '%s' "$claim_token" | shasum -a 256 | cut -d' ' -f1)
rpc_anon device_redeem_setup "{\"p_code\":\"$device_code\",\"p_claim_hash\":\"$claim_hash\"}" \
    | jq -e '.status == "redeemed" and ([.playlists[] | select(.action == "added") | .playlist_key] == ["e2e-1"])' >/dev/null
echo "OK  device redeem answers with the playlists"

rpc sync_push_profiles '{"p_profiles":[{"profile_index":1,"name":"Living Room"}],"p_client_max_profiles":6,"p_origin_client_id":"setup-e2e-device"}' "$device_token" >/dev/null
rpc claim_device_setup "{\"p_claim_token\":\"$claim_token\",\"p_profile_index\":1}" "$device_token" \
    | jq -e '.ok == true and .status == "claimed"' >/dev/null
[ "$(query "select count(*) from public.iptv_playlists where user_id = '$device_id' and profile_id = 1")" = "1" ]
echo "OK  claim installs into the claiming account"

rpc claim_device_setup "{\"p_claim_token\":\"$claim_token\",\"p_profile_index\":1}" "$device_token" \
    | jq -e '.status == "already_redeemed"' >/dev/null
echo "OK  claim is idempotent"

echo "Target setup and sync code E2E passed"
