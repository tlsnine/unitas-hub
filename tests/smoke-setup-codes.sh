#!/bin/sh

set -eu

command -v jq >/dev/null 2>&1 || { echo "jq is required" >&2; exit 1; }

env_value() {
    grep "^$1=" .env | head -n 1 | cut -d= -f2-
}

query() {
    docker compose exec -T db psql -U supabase_admin -d postgres -Atc "$1"
}

rpc() {
    function_name=$1
    body=$2
    token=${3:-$access_token}
    curl --fail-with-body -sS \
        -X POST \
        -H "apikey: $anon_key" \
        -H "Authorization: Bearer $token" \
        -H "Content-Type: application/json" \
        --data "$body" \
        "$public_url/rest/v1/rpc/$function_name"
}

signup() {
    address=$1
    out=$2
    curl --fail-with-body -sS \
        -X POST \
        -H "apikey: $anon_key" \
        -H "Authorization: Bearer $anon_key" \
        -H "Content-Type: application/json" \
        --data "{\"email\":\"$address\",\"password\":\"$password\"}" \
        "$public_url/auth/v1/signup" > "$out"
}

stamp=$(date -u +%s)
password="Setup-$(openssl rand -hex 12)"
public_url=$(env_value SUPABASE_PUBLIC_URL)
anon_key=$(env_value ANON_KEY)
owner_email="setup-owner-$stamp@example.invalid"
device_email="setup-device-$stamp@example.invalid"
setup_code="ABCDEFGHJKMN"
device_code="MNPRSTUVWXYZ"
claim_token="a1b2c3d4e5f60718a1b2c3d4e5f60718a1b2c3d4e5f60718a1b2c3d4e5f60718"
owner_signup=$(mktemp)
device_signup=$(mktemp)

cleanup() {
    rm -f "$owner_signup" "$device_signup"
    query "delete from public.iptv_providers where slug = 'setup-smoke'" >/dev/null 2>&1 || true
    for address in "$owner_email" "$device_email"; do
        query "delete from auth.users where email = '$address'" >/dev/null 2>&1 || true
    done
}
trap cleanup EXIT

signup "$owner_email" "$owner_signup"
owner_token=$(jq -er '.access_token' "$owner_signup")
owner_id=$(jq -er '.user.id' "$owner_signup")

signup "$device_email" "$device_signup"
device_token=$(jq -er '.access_token' "$device_signup")
device_id=$(jq -er '.user.id' "$device_signup")

access_token=$owner_token

# ---------------------------------------------------------------------------
# Account sync codes
# ---------------------------------------------------------------------------

issued=$(rpc generate_sync_code '{"p_pin":"1234"}')
sync_code=$(printf '%s' "$issued" | jq -er '.[0].code')
printf '%s' "$sync_code" | grep -Eq '^[A-Z2-9]{4}(-[A-Z2-9]{4}){4}$' || {
    echo "generate_sync_code returned an unexpected shape: $sync_code" >&2
    exit 1
}
echo "OK  sync code generated"

shown=$(rpc get_sync_code '{"p_pin":"1234"}')
[ "$(printf '%s' "$shown" | jq -er '.[0].code')" = "$sync_code" ]
echo "OK  get_sync_code returns the live code"

claimed=$(rpc claim_sync_code "{\"p_code\":\"$sync_code\",\"p_pin\":\"1234\",\"p_device_name\":\"Living Room TV\"}" "$device_token")
[ "$(printf '%s' "$claimed" | jq -er '.[0].success')" = "true" ]
[ "$(printf '%s' "$claimed" | jq -er '.[0].result_owner_id')" = "$owner_id" ]
echo "OK  device claims the code and is linked to the owner"

[ "$(query "select count(*) from public.linked_devices where owner_id = '$owner_id' and device_user_id = '$device_id'")" = "1" ]
echo "OK  linked_devices row written"

duplicate=$(rpc claim_sync_code "{\"p_code\":\"$sync_code\",\"p_pin\":\"1234\"}" "$device_token")
[ "$(printf '%s' "$duplicate" | jq -er '.[0].success')" = "true" ]
echo "OK  repeat claim is idempotent"

unlinked=$(rpc unlink_device "{\"p_device_user_id\":\"$device_id\"}")
[ "$(printf '%s' "$unlinked" | jq -er '.')" = "true" ]
[ "$(query "select count(*) from public.linked_devices where device_user_id = '$device_id'")" = "0" ]
echo "OK  unlink removes the link"

# ---------------------------------------------------------------------------
# Provider setup codes
# ---------------------------------------------------------------------------

query "insert into public.iptv_providers (slug, name, support)
       values ('setup-smoke', 'Setup Smoke TV', '{\"telegram\":\"setupsmoke\"}'::jsonb)" >/dev/null
query "insert into public.iptv_provider_packages (provider_id, name, addons)
       select id, 'Setup Smoke Gold',
              '[{\"name\":\"Smoke Addon\",\"url\":\"https://addons.example.com/manifest.json\"}]'::jsonb
       from public.iptv_providers where slug = 'setup-smoke'" >/dev/null
query "insert into public.iptv_provider_playlists
           (package_id, playlist_key, name, source_type, base_url, username, password, sort_order)
       select id, 'smoke-1', 'Smoke Live', 'xtream', 'https://portal.example.com', 'cust', 'secret', 0
       from public.iptv_provider_packages where name = 'Setup Smoke Gold'" >/dev/null
