#!/bin/sh

# End-to-end check of migration 019 against the HOSTED project in .env.
#
# Creates two throwaway confirmed users (host and guest), runs a whole party
# through its lifecycle, and deletes them. Reads .env (never prints it) and
# needs NUVIO_DATABASE_URL, SUPABASE_PUBLIC_URL, ANON_KEY and SERVICE_ROLE_KEY.
#
#   ./tests/e2e-target-party.sh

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
password="PartyE2E-$(openssl rand -hex 10)"
host_email="party-e2e-host-$stamp@example.invalid"
guest_email="party-e2e-guest-$stamp@example.invalid"
media='{"type":"movie","meta_id":"party-e2e-1","meta_type":"movie","title":"Party E2E"}'

cleanup() {
    query "delete from auth.users where email in ('$host_email','$guest_email')" >/dev/null 2>&1 || true
}
trap cleanup EXIT

create_user() {
    curl --fail-with-body -sS -X POST \
        -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
        -H "Content-Type: application/json" \
        --data "{\"email\":\"$1\",\"password\":\"$password\",\"email_confirm\":true}" \
        "$SUPABASE_PUBLIC_URL/auth/v1/admin/users" >/dev/null
}

token_for() {
    curl --fail-with-body -sS -X POST \
        -H "apikey: $ANON_KEY" -H "Content-Type: application/json" \
        --data "{\"email\":\"$1\",\"password\":\"$password\"}" \
        "$SUPABASE_PUBLIC_URL/auth/v1/token?grant_type=password" | jq -er '.access_token'
}

rpc() {
    function_name=$1
    body=$2
    token=${3:-$host_token}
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

create_user "$host_email"
create_user "$guest_email"
host_token=$(token_for "$host_email")
guest_token=$(token_for "$guest_email")
echo "OK  two temporary users created"

rpc watch_party_enabled '{}' | jq -e '. == true' >/dev/null
echo "OK  watch parties are enabled"

created=$(rpc watch_party_create "{\"p_device_id\":\"party-e2e-host\",\"p_display_name\":\"Host\",\"p_media\":$media}")
party_id=$(printf '%s' "$created" | jq -er '.party.id')
party_code=$(printf '%s' "$created" | jq -er '.party.code')
host_member=$(printf '%s' "$created" | jq -er '.member_id')
printf '%s' "$created" | jq -e --arg m "$host_member" '.party.host_member_id == $m and (.members | length) == 1' >/dev/null
echo "OK  party created ($party_code)"

preview=$(rpc_anon watch_party_preview "{\"p_code\":\"$party_code\"}")
printf '%s' "$preview" | jq -e '.media.meta_id == "party-e2e-1" and .members == 1' >/dev/null
echo "OK  anonymous preview"

joined=$(rpc watch_party_join "{\"p_code\":\"$party_code\",\"p_device_id\":\"party-e2e-guest\",\"p_display_name\":\"Guest\"}" "$guest_token")
guest_member=$(printf '%s' "$joined" | jq -er '.member_id')
printf '%s' "$joined" | jq -e '(.members | length) == 2' >/dev/null
echo "OK  guest joined"

rpc watch_party_update "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-host\",\"p_playback\":{\"seq\":2,\"paused\":false,\"position_ms\":1500,\"rate\":1,\"at\":2}}" \
    | jq -e '.party.playback.seq == 2' >/dev/null
rpc watch_party_heartbeat "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-guest\"}" "$guest_token" \
    | jq -e '.party.playback.seq == 2' >/dev/null
echo "OK  playback reaches the guest through the heartbeat"

sent=$(rpc watch_party_send_message "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-guest\",\"p_body\":\"hello\",\"p_client_id\":\"e2e-client-1\"}" "$guest_token")
message_id=$(printf '%s' "$sent" | jq -er '.message.id')
rpc watch_party_send_message "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-guest\",\"p_body\":\"hello\",\"p_client_id\":\"e2e-client-1\"}" "$guest_token" \
    | jq -e --argjson id "$message_id" '.message.id == $id' >/dev/null
rpc watch_party_list_messages "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-host\"}" \
    | jq -e '(.messages | length) == 1 and .messages[0].mine == false' >/dev/null
echo "OK  chat is stored and idempotent"

rpc watch_party_set_host_only "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-host\",\"p_host_only\":true}" \
    | jq -e '.party.host_only == true' >/dev/null
rpc watch_party_update "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-guest\",\"p_playback\":{\"seq\":9,\"paused\":false,\"position_ms\":9000,\"rate\":1,\"at\":9}}" "$guest_token" \
    | jq -e '.party.playback.seq == 2' >/dev/null
rpc watch_party_end "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-guest\"}" "$guest_token" \
    | jq -e '.error == "not_host"' >/dev/null
echo "OK  host-only is enforced"

rpc watch_party_remove_member "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-host\",\"p_member_id\":\"$guest_member\"}" \
    | jq -e '(.members | length) == 1' >/dev/null
rpc watch_party_join "{\"p_code\":\"$party_code\",\"p_device_id\":\"party-e2e-guest\",\"p_display_name\":\"Guest\"}" "$guest_token" \
    | jq -e '.error == "removed"' >/dev/null
echo "OK  a removed member cannot rejoin"

rpc watch_party_end "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-host\"}" | jq -e '.error == null' >/dev/null
rpc watch_party_heartbeat "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-e2e-host\"}" \
    | jq -e '.error == "party_ended"' >/dev/null
echo "OK  end closes the party"

channels=$(query "select count(*) from pg_policies where schemaname='realtime' and tablename='messages' and policyname like 'watch_party%'")
echo "NOTE realtime channel policies on the target: $channels (0 means Realtime private channels stay denied; the RPC path still syncs)"

echo "Target watch party E2E passed"
