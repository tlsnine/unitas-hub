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
    curl --fail-with-body -sS \
        -X POST \
        -H "apikey: $anon_key" \
        -H "Authorization: Bearer $access_token" \
        -H "Content-Type: application/json" \
        --data "$body" \
        "$public_url/rest/v1/rpc/$function_name"
}

stamp=$(date -u +%s)
password="Device-$(openssl rand -hex 12)"
public_url=$(env_value SUPABASE_PUBLIC_URL)
anon_key=$(env_value ANON_KEY)
email="device-prefs-$stamp@example.invalid"
signup_response=$(mktemp)
user_id=""
setup_id="11111111-1111-1111-1111-111111111111"
setup2_id="22222222-2222-2222-2222-222222222222"
binding="binding-$(openssl rand -hex 16)"

cleanup() {
    rm -f "$signup_response"
    if [ -n "$user_id" ]; then
        query "delete from auth.users where id = '$user_id'" >/dev/null 2>&1 || true
    fi
}
trap cleanup EXIT

curl --fail-with-body -sS \
    -X POST \
    -H "apikey: $anon_key" \
    -H "Authorization: Bearer $anon_key" \
    -H "Content-Type: application/json" \
    --data "{\"email\":\"$email\",\"password\":\"$password\"}" \
    "$public_url/auth/v1/signup" > "$signup_response"

access_token=$(jq -er '.access_token' "$signup_response")
user_id=$(jq -er '.user.id' "$signup_response")

rpc sync_push_profiles '{"p_profiles":[{"profile_index":1,"name":"Device Smoke"}],"p_client_max_profiles":6,"p_origin_client_id":"device-smoke"}' >/dev/null
query "insert into public.addons (user_id, profile_id, url, name, enabled)
       values ('$user_id', 1, 'https://addons.example.com/manifest.json', 'Smoke Addon', true)" >/dev/null

created=$(rpc device_setup_create "{\"p_setup\":\"$setup_id\",\"p_label\":\"Smoke Mac\",\"p_platform\":\"macos\",\"p_binding\":\"$binding\"}")
printf '%s' "$created" | jq -e --arg id "$setup_id" '.id == $id and .generation == 1' >/dev/null
echo "OK  setup created"

rpc device_setup_create "{\"p_setup\":\"$setup_id\",\"p_label\":\"Smoke Mac\",\"p_platform\":\"macos\",\"p_binding\":\"$binding\"}" \
    | jq -e '.generation == 1' >/dev/null
echo "OK  retried create is idempotent"

rpc device_setups_list '{}' | jq -e 'length == 1 and .[0].label == "Smoke Mac" and .[0].revision == 0' >/dev/null
echo "OK  setup listed"

sources=$(rpc device_sources_list '{"p_profile":1}')
source_id=$(printf '%s' "$sources" | jq -er '[.[] | select(.kind == "addon")][0].source_id')
printf '%s' "$sources" | jq -e '[.[] | select(.kind == "addon")][0].account_enabled == true' >/dev/null
[ "$(rpc device_sources_list '{"p_profile":1}' | jq -r --arg id "$source_id" '[.[] | select(.source_id == $id)] | length')" = "1" ]
echo "OK  sources listed with a stable id"

rpc device_preferences_read "{\"p_setup\":\"$setup_id\",\"p_limit\":200}" \
    | jq -e '.snapshot == true and (.values | length) == 0 and .cursor == 0' >/dev/null
echo "OK  first read is an empty snapshot"

written=$(rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-1\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":false,\"p_expected_revision\":0}")
printf '%s' "$written" | jq -e '.ok == true and .enabled == false and .revision == 1' >/dev/null
echo "OK  choice written"

rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-1\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":false,\"p_expected_revision\":0}" \
    | jq -e '.revision == 1' >/dev/null
echo "OK  retried mutation does not append"

rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-2\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":true,\"p_expected_revision\":0}" \
    | jq -e '.ok == false and .error == "conflict" and .revision == 1' >/dev/null
echo "OK  stale revision answers a conflict"

rpc device_preferences_read "{\"p_setup\":\"$setup_id\",\"p_limit\":200}" \
    | jq -e '.snapshot == true and (.values | length) == 1 and .values[0].enabled == false and .cursor == 1' >/dev/null
rpc device_preferences_read "{\"p_setup\":\"$setup_id\",\"p_cursor\":1,\"p_limit\":200}" \
    | jq -e '.snapshot == false and (.values | length) == 0 and .cursor == 1' >/dev/null
echo "OK  snapshot collapses the log and the delta resumes from the cursor"

rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-3\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":true,\"p_expected_revision\":1}" \
    | jq -e '.ok == true and .revision == 2' >/dev/null
rpc device_preferences_read "{\"p_setup\":\"$setup_id\",\"p_cursor\":1,\"p_limit\":200}" \
    | jq -e '.snapshot == false and (.values | length) == 1 and .values[0].revision == 2' >/dev/null
echo "OK  a later write appears in the delta"

restored=$(rpc device_setup_restore "{\"p_setup\":\"$setup_id\",\"p_expected_generation\":1,\"p_binding\":\"$binding\"}")
printf '%s' "$restored" | jq -e '.generation == 2' >/dev/null
rpc device_preferences_read "{\"p_setup\":\"$setup_id\",\"p_limit\":200}" | jq -e '.generation == 2' >/dev/null
echo "OK  restore bumps the generation"

set +e
stale=$(rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-4\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":false,\"p_expected_revision\":2}" 2>&1)
set -e
printf '%s' "$stale" | grep -q 'binding_replaced'
echo "OK  a stale generation is refused"

rpc device_preference_write "{\"p_setup\":\"$setup_id\",\"p_generation\":2,\"p_binding\":\"$binding\",\"p_mutation\":\"mut-4\",\"p_profile\":1,\"p_source\":\"$source_id\",\"p_enabled\":false,\"p_expected_revision\":2}" \
    | jq -e '.ok == true and .revision == 3' >/dev/null
echo "OK  the restored generation writes"

rpc device_setup_create "{\"p_setup\":\"$setup2_id\",\"p_label\":\"Smoke TV\",\"p_platform\":\"android-tv\",\"p_binding\":\"$binding-2\",\"p_copy_from\":\"$setup_id\"}" \
    | jq -e '.generation == 1' >/dev/null
rpc device_preferences_read "{\"p_setup\":\"$setup2_id\",\"p_limit\":200}" \
    | jq -e '.snapshot == true and (.values | length) == 1 and .values[0].enabled == false' >/dev/null
echo "OK  a copied setup inherits the choices"

rpc device_setups_list '{}' | jq -e 'length == 2' >/dev/null
query "update public.addons set name = 'Smoke Addon Renamed' where user_id = '$user_id'" >/dev/null
rpc device_sources_list '{"p_profile":1}' \
    | jq -e --arg id "$source_id" '[.[] | select(.source_id == $id and .name == "Smoke Addon Renamed")] | length == 1' >/dev/null
echo "OK  a rename keeps the source id"

echo "Device preference smoke test passed"
