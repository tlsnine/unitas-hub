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

email="pairing-smoke-$(date -u +%s)@example.invalid"
password="Pairing-$(openssl rand -hex 12)"
public_url=$(env_value SUPABASE_PUBLIC_URL)
anon_key=$(env_value ANON_KEY)
signup_response=$(mktemp)
user_id=""
code="PAIR$(date -u +%s | tail -c 5)"
secret="pairing-secret-$(openssl rand -hex 8)"
hash=$(printf '%s' "$secret" | shasum -a 256 | cut -d' ' -f1)

cleanup() {
    rm -f "$signup_response"
    query "delete from public.iptv_pairing_sessions where code = '$code'" >/dev/null 2>&1 || true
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

create=$(rpc_anon create_iptv_pairing "{\"p_code\":\"$code\",\"p_code_hash\":\"$hash\"}")
printf '%s' "$create" | jq -e --arg code "$code" '.[0].code == $code and (.[0].expires_at | test("T.*Z$"))' >/dev/null
echo "OK  pairing created"

pending=$(rpc_anon poll_iptv_pairing "{\"p_code\":\"$code\",\"p_code_hash\":\"$hash\"}")
printf '%s' "$pending" | jq -e '.[0].status == "pending" and .[0].payload == null' >/dev/null
echo "OK  poll pending"

submitted=$(rpc submit_iptv_pairing "{\"p_code\":\"$code\",\"p_playlist\":{\"playlist_key\":\"pairing-smoke\",\"source_type\":\"m3u_url\",\"name\":\"Pairing Smoke\",\"enabled\":true,\"sort_order\":0,\"url\":\"http://example.com/list.m3u\",\"base_url\":\"http://example.com/list.m3u\"}}")
printf '%s' "$submitted" | jq -e '.ok == true' >/dev/null
echo "OK  submit"

delivered=$(rpc_anon poll_iptv_pairing "{\"p_code\":\"$code\",\"p_code_hash\":\"$hash\"}")
printf '%s' "$delivered" | jq -e '.[0].status == "consumed" and .[0].payload.playlist_key == "pairing-smoke"' >/dev/null
echo "OK  payload delivered once"

withheld=$(rpc_anon poll_iptv_pairing "{\"p_code\":\"$code\",\"p_code_hash\":\"$hash\"}")
printf '%s' "$withheld" | jq -e '.[0].status == "consumed" and .[0].payload == null' >/dev/null
echo "OK  payload withheld"

managed=$(rpc get_managed_playlists '{"p_profile_id":1}')
printf '%s' "$managed" | jq -e 'length == 0' >/dev/null
detached=$(rpc detach_managed_playlist '{"p_profile_id":1,"p_playlist_key":"pairing-smoke"}')
printf '%s' "$detached" | jq -e '.detached == false' >/dev/null
echo "OK  managed playlists"

echo "Pairing smoke test passed"
