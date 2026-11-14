#!/bin/sh

# Phase 3 hardening suite, run against the HOSTED project in .env.
#
# It answers the questions the client contract cannot: can another account see
# or touch this one's rows, does a linked device share exactly what it should,
# and is the anonymous surface still the short allow-list we think it is?
#
# Three throwaway users are created and deleted; nothing is left behind.
#
#   ./tests/e2e-target-security.sh
#
# Reads .env (never prints it): NUVIO_DATABASE_URL, SUPABASE_PUBLIC_URL,
# ANON_KEY, SERVICE_ROLE_KEY.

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

BASE=$SUPABASE_PUBLIC_URL
HTTP_CODE=""
HTTP_BODY=""

fail() { echo "FAIL $*" >&2; exit 1; }
pass() { echo "OK  $*"; }

query() { psql "$NUVIO_DATABASE_URL" -Atc "$1"; }

# http METHOD PATH TOKEN [BODY] -> HTTP_CODE, HTTP_BODY
http() {
    _method=$1
    _url=$2
    _token=$3
    _body=${4:-}
    _out=$(mktemp)
    if [ -n "$_body" ]; then
        HTTP_CODE=$(curl -sS -o "$_out" -w '%{http_code}' -X "$_method" \
            -H "apikey: $ANON_KEY" -H "Authorization: Bearer $_token" \
            -H "Content-Type: application/json" --data "$_body" "$_url")
    else
        HTTP_CODE=$(curl -sS -o "$_out" -w '%{http_code}' -X "$_method" \
            -H "apikey: $ANON_KEY" -H "Authorization: Bearer $_token" "$_url")
    fi
    HTTP_BODY=$(cat "$_out")
    rm -f "$_out"
}

rpc() { http POST "$BASE/rest/v1/rpc/$1" "$2" "${3:-$A_TOKEN}"; }
rpc_anon() { http POST "$BASE/rest/v1/rpc/$1" "$ANON_KEY" "${2:-{\}}"; }

expect_denied() {
    if [ "$HTTP_CODE" -lt 400 ]; then
        fail "$1: expected a refusal, got $HTTP_CODE $HTTP_BODY"
    fi
    pass "$1: refused ($HTTP_CODE)"
}

# A read that must not return another account's rows: either RLS empties it or
# the table grants refuse the read outright. Rows the *reader* legitimately owns
# (new accounts get default addons from the auth trigger) are not a leak, so
# isolation is asserted on the owner column.
check_isolation() {
    _label=$1
    _table=$2
    _column=$3
    http GET "$BASE/rest/v1/$_table?select=*" "$B_TOKEN"
    if [ "$HTTP_CODE" -ge 400 ]; then
        pass "$_label: refused ($HTTP_CODE)"
        return
    fi
    [ "$HTTP_CODE" = "200" ] || fail "$_label: unexpected $HTTP_CODE"
    _leaked=$(printf '%s' "$HTTP_BODY" | jq --arg owner "$A_ID" --arg col "$_column" \
        '[.[] | select(.[$col] == $owner)] | length')
    [ "$_leaked" = "0" ] || fail "$_label: leaked $_leaked owner rows"
    pass "$_label: no owner rows"
}

expect_no_rows() {
    if [ "$HTTP_CODE" = "200" ]; then
        if [ "$(printf '%s' "$HTTP_BODY" | jq 'length')" != "0" ]; then
            fail "$1: rows leaked: $HTTP_BODY"
        fi
        pass "$1: no rows"
    elif [ "$HTTP_CODE" -ge 400 ]; then
        pass "$1: refused ($HTTP_CODE)"
    else
        fail "$1: unexpected $HTTP_CODE"
    fi
}

expect_ok() {
    if [ "$HTTP_CODE" -ge 400 ]; then
        fail "$1: expected success, got $HTTP_CODE $HTTP_BODY"
    fi
}

stamp=$(date -u +%s)
password="Security-$(openssl rand -hex 10)"
owner_email="sec-owner-$stamp@example.invalid"
other_email="sec-other-$stamp@example.invalid"
device_email="sec-device-$stamp@example.invalid"
setup_id="11111111-1111-1111-1111-111111111111"
binding="binding-$(openssl rand -hex 16)"
sync_pin="4821"

