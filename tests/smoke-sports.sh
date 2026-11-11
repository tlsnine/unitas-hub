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

email="sports-smoke-$(date -u +%s)@example.invalid"
password="Sports-$(openssl rand -hex 12)"
public_url=$(env_value SUPABASE_PUBLIC_URL)
anon_key=$(env_value ANON_KEY)
signup_response=$(mktemp)
user_id=""
announcement_id="sports-smoke-$(date -u +%s)"

cleanup() {
    rm -f "$signup_response"
    if [ -n "$announcement_id" ]; then
        query "delete from public.app_announcements where id = '$announcement_id'" >/dev/null 2>&1 || true
    fi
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

rpc sync_push_profiles '{"p_profiles":[{"profile_index":1,"name":"Sports Smoke"}],"p_client_max_profiles":6,"p_origin_client_id":"sports-smoke"}' >/dev/null

rpc sync_push_radar '{
  "p_profile_id": 1,
  "p_follows": [
    {"league_id":"epl","sport":"football","sort_order":0},
    {"league_id":"nba","sport":"basketball","name":"NBA","custom":true,"sort_order":1,"keywords":["basketball"]}
  ],
  "p_teams": [
    {"team_id":"team-1","name":"Team One","sport":"football","league_id":"epl","league":"Premier League","sort_order":0,"keywords":["team"]}
  ],
  "p_prefs": {"featured_event_id":"evt-1","opt_in_state":"opted_in","promo_dismissed":true}
}' >/dev/null

follows=$(curl --fail-with-body -sS \
    -H "apikey: $anon_key" \
    -H "Authorization: Bearer $access_token" \
    "$public_url/rest/v1/radar_follows?select=league_id,sport&profile_id=eq.1")
printf '%s' "$follows" | jq -e 'length == 2' >/dev/null

teams=$(curl --fail-with-body -sS \
    -H "apikey: $anon_key" \
    -H "Authorization: Bearer $access_token" \
    "$public_url/rest/v1/radar_team_follows?select=team_id&profile_id=eq.1")
printf '%s' "$teams" | jq -e 'length == 1 and .[0].team_id == "team-1"' >/dev/null

prefs=$(curl --fail-with-body -sS \
    -H "apikey: $anon_key" \
    -H "Authorization: Bearer $access_token" \
    "$public_url/rest/v1/radar_prefs?select=featured_event_id,opt_in_state,promo_dismissed&profile_id=eq.1")
printf '%s' "$prefs" | jq -e '.[0].featured_event_id == "evt-1" and .[0].opt_in_state == "opted_in" and .[0].promo_dismissed == true' >/dev/null
echo "OK  radar sync"

query "insert into public.app_announcements (id, title, body, kind, starts_at, platforms)
       values ('$announcement_id', 'Smoke announcement', 'Hello from the smoke test', 'info', now() - interval '1 minute', null)" >/dev/null

announcements=$(rpc_anon get_app_announcements '{"p_platform":"desktop"}')
printf '%s' "$announcements" | jq -e --arg id "$announcement_id" 'any(.id == $id)' >/dev/null
echo "OK  announcements"

echo "Sports and announcements smoke test passed"
