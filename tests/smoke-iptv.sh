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

email="iptv-smoke-$(date -u +%s)@example.invalid"
password="Iptv-$(openssl rand -hex 12)"
public_url=$(env_value SUPABASE_PUBLIC_URL)
anon_key=$(env_value ANON_KEY)
signup_response=$(mktemp)
user_id=""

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

rpc sync_push_profiles '{"p_profiles":[{"profile_index":1,"name":"IPTV Smoke"}],"p_client_max_profiles":6,"p_origin_client_id":"iptv-smoke"}' >/dev/null
echo "OK  profile created"

first_push=$(rpc sync_push_iptv_playlists_v2 '{
  "p_profile_id": 1,
  "p_expected_revision": null,
  "p_playlists": [
    {"playlist_key":"smoke-xtream","source_type":"xtream","name":"Smoke Xtream","enabled":true,"sort_order":0,"base_url":"http://provider.example.com","username":"smoke","password":"secret","epg_url":"http://provider.example.com/epg.xml","content_types":["live"]}
  ],
  "p_source_types": ["xtream","m3u_url","m3u_file","stalker"],
  "p_delete_all": false,
  "p_mutation_id": "smoke-mutation-1",
  "p_expected_generation": null
}')
printf '%s' "$first_push" | jq -e '.status == "ok" and .revision == 1 and .deduped == false' >/dev/null
echo "OK  first v2 push"

pull=$(rpc sync_pull_iptv_playlists_v2 '{"p_profile_id":1}')
printf '%s' "$pull" | jq -e '.revision == 1 and (.generation | type == "number") and (.playlists | length == 1)' >/dev/null
printf '%s' "$pull" | jq -e '.playlists[0] | .playlist_key == "smoke-xtream" and .password == "secret" and .source_type == "xtream"' >/dev/null
echo "OK  v2 pull"

dedupe=$(rpc sync_push_iptv_playlists_v2 '{
  "p_profile_id": 1,
  "p_expected_revision": 1,
  "p_playlists": [
    {"playlist_key":"smoke-xtream","source_type":"xtream","name":"Smoke Xtream","enabled":true,"sort_order":0,"base_url":"http://provider.example.com","username":"smoke","password":"secret","epg_url":"http://provider.example.com/epg.xml","content_types":["live"]}
  ],
  "p_source_types": ["xtream","m3u_url","m3u_file","stalker"],
  "p_delete_all": false,
  "p_mutation_id": "smoke-mutation-1",
  "p_expected_generation": null
}')
printf '%s' "$dedupe" | jq -e '.status == "ok" and .deduped == true and .revision == 1' >/dev/null
echo "OK  v2 idempotent retry"

conflict=$(rpc sync_push_iptv_playlists_v2 '{
  "p_profile_id": 1,
  "p_expected_revision": 0,
  "p_playlists": [],
  "p_source_types": ["xtream"],
  "p_delete_all": false,
  "p_mutation_id": "smoke-mutation-2",
  "p_expected_generation": null
}')
printf '%s' "$conflict" | jq -e '.status == "conflict" and .current_revision == 1 and (.current_rows | length == 1)' >/dev/null
echo "OK  v2 conflict"

second_push=$(rpc sync_push_iptv_playlists_v2 '{
  "p_profile_id": 1,
  "p_expected_revision": 1,
  "p_playlists": [
    {"playlist_key":"smoke-xtream","source_type":"xtream","name":"Smoke Xtream","enabled":true,"sort_order":0,"base_url":"http://provider.example.com","username":"smoke","password":"secret"},
    {"playlist_key":"smoke-m3u","source_type":"m3u_url","name":"Smoke M3U","enabled":true,"sort_order":1,"url":"http://provider.example.com/list.m3u","base_url":"http://provider.example.com/list.m3u"}
  ],
  "p_source_types": ["xtream","m3u_url","m3u_file","stalker"],
  "p_delete_all": false,
  "p_mutation_id": "smoke-mutation-3",
  "p_expected_generation": null
}')
printf '%s' "$second_push" | jq -e '.status == "ok" and .revision == 2' >/dev/null
pull=$(rpc sync_pull_iptv_playlists_v2 '{"p_profile_id":1}')
printf '%s' "$pull" | jq -e '.revision == 2 and (.playlists | length == 2)' >/dev/null
echo "OK  v2 second row"

rpc sync_push_iptv_overlay '{
  "p_profile_id": 1,
  "p_items": [
    {"kind":"channel","okey":"channel-1","playlist_id":"smoke-xtream","value":{"hidden":true,"pinned":true},"updated_at":1000}
  ],
  "p_origin_client_id": "iptv-smoke"
}' >/dev/null
overlay=$(rpc sync_pull_iptv_overlay_delta '{"p_profile_id":1,"p_since_event_id":0,"p_limit":500}')
printf '%s' "$overlay" | jq -e 'length == 1 and .[0].operation == "upsert" and .[0].kind == "channel" and .[0].okey == "channel-1"' >/dev/null
first_event=$(printf '%s' "$overlay" | jq -er '.[0].event_id')

rpc sync_delete_iptv_overlay '{
  "p_profile_id": 1,
  "p_keys": [{"kind":"channel","okey":"channel-1"}],
  "p_origin_client_id": "iptv-smoke"
}' >/dev/null
overlay=$(rpc sync_pull_iptv_overlay_delta "{\"p_profile_id\":1,\"p_since_event_id\":$first_event,\"p_limit\":500}")
printf '%s' "$overlay" | jq -e 'length == 1 and .[0].operation == "delete"' >/dev/null
echo "OK  overlay delta"

v1_push=$(rpc sync_push_iptv_playlists '{
  "p_profile_id": 1,
  "p_playlists": [],
  "p_source_types": ["xtream","m3u_url","m3u_file","stalker"]
}')
test -z "$v1_push"
pull=$(rpc sync_pull_iptv_playlists_v2 '{"p_profile_id":1}')
printf '%s' "$pull" | jq -e '.revision == 2 and (.playlists | length == 0)' >/dev/null
echo "OK  v1 full replace"

rpc sync_push_xtream_accounts '{
  "p_profile_id": 1,
  "p_accounts": [
    {"base_url":"http://legacy.example.com","username":"legacy","password":"secret","name":"Legacy","enabled":true,"sort_order":0}
  ]
}' >/dev/null
legacy_rows=$(query "select count(*) from public.xtream_accounts where user_id = '$user_id' and profile_id = 1")
test "$legacy_rows" = "1"
echo "OK  legacy xtream accounts"

echo "IPTV smoke test passed"
