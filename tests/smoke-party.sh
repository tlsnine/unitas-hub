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
    token=${3:-$host_token}
    curl --fail-with-body -sS \
        -X POST \
        -H "apikey: $anon_key" \
        -H "Authorization: Bearer $token" \
        -H "Content-Type: application/json" \
        --data "$body" \
        "$public_url/rest/v1/rpc/$function_name"
}

rpc_anon() {
    function_name=$1
    body=$2
    curl --fail-with-body -sS \
        -X POST \
        -H "apikey: $anon_key" \
        -H "Authorization: Bearer $anon_key" \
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
password="Party-$(openssl rand -hex 12)"
public_url=$(env_value SUPABASE_PUBLIC_URL)
anon_key=$(env_value ANON_KEY)
host_email="party-host-$stamp@example.invalid"
guest_email="party-guest-$stamp@example.invalid"
host_signup=$(mktemp)
guest_signup=$(mktemp)
media='{"type":"movie","meta_id":"party-smoke-1","meta_type":"movie","title":"Party Smoke"}'

cleanup() {
    rm -f "$host_signup" "$guest_signup"
    for address in "$host_email" "$guest_email"; do
        query "delete from auth.users where email = '$address'" >/dev/null 2>&1 || true
    done
}
trap cleanup EXIT

signup "$host_email" "$host_signup"
host_token=$(jq -er '.access_token' "$host_signup")
signup "$guest_email" "$guest_signup"
guest_token=$(jq -er '.access_token' "$guest_signup")

rpc watch_party_enabled '{}' | jq -e '. == true' >/dev/null
echo "OK  watch parties are enabled"

clock=$(rpc watch_party_clock '{}')
[ "$clock" -gt 1600000000000 ]
echo "OK  server clock answers epoch milliseconds"

created=$(rpc watch_party_create "{\"p_device_id\":\"party-smoke-host\",\"p_display_name\":\"Host\",\"p_media\":$media}")
party_id=$(printf '%s' "$created" | jq -er '.party.id')
party_code=$(printf '%s' "$created" | jq -er '.party.code')
host_member=$(printf '%s' "$created" | jq -er '.member_id')
printf '%s' "$party_code" | grep -Eq '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$'
printf '%s' "$created" | jq -e --arg m "$host_member" '.party.host_member_id == $m and (.members | length) == 1' >/dev/null
echo "OK  party created with a six-character code"

preview=$(rpc_anon watch_party_preview "{\"p_code\":\"$party_code\"}")
printf '%s' "$preview" | jq -e '.media.meta_id == "party-smoke-1" and .members == 1' >/dev/null
printf '%s' "$preview" | jq -e '.host.display_name == "Host"' >/dev/null
echo "OK  anonymous preview shows the title and the host"

joined=$(rpc watch_party_join "{\"p_code\":\"$party_code\",\"p_device_id\":\"party-smoke-guest\",\"p_display_name\":\"Guest\"}" "$guest_token")
guest_member=$(printf '%s' "$joined" | jq -er '.member_id')
[ "$guest_member" != "$host_member" ]
printf '%s' "$joined" | jq -e '(.members | length) == 2' >/dev/null
echo "OK  guest joined and took a second seat"

published=$(rpc watch_party_update "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-host\",\"p_playback\":{\"seq\":2,\"paused\":false,\"position_ms\":1500,\"rate\":1,\"at\":2}}")
printf '%s' "$published" | jq -e '.party.playback.seq == 2' >/dev/null
rpc watch_party_heartbeat "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-guest\"}" "$guest_token" \
    | jq -e '.party.playback.seq == 2' >/dev/null
echo "OK  playback reaches the other member through the heartbeat snapshot"

sent=$(rpc watch_party_send_message "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-guest\",\"p_body\":\"hello\",\"p_client_id\":\"smoke-client-1\"}" "$guest_token")
message_id=$(printf '%s' "$sent" | jq -er '.message.id')
printf '%s' "$sent" | jq -e '.message.mine == true and .message.body == "hello"' >/dev/null
rpc watch_party_send_message "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-guest\",\"p_body\":\"hello\",\"p_client_id\":\"smoke-client-1\"}" "$guest_token" \
    | jq -e --argjson id "$message_id" '.message.id == $id' >/dev/null
history=$(rpc watch_party_list_messages "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-host\"}")
printf '%s' "$history" | jq -e '(.messages | length) == 1 and .messages[0].mine == false' >/dev/null
rpc watch_party_list_messages "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-host\",\"p_after\":$message_id}" \
    | jq -e '(.messages | length) == 0' >/dev/null
echo "OK  chat is idempotent by client id and readable with a cursor"

rpc watch_party_set_host_only "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-host\",\"p_host_only\":true}" \
    | jq -e '.party.host_only == true' >/dev/null
rpc watch_party_update "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-guest\",\"p_playback\":{\"seq\":9,\"paused\":false,\"position_ms\":9000,\"rate\":1,\"at\":9}}" "$guest_token" \
    | jq -e '.party.playback.seq == 2' >/dev/null
rpc watch_party_end "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-guest\"}" "$guest_token" \
    | jq -e '.error == "not_host"' >/dev/null
echo "OK  host-only ignores a guest's playback and a guest cannot end"

rpc watch_party_remove_member "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-host\",\"p_member_id\":\"$guest_member\"}" \
    | jq -e '(.members | length) == 1' >/dev/null
rpc watch_party_heartbeat "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-guest\"}" "$guest_token" \
    | jq -e '.error == "not_member"' >/dev/null
rpc watch_party_join "{\"p_code\":\"$party_code\",\"p_device_id\":\"party-smoke-guest\",\"p_display_name\":\"Guest\"}" "$guest_token" \
    | jq -e '.error == "removed"' >/dev/null
echo "OK  a removed member cannot heartbeat or rejoin"

rpc watch_party_end "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-host\"}" | jq -e '.error == null' >/dev/null
rpc watch_party_heartbeat "{\"p_party_id\":\"$party_id\",\"p_device_id\":\"party-smoke-host\"}" \
    | jq -e '.error == "party_ended"' >/dev/null
echo "OK  ending the party closes it for every member"

echo "Watch party smoke test passed"