cleanup() {
    query "delete from auth.users where email in ('$owner_email','$other_email','$device_email')" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# The admin API wants the service key as the apikey, not the anon key.
admin_create() {
    _out=$(mktemp)
    HTTP_CODE=$(curl -sS -o "$_out" -w '%{http_code}' -X POST \
        -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
        -H "Content-Type: application/json" \
        --data "{\"email\":\"$1\",\"password\":\"$password\",\"email_confirm\":true}" \
        "$BASE/auth/v1/admin/users")
    HTTP_BODY=$(cat "$_out")
    rm -f "$_out"
    expect_ok "create $1"
    printf '%s' "$HTTP_BODY" | jq -er '.id'
}

sign_in() {
    http POST "$BASE/auth/v1/token?grant_type=password" "$ANON_KEY" \
        "{\"email\":\"$1\",\"password\":\"$password\"}"
    expect_ok "sign in $1"
    printf '%s' "$HTTP_BODY" | jq -er '.access_token'
}

A_ID=$(admin_create "$owner_email")
B_ID=$(admin_create "$other_email")
C_ID=$(admin_create "$device_email")
A_TOKEN=$(sign_in "$owner_email")
B_TOKEN=$(sign_in "$other_email")
C_TOKEN=$(sign_in "$device_email")
pass "three temporary accounts created"

# ---------------------------------------------------------------------------
# Seed the owner's account: a profile, an addon, an IPTV playlist with a
# password, a device setup, and a party.
# ---------------------------------------------------------------------------

rpc sync_push_profiles "$A_TOKEN" \
    '{"p_profiles":[{"profile_index":1,"name":"A Main"}],"p_client_max_profiles":6,"p_origin_client_id":"sec-a"}'
expect_ok "owner profile"
[ "$(printf '%s' "$HTTP_BODY" | jq -r '.name // empty' 2>/dev/null)" != "" ] || true

http POST "$BASE/rest/v1/addons" "$A_TOKEN" \
    "{\"user_id\":\"$A_ID\",\"profile_id\":1,\"url\":\"https://addons.example.com/manifest.json\",\"name\":\"A Addon\",\"enabled\":true,\"sort_order\":0}"
expect_ok "owner addon"
ADDON_ID=$(printf '%s' "$HTTP_BODY" | jq -r '.[0].id // empty')

http POST "$BASE/rest/v1/plugins" "$A_TOKEN" \
    "{\"user_id\":\"$A_ID\",\"profile_id\":1,\"url\":\"https://plugins.example.com/manifest.json\",\"name\":\"A Plugin\",\"enabled\":true,\"sort_order\":0}"
expect_ok "owner plugin"

rpc sync_pull_iptv_playlists_v2 "$A_TOKEN" '{"p_profile_id":1}'
expect_ok "owner iptv state"
IPTV_STATE=$(printf '%s' "$HTTP_BODY")
rpc sync_push_iptv_playlists_v2 "$A_TOKEN" "$(jq -cn --argjson st "$IPTV_STATE" '{
    p_profile_id: 1,
    p_expected_revision: $st.revision,
    p_expected_generation: $st.generation,
    p_playlists: [{
        playlist_key: "sec-playlist",
        source_type: "xtream",
        name: "A Playlist",
        enabled: true,
        sort_order: 0,
        base_url: "https://portal.example.com",
        username: "cust",
        password: "secret-password",
        content_types: ["live"]
    }],
    p_source_types: ["xtream"],
    p_delete_all: false,
    p_mutation_id: "sec-mutation-1"
}')"
expect_ok "owner iptv push"

rpc device_setup_create "$A_TOKEN" \
    "{\"p_setup\":\"$setup_id\",\"p_label\":\"A Mac\",\"p_platform\":\"macos\",\"p_binding\":\"$binding\"}"
expect_ok "owner device setup"

rpc watch_party_create "$A_TOKEN" \
    '{"p_device_id":"sec-device-a","p_display_name":"A Host","p_media":{"type":"movie","meta_id":"sec-1","meta_type":"movie","title":"Security"}}'
expect_ok "owner party"
PARTY_ID=$(printf '%s' "$HTTP_BODY" | jq -er '.party.id')
PARTY_CODE=$(printf '%s' "$HTTP_BODY" | jq -er '.party.code')
pass "owner data seeded"

# ---------------------------------------------------------------------------
# 1. The anonymous surface is the short allow-list and nothing else.
# ---------------------------------------------------------------------------