query "insert into public.iptv_provider_playlists
           (package_id, playlist_key, name, source_type, base_url, sort_order)
       select id, 'smoke-2', 'Smoke Pending', 'xtream', 'https://pending.example.com', 1
       from public.iptv_provider_packages where name = 'Setup Smoke Gold'" >/dev/null
query "insert into public.iptv_setup_codes (code_hash, package_id)
       select encode(extensions.digest('$setup_code', 'sha256'), 'hex'), id
       from public.iptv_provider_packages where name = 'Setup Smoke Gold'" >/dev/null
query "insert into public.iptv_setup_codes (code_hash, package_id)
       select encode(extensions.digest('$device_code', 'sha256'), 'hex'), id
       from public.iptv_provider_packages where name = 'Setup Smoke Gold'" >/dev/null

preview=$(curl --fail-with-body -sS \
    -X POST \
    -H "apikey: $anon_key" \
    -H "Authorization: Bearer $anon_key" \
    -H "Content-Type: application/json" \
    --data "{\"p_code\":\"$setup_code\"}" \
    "$public_url/rest/v1/rpc/preview_setup")
printf '%s' "$preview" | jq -e '.preview.provider_name == "Setup Smoke TV"' >/dev/null
printf '%s' "$preview" | jq -e '(.preview.playlists | length) == 1' >/dev/null
printf '%s' "$preview" | jq -e '.preview.addons == ["Smoke Addon"]' >/dev/null
if printf '%s' "$preview" | grep -q 'secret'; then
    echo "preview leaked a credential" >&2
    exit 1
fi
echo "OK  anonymous preview names the package and leaks nothing"

# The owner needs a profile to redeem into.
rpc sync_push_profiles '{"p_profiles":[{"profile_index":1,"name":"Main"}],"p_client_max_profiles":6,"p_origin_client_id":"setup-smoke"}' >/dev/null

redeemed=$(rpc redeem_setup "{\"p_code\":\"$setup_code\",\"p_profile_index\":1}")
printf '%s' "$redeemed" | jq -e '.ok == true and .status == "redeemed"' >/dev/null
printf '%s' "$redeemed" | jq -e '.added == 1 and .updated == 0' >/dev/null
printf '%s' "$redeemed" | jq -e '[.playlists[] | select(.action == "skipped") | .reason] | index("missing_login") != null' >/dev/null
[ "$(query "select count(*) from public.iptv_playlists where user_id = '$owner_id' and profile_id = 1")" = "1" ]
[ "$(query "select count(*) from public.addons where user_id = '$owner_id' and profile_id = 1 and url = 'https://addons.example.com/manifest.json'")" = "1" ]
[ "$(query "select count(*) from public.iptv_managed_playlists where user_id = '$owner_id'")" = "1" ]
[ "$(query "select count(*) from public.sync_invalidations where user_id = '$owner_id' and surface = 'iptv_playlists'")" -ge 1 ]
echo "OK  redeem installs the playlist, the add-on and the managed link"

again=$(rpc redeem_setup "{\"p_code\":\"$setup_code\",\"p_profile_index\":1}")
printf '%s' "$again" | jq -e '.status == "already_redeemed"' >/dev/null
[ "$(query "select count(*) from public.iptv_playlists where user_id = '$owner_id' and profile_id = 1")" = "1" ]
echo "OK  second redeem is idempotent"

# Signed-out device redeem, then claim into the account.
claim_hash=$(printf '%s' "$claim_token" | shasum -a 256 | cut -d' ' -f1)
device_redeem=$(curl --fail-with-body -sS \
    -X POST \
    -H "apikey: $anon_key" \
    -H "Authorization: Bearer $anon_key" \
    -H "Content-Type: application/json" \
    --data "{\"p_code\":\"$device_code\",\"p_claim_hash\":\"$claim_hash\"}" \
    "$public_url/rest/v1/rpc/device_redeem_setup")
printf '%s' "$device_redeem" | jq -e '.status == "redeemed" and .provider == "Setup Smoke TV"' >/dev/null
printf '%s' "$device_redeem" | jq -e '[.playlists[] | select(.action == "added") | .playlist_key] == ["smoke-1"]' >/dev/null
[ "$(query "select count(*) from public.iptv_playlists where user_id = '$owner_id' and profile_id = 1")" = "1" ]
echo "OK  device redeem answers with the playlists and installs nothing"

# The claiming account needs its own profile to install into.
rpc sync_push_profiles '{"p_profiles":[{"profile_index":1,"name":"Living Room"}],"p_client_max_profiles":6,"p_origin_client_id":"setup-smoke-device"}' "$device_token" >/dev/null

claimed_setup=$(rpc claim_device_setup "{\"p_claim_token\":\"$claim_token\",\"p_profile_index\":1}" "$device_token")
printf '%s' "$claimed_setup" | jq -e '.ok == true and .status == "claimed"' >/dev/null
[ "$(query "select count(*) from public.iptv_playlists where user_id = '$device_id' and profile_id = 1")" = "1" ]
echo "OK  claim_device_setup installs into the claiming account"

claimed_again=$(rpc claim_device_setup "{\"p_claim_token\":\"$claim_token\",\"p_profile_index\":1}" "$device_token")
printf '%s' "$claimed_again" | jq -e '.status == "already_redeemed"' >/dev/null
echo "OK  claim is idempotent"

unknown=$(rpc claim_device_setup "{\"p_claim_token\":\"0000000000000000000000000000000000000000000000000000000000000000\",\"p_profile_index\":1}" "$device_token")
printf '%s' "$unknown" | jq -e '.ok == false and .error == "not_found"' >/dev/null
echo "OK  unknown claim token is refused"

echo "Setup and sync code smoke test passed"