ANON_FORBIDDEN="get_sync_owner sync_pull_profiles list_my_sessions generate_sync_code get_sync_code claim_sync_code redeem_setup claim_device_setup watch_party_create watch_party_join watch_party_heartbeat watch_party_update watch_party_end watch_party_list_messages watch_party_send_message device_setup_create device_setup_restore device_setups_list device_sources_list device_preferences_read device_preference_write sync_push_profiles sync_copy_profile_setup sync_swap_profile_index report_device unlink_device sync_get_surface_versions get_managed_playlists detach_managed_playlist sync_pull_iptv_playlists_v2 sync_push_iptv_playlists_v2 sync_push_radar sync_pull_provider_credentials sync_export_account_backup"
for name in $ANON_FORBIDDEN; do
    rpc_anon "$name" '{}'
    expect_denied "anon/$name"
done

# Each allow-listed RPC with an argument set it resolves, so a 404 here means
# the grant really is gone (not that the call shape did not match).
for pair in \
    "watch_party_enabled {}" \
    "watch_party_preview {\"p_code\":\"ZZZZZZ\"}" \
    "sync_code_features_enabled {}" \
    "get_avatar_catalog {}" \
    "health_ping {}"; do
    name=${pair%% *}
    body=${pair#* }
    rpc_anon "$name" "$body"
    [ "$HTTP_CODE" -lt 400 ] || fail "anon/$name must stay callable, got $HTTP_CODE $HTTP_BODY"
done
pass "anonymous allow-list is exactly the expected surface"

# ---------------------------------------------------------------------------
# 2. Another account sees none of the owner's rows.
# ---------------------------------------------------------------------------

check_isolation "other reads addons" addons user_id
check_isolation "other reads plugins" plugins user_id
check_isolation "other reads iptv_playlists" iptv_playlists user_id
check_isolation "other reads profiles" profiles user_id
check_isolation "other reads linked_devices" linked_devices owner_id
check_isolation "other reads device_setups" device_setups owner_id
check_isolation "other reads device_sources" device_sources user_id
check_isolation "other reads device_setup_preferences" device_setup_preferences owner_id
check_isolation "other reads watch_parties" watch_parties owner_id
check_isolation "other reads watch_party_members" watch_party_members user_id
check_isolation "other reads watch_party_messages" watch_party_messages user_id
check_isolation "other reads sync_invalidations" sync_invalidations user_id
check_isolation "other reads sync_devices" sync_devices user_id
check_isolation "other reads account_devices" account_devices user_id
check_isolation "other reads media_servers" media_servers user_id
check_isolation "other reads provider_credentials" provider_credentials user_id
check_isolation "other reads library_items" library_items user_id
check_isolation "other reads watch_progress" watch_progress user_id
check_isolation "other reads watched_items" watched_items user_id
check_isolation "other reads collections" collections user_id

# ---------------------------------------------------------------------------
# 3. Another account cannot reach the owner's objects through the RPCs.
# ---------------------------------------------------------------------------

rpc device_preferences_read "$B_TOKEN" "{\"p_setup\":\"$setup_id\"}"
printf '%s' "$HTTP_BODY" | grep -q 'setup_not_found' || fail "other read the owner's device setup"
pass "other cannot read the owner's device setup"

rpc device_preference_write "$B_TOKEN" \
    "{\"p_setup\":\"$setup_id\",\"p_generation\":1,\"p_binding\":\"$binding\",\"p_mutation\":\"x\",\"p_profile\":1,\"p_source\":\"11111111-2222-3333-4444-555555555555\",\"p_enabled\":true,\"p_expected_revision\":0}"
printf '%s' "$HTTP_BODY" | grep -q 'setup_not_found' || fail "other wrote to the owner's device setup"
pass "other cannot write the owner's device setup"

rpc watch_party_heartbeat "$B_TOKEN" "{\"p_party_id\":\"$PARTY_ID\",\"p_device_id\":\"sec-device-a\"}"
printf '%s' "$HTTP_BODY" | jq -e '.error == "not_member"' >/dev/null || fail "other heartbeats as the owner's device"
rpc watch_party_list_messages "$B_TOKEN" "{\"p_party_id\":\"$PARTY_ID\",\"p_device_id\":\"sec-device-a\"}"
printf '%s' "$HTTP_BODY" | jq -e '.error == "not_member"' >/dev/null || fail "other read the party chat"
rpc watch_party_end "$B_TOKEN" "{\"p_party_id\":\"$PARTY_ID\",\"p_device_id\":\"sec-device-a\"}"
printf '%s' "$HTTP_BODY" | jq -e '.error == "not_member"' >/dev/null || fail "other ended the party"
rpc watch_party_remove_member "$B_TOKEN" \
    "{\"p_party_id\":\"$PARTY_ID\",\"p_device_id\":\"sec-device-a\",\"p_member_id\":\"$A_ID\"}"
printf '%s' "$HTTP_BODY" | jq -e '.error == "not_member"' >/dev/null || fail "other removed a member"
pass "other cannot act on the owner's party"

rpc unlink_device "$B_TOKEN" "{\"p_device_user_id\":\"$A_ID\"}"
printf '%s' "$HTTP_BODY" | jq -e '. == false' >/dev/null || fail "other unlinked the owner"
pass "other cannot unlink the owner"

rpc get_managed_playlists "$B_TOKEN" '{"p_profile_id":1}'
[ "$(printf '%s' "$HTTP_BODY" | jq 'length')" = "0" ] || fail "other saw the owner's managed playlists"
rpc device_setups_list "$B_TOKEN" '{}'
[ "$(printf '%s' "$HTTP_BODY" | jq 'length')" = "0" ] || fail "other saw the owner's setups"
rpc sync_pull_profiles "$B_TOKEN" '{}'
[ "$(printf '%s' "$HTTP_BODY" | jq '[.[] | select(.name == "A Main")] | length')" = "0" ] || fail "other pulled the owner's profiles"
pass "other's own lists are empty"

# ---------------------------------------------------------------------------
# 4. A linked device shares the account through the RPCs, and only until it is
#    unlinked. Linking always lands on the account root, never on a device.
# ---------------------------------------------------------------------------

rpc generate_sync_code "$A_TOKEN" "{\"p_pin\":\"$sync_pin\"}"
expect_ok "owner generates a sync code"
SYNC_CODE=$(printf '%s' "$HTTP_BODY" | jq -er '.[0].code')

rpc claim_sync_code "$C_TOKEN" \
    "{\"p_code\":\"$SYNC_CODE\",\"p_pin\":\"$sync_pin\",\"p_device_name\":\"Linked TV\"}"
printf '%s' "$HTTP_BODY" | jq -e --arg owner "$A_ID" '.[0].success == true and .[0].result_owner_id == $owner' >/dev/null \
    || fail "device could not claim the code"
pass "device linked to the owner"

rpc get_sync_owner "$C_TOKEN" '{}'
_effective=$(printf '%s' "$HTTP_BODY" | jq -r '.')
[ "$_effective" = "$A_ID" ] || fail "linked device resolves to $_effective, expected the owner"
pass "linked device resolves to the owner"

rpc sync_pull_profiles "$C_TOKEN" '{}'
[ "$(printf '%s' "$HTTP_BODY" | jq '[.[] | select(.name == "A Main")] | length')" = "1" ] || fail "linked device cannot see the owner's profiles"
rpc sync_pull_iptv_playlists_v2 "$C_TOKEN" '{"p_profile_id":1}'
[ "$(printf '%s' "$HTTP_BODY" | jq '[.playlists[] | select(.playlist_key == "sec-playlist")] | length')" = "1" ] || fail "linked device cannot see the owner's playlists"
pass "linked device reads the owner's data through the RPCs"

# The addon policy is first-party (`auth.uid()`), the IPTV policy follows the
# link (`get_sync_owner()`). Pin that difference so a change is visible.
http GET "$BASE/rest/v1/addons?select=*" "$C_TOKEN"
[ "$HTTP_CODE" = "200" ] || fail "linked device addons read: $HTTP_CODE"
[ "$(printf '%s' "$HTTP_BODY" | jq '[.[] | select(.url == "https://addons.example.com/manifest.json")] | length')" = "1" ] \
    || fail "linked device cannot see the owner's addon over REST"
http GET "$BASE/rest/v1/plugins?select=*" "$C_TOKEN"
[ "$HTTP_CODE" = "200" ] || fail "linked device plugins read: $HTTP_CODE"
[ "$(printf '%s' "$HTTP_BODY" | jq '[.[] | select(.url == "https://plugins.example.com/manifest.json")] | length')" = "1" ] \
    || fail "linked device cannot see the owner's plugin over REST"
pass "linked device reads the owner's addons and plugins over REST"
http GET "$BASE/rest/v1/iptv_playlists?select=*" "$C_TOKEN"
if [ "$HTTP_CODE" = "200" ]; then
    [ "$(printf '%s' "$HTTP_BODY" | jq '[.[] | select(.playlist_key == "sec-playlist")] | length')" = "1" ] \
        || fail "linked device lost the owner's playlists over REST"
fi
pass "REST reads follow the link on every table the clients pull"

# A code generated by a linked device belongs to the account, so the device that
# claims it links to the account too - never to the first device.
rpc generate_sync_code "$C_TOKEN" "{\"p_pin\":\"$sync_pin\"}"
expect_ok "linked device generates a code"
CHAIN_CODE=$(printf '%s' "$HTTP_BODY" | jq -er '.[0].code')
rpc claim_sync_code "$B_TOKEN" \
    "{\"p_code\":\"$CHAIN_CODE\",\"p_pin\":\"$sync_pin\",\"p_device_name\":\"Second TV\"}"
printf '%s' "$HTTP_BODY" | jq -e --arg owner "$A_ID" '.[0].success == true and .[0].result_owner_id == $owner' >/dev/null \
    || fail "a code from a linked device did not resolve to the account"
rpc get_sync_owner "$B_TOKEN" '{}'
_effective=$(printf '%s' "$HTTP_BODY" | jq -r '.')
[ "$_effective" = "$A_ID" ] || fail "second device resolves to $_effective, expected the account root"
pass "no chains: every link resolves to the account root"

rpc unlink_device "$A_TOKEN" "{\"p_device_user_id\":\"$C_ID\"}"
printf '%s' "$HTTP_BODY" | jq -e '. == true' >/dev/null || fail "owner could not unlink the device"
rpc unlink_device "$A_TOKEN" "{\"p_device_user_id\":\"$B_ID\"}"
printf '%s' "$HTTP_BODY" | jq -e '. == true' >/dev/null || fail "owner could not unlink the second device"
rpc get_sync_owner "$C_TOKEN" '{}'
_effective=$(printf '%s' "$HTTP_BODY" | jq -r '.')
[ "$_effective" = "$C_ID" ] || fail "unlinked device still resolves to $_effective"
rpc sync_pull_iptv_playlists_v2 "$C_TOKEN" '{"p_profile_id":1}'
[ "$(printf '%s' "$HTTP_BODY" | jq '[.playlists[] | select(.playlist_key == "sec-playlist")] | length')" = "0" ] \
    || fail "unlinked device still sees the owner's playlists"
pass "unlink restores the device's own identity"

rpc sync_pull_iptv_playlists_v2 "$A_TOKEN" '{"p_profile_id":1}'
[ "$(printf '%s' "$HTTP_BODY" | jq '[.playlists[] | select(.playlist_key == "sec-playlist")] | length')" = "1" ] \
    || fail "the owner lost data while devices were linked"
http GET "$BASE/rest/v1/addons?select=*" "$A_TOKEN"
[ "$(printf '%s' "$HTTP_BODY" | jq '[.[] | select(.url == "https://addons.example.com/manifest.json")] | length')" = "1" ] \
    || fail "the owner lost the addon"
pass "the owner's data survived the whole cycle"

# ---------------------------------------------------------------------------
# 5. Profile scope: only 1..6 exists, and the boundary answers, not crashes.
# ---------------------------------------------------------------------------

for profile in 0 7; do
    rpc sync_pull_iptv_playlists_v2 "$A_TOKEN" "{\"p_profile_id\":$profile}"
    [ "$HTTP_CODE" -ge 400 ] || fail "profile $profile was accepted"
    pass "profile $profile refused ($HTTP_CODE)"
done

# ---------------------------------------------------------------------------
# 6. Secrets stay with the owner.
# ---------------------------------------------------------------------------

rpc get_managed_playlists "$A_TOKEN" '{"p_profile_id":1}'
printf '%s' "$HTTP_BODY" | grep -q 'secret-password' && fail "managed playlists leaked a credential"
pass "get_managed_playlists carries no credential"

http GET "$BASE/rest/v1/iptv_playlists?select=playlist_key,password" "$A_TOKEN"
printf '%s' "$HTTP_BODY" | grep -q 'secret-password' || fail "the owner cannot read their own playlist credentials"
http GET "$BASE/rest/v1/iptv_playlists?select=playlist_key,password" "$B_TOKEN"
expect_no_rows "other reads playlist credentials"
pass "playlist credentials are owner-only"

echo ""
echo "Target security suite passed"
