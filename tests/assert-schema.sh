#!/bin/sh

set -eu

query() {
    docker compose exec -T db psql -U supabase_admin -d postgres -Atc "$1"
}

assert_count() {
    label=$1
    expected=$2
    actual=$3
    if [ "$actual" != "$expected" ]; then
        echo "$label: expected $expected, got $actual" >&2
        exit 1
    fi
    echo "OK  $label ($actual)"
}

if [ "${1:-full}" = "database" ]; then
    # Bootstrap runs only the baseline and auth trigger migrations.
    expected_tables=21
    expected_policies=18
else
    expected_tables=53
    expected_policies=31
fi

assert_count "public tables" "$expected_tables" "$(query "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")"
assert_count "public RLS policies" "$expected_policies" "$(query "select count(*) from pg_policies where schemaname='public'")"
assert_count "auth trigger" 1 "$(query "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='auth' and c.relname='users' and t.tgname='on_auth_user_created_addons'")"
assert_count "refreshed production functions" 4 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('cleanup_profile_scoped_data_on_delete','delete_profile_scoped_data','sync_normalize_non_tracker_provider_credential','sync_seed_provider_credentials')")"
assert_count "profile cleanup trigger" 1 "$(query "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='profiles' and t.tgname='cleanup_profile_scoped_data_before_delete' and not t.tgisinternal")"
# Tables the client roles must not touch directly. The bootstrap database has only
# the baseline tables, so a name that does not exist yet resolves to a NULL oid and
# is skipped there; the full schema asserts below that every one exists.
restricted_tables="values ('anon','addons'),('anon','plugins'),('anon','library_item_events'),('authenticated','library_item_events'),('anon','provider_credentials'),('authenticated','provider_credentials'),('anon','sync_push_audit_logs'),('authenticated','sync_push_audit_logs'),('anon','user_activity_events'),('authenticated','user_activity_events'),('anon','user_session_devices'),('authenticated','user_session_devices'),('anon','watch_progress_events'),('authenticated','watch_progress_events'),('anon','watch_parties'),('authenticated','watch_parties'),('anon','watch_party_members'),('authenticated','watch_party_members'),('anon','watch_party_messages'),('authenticated','watch_party_messages'),('anon','device_setups'),('authenticated','device_setups'),('anon','device_sources'),('authenticated','device_sources'),('anon','device_setup_preferences'),('authenticated','device_setup_preferences'),('anon','sync_codes'),('authenticated','sync_codes'),('anon','iptv_setup_codes'),('authenticated','iptv_setup_codes'),('anon','iptv_setup_redemptions'),('authenticated','iptv_setup_redemptions'),('anon','iptv_providers'),('authenticated','iptv_providers'),('anon','iptv_provider_packages'),('authenticated','iptv_provider_packages'),('anon','iptv_provider_playlists'),('authenticated','iptv_provider_playlists'),('anon','content_meta_cache'),('authenticated','content_meta_cache'),('anon','content_search_cache'),('authenticated','content_search_cache')"
assert_count "restricted table API grants" 0 "$(query "select count(*) from ($restricted_tables) as denied(grantee, table_name), lateral (select to_regclass(format('public.%I', table_name))::oid as table_oid) t where has_table_privilege(grantee, t.table_oid, 'SELECT') or has_table_privilege(grantee, t.table_oid, 'INSERT') or has_table_privilege(grantee, t.table_oid, 'UPDATE') or has_table_privilege(grantee, t.table_oid, 'DELETE')")"

if [ "${1:-full}" = "database" ]; then
    assert_count "Nuvio database migrations" 2 "$(query "select count(*) from nuvio_migrations.schema_migrations")"
else
    assert_count "storage policies" 1 "$(query "select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname='Public avatar read access'")"
    assert_count "storage buckets" 2 "$(query "select count(*) from storage.buckets where id in ('avatars', 'covers')")"
    assert_count "restricted tables present" 0 "$(query "select count(*) from ($restricted_tables) as denied(grantee, table_name) where to_regclass(format('public.%I', table_name)) is null")"
    assert_count "Nuvio migrations" 39 "$(query "select count(*) from nuvio_migrations.schema_migrations")"
    assert_count "private settings" 1 "$(query "select count(*) from nuvio_private.instance_settings where key='default_catalog_url'")"
assert_count "sync invalidation origin column" 1 "$(query "select count(*) from information_schema.columns where table_schema='public' and table_name='sync_invalidations' and column_name='origin_client_id'")"
    # Two push RPCs accepted any integer as p_profile_id and wrote rows no pull can
    # read, so every profile-scoped table now bounds the column (033). Derived, not
    # a list: a new table carrying a profile_id and no check fails here.
    assert_count "profile-scoped tables without a range check" 0 "$(query "select count(*) from (select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace join information_schema.columns col on col.table_schema='public' and col.table_name=c.relname and col.column_name='profile_id' where n.nspname='public' and c.relkind='r') t where not exists (select 1 from pg_constraint k join pg_class kc on kc.oid=k.conrelid join pg_namespace kn on kn.oid=kc.relnamespace where kn.nspname='public' and kc.relname=t.relname and k.contype='c' and pg_get_constraintdef(k.oid) like '%profile_id%')")"
    # The edge functions resolve a linked device to its account through this
    # function; 018 revoked it from PUBLIC, which also took service_role's access.
    # Deny-by-default, asserted against the catalog rather than the statement that
    # set it: every form of ALTER DEFAULT PRIVILEGES used so far reported success
    # while changing nothing. A future function must not inherit anon/authenticated.
    # Scoped to owner roles this deployment can act for: on a hosted project
    # supabase_admin exists but postgres is not a member, and its public-schema
    # default cannot be revoked from here. What matters for exposure is asserted
    # separately below — a function it created would still fail the anon allowlist.
    assert_count "public-schema function defaults grant anon" 0 "$(query "select count(*) from pg_default_acl d where d.defaclobjtype='f' and d.defaclnamespace='public'::regnamespace and array_to_string(d.defaclacl,',') ~ '(^|,)(anon|authenticated)=' and pg_has_role(current_user, d.defaclrole, 'MEMBER')")"
    # No function may be reachable through the built-in PUBLIC default (proacl NULL).
    assert_count "functions reachable via the PUBLIC default" 0 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and p.proacl is null")"
    assert_count "edge owner resolution grant" 1 "$(query "select count(*) from pg_proc p where p.oid = to_regprocedure('public.sync_effective_owner(uuid)') and has_function_privilege('service_role', p.oid, 'EXECUTE')")"
    # Profile erasure runs off a registry (ADR-0002) instead of a hand-written
    # list, so coverage is checkable: every table carrying a profile_id must be
    # erased or declared exempt with a reason. A profile-scoped table that lands
    # in neither would keep its rows — including plaintext IPTV credentials —
    # after a profile delete, which is the bug 032 exists to prevent.
    assert_count "profile erasure registry" 27 "$(query "select count(*) from nuvio_private.profile_scoped_tables")"
    assert_count "profile erasure exemptions" 4 "$(query "select count(*) from nuvio_private.profile_scope_exempt")"
    assert_count "unclassified profile-scoped tables" 0 "$(query "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and exists (select 1 from information_schema.columns col where col.table_schema='public' and col.table_name=c.relname and col.column_name='profile_id') and c.relname not in (select table_name from nuvio_private.profile_scoped_tables) and c.relname not in (select table_name from nuvio_private.profile_scope_exempt)")"
    # A table with RLS off is readable by every granted role whatever its policies
    # say, and no count of policies can tell the difference. Enabled everywhere
    # today; asserted so a migration cannot quietly create the next one.
    assert_count "tables without row level security" 0 "$(query "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity")"
    assert_count "avatar catalog entries" 41 "$(query "select count(*) from public.avatar_catalog where is_active")"
    assert_count "avatar catalog objects" 41 "$(query "select count(*) from public.avatar_catalog a join storage.objects o on o.bucket_id='avatars' and o.name=a.storage_path where a.is_active")"
    # Exact list, not a count: a stray anon grant is a security bug, and a
    # replaced one should be a deliberate edit here too.
    anon_allowlist=$(query "select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and has_function_privilege('anon', p.oid, 'EXECUTE')")
    expected_anon_allowlist='create_iptv_pairing,device_redeem_setup,get_app_announcements,get_avatar_catalog,health_ping,poll_iptv_pairing,poll_tv_login_session,preview_setup,start_device_login_session,start_tv_login_session,sync_code_features_enabled,watch_party_enabled,watch_party_preview'
    if [ "$anon_allowlist" != "$expected_anon_allowlist" ]; then
        echo "anonymous RPC allowlist changed" >&2
        echo "  expected: $expected_anon_allowlist" >&2
        echo "  actual:   $anon_allowlist" >&2
        exit 1
    fi
    echo "OK  anonymous RPC allowlist (13, exact)"
    assert_count "authenticated client RPCs" 16 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname = any(array['approve_device_login_session','get_device_login_session','list_my_sessions','register_current_device','register_current_session','revoke_my_session','start_device_login_session','sync_delete_library_items','sync_get_library_delta_cursor','sync_patch_profile','sync_pull_library_delta','sync_pull_media_servers','sync_push_library_items','sync_push_media_servers','sync_push_profile_settings_blob_guarded','sync_seed_provider_credentials']) and has_function_privilege('authenticated', p.oid, 'EXECUTE')")"
    assert_count "dashboard profile patch signature" 1 "$(query "select count(*) from pg_proc where oid = to_regprocedure('public.sync_patch_profile(integer,text,text,boolean,boolean,text,boolean,text,boolean,text,boolean,text,boolean)') and pronargdefaults = 12")"
    assert_count "restricted sync table API grants" 0 "$(query "select count(*) from (values ('anon','device_login_code_attempts'),('authenticated','device_login_code_attempts'),('anon','media_servers'),('authenticated','media_servers')) as denied(grantee, table_name) where has_table_privilege(grantee, format('public.%I', table_name), 'SELECT') or has_table_privilege(grantee, format('public.%I', table_name), 'INSERT') or has_table_privilege(grantee, format('public.%I', table_name), 'UPDATE') or has_table_privilege(grantee, format('public.%I', table_name), 'DELETE')")"
    assert_count "library logo columns" 2 "$(query "select count(*) from information_schema.columns where table_schema='public' and table_name in ('library_items','library_item_events') and column_name='logo'")"
    assert_count "watch progress metadata columns" 5 "$(query "select count(*) from information_schema.columns where table_schema='public' and table_name='watch_progress' and column_name in ('name','poster','backdrop','logo','episode_title')")"
    assert_count "library delta logo result" 1 "$(query "select count(*) from pg_proc where oid = to_regprocedure('public.sync_pull_library_delta(integer,bigint,integer)') and pg_get_function_result(oid) like '%logo text)'")"
    assert_count "TV subtitle color trigger" 1 "$(query "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='profile_settings_blobs' and t.tgname='normalize_tv_subtitle_colors' and not t.tgisinternal")"
    assert_count "non-destructive profile push" 0 "$(query "select count(*) from pg_proc where oid = to_regprocedure('public.sync_push_profiles(jsonb,integer)') and prosrc ~* 'delete\\s+from'")"
    assert_count "blank credential prune trigger" 1 "$(query "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='provider_credentials' and t.tgname='prune_blank_provider_credential' and not t.tgisinternal")"
    assert_count "provider credential verification columns" 2 "$(query "select count(*) from information_schema.columns where table_schema='public' and table_name='provider_credentials' and column_name in ('account_label','verified_at')")"
    assert_count "provider credential invalidation triggers" 3 "$(query "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='provider_credentials' and t.tgname like 'notify_provider_credentials_%' and not t.tgisinternal")"
    assert_count "settings invalidation trigger" 1 "$(query "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='profile_settings_blobs' and t.tgname='notify_profile_settings_change' and not t.tgisinternal")"
    assert_count "guarded settings conflict code" 0 "$(query "select count(*) from pg_proc where oid = to_regprocedure('public.sync_push_profile_settings_blob_guarded(integer,jsonb,text,timestamptz)') and prosrc like '%40001%'")"
    assert_count "exposed internal RPCs" 0 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('assert_device_login_code_attempt_allowed','cleanup_anonymous_users','cleanup_profile_scoped_data_on_delete','consume_tv_login_session','delete_profile_scoped_data','emit_sync_invalidation','normalize_device_login_user_code','normalize_tv_profile_settings_colors','normalize_tv_subtitle_colors','nuvio_default_catalog_url','notify_profile_settings_change','notify_provider_credentials_change','prune_blank_provider_credential','random_device_login_user_code','sync_normalize_media_server','sync_normalize_non_tracker_provider_credential','sync_effective_owner','iptv_setup_normalize_code','iptv_setup_url_is_safe','iptv_setup_playlist_verdict','iptv_setup_code_require','iptv_setup_package_payload','iptv_install_setup_payload','watch_party_error','watch_party_snapshot','watch_party_active_member','watch_party_sweep','watch_party_max_members','watch_party_clean_name','watch_party_clean_avatar','watch_party_clean_color','device_setup_require','device_setup_owned','device_setup_revision','device_sources_register') and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))")"
    assert_count "unhardened security definer functions" 0 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and coalesce(array_to_string(p.proconfig, ','), '') not like 'search_path=pg_catalog, public, auth, extensions, pg_temp%'")"
    assert_count "IPTV core tables" 5 "$(query "select count(*) from information_schema.tables where table_schema='public' and table_name in ('iptv_playlists','xtream_accounts','iptv_overlay_events','iptv_tmdb_map','iptv_sync_state')")"
    assert_count "IPTV sync RPCs" 7 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('sync_push_iptv_playlists','sync_push_iptv_playlists_v2','sync_pull_iptv_playlists_v2','sync_push_xtream_accounts','sync_push_iptv_overlay','sync_pull_iptv_overlay_delta','sync_delete_iptv_overlay')")"
    assert_count "sports and announcement tables" 5 "$(query "select count(*) from information_schema.tables where table_schema='public' and table_name in ('radar_follows','radar_team_follows','radar_prefs','app_announcements','app_announcement_reads')")"
    assert_count "sports and announcement RPCs" 2 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('sync_push_radar','get_app_announcements')")"
        # unlink_device has two overloads on purpose (a sync client id, and a linked
    # device's auth user id), so count the names, not the functions.
    assert_count "device and surface RPCs" 3 "$(query "select count(distinct p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('report_device','unlink_device','sync_get_surface_versions')")"
    assert_count "IPTV pairing tables" 2 "$(query "select count(*) from information_schema.tables where table_schema='public' and table_name in ('iptv_pairing_sessions','iptv_managed_playlists')")"
    assert_count "IPTV pairing RPCs" 5 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('create_iptv_pairing','poll_iptv_pairing','submit_iptv_pairing','get_managed_playlists','detach_managed_playlist')")"
    assert_count "profile copy RPC" 1 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname = 'sync_copy_profile_setup'")"
    assert_count "profile clone RPC" 1 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname = 'sync_clone_profile' and has_function_privilege('authenticated', p.oid, 'EXECUTE')")"
    assert_count "profile swap RPC" 1 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname = 'sync_swap_profile_index'")"
    assert_count "setup and sync code tables" 7 "$(query "select count(*) from information_schema.tables where table_schema='public' and table_name in ('linked_devices','sync_codes','iptv_providers','iptv_provider_packages','iptv_provider_playlists','iptv_setup_codes','iptv_setup_redemptions')")"
    assert_count "setup and sync code RPCs" 10 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('generate_sync_code','get_sync_code','claim_sync_code','sync_code_generate','sync_code_claim','sync_code_features_enabled','preview_setup','redeem_setup','device_redeem_setup','claim_device_setup')")"
    assert_count "linked device read grant" 1 "$(query "select count(*) from pg_policies where schemaname='public' and tablename='linked_devices' and policyname='linked_devices_read'")"
    assert_count "watch party tables" 3 "$(query "select count(*) from information_schema.tables where table_schema='public' and table_name in ('watch_parties','watch_party_members','watch_party_messages')")"
    assert_count "watch party RPCs" 14 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('watch_party_enabled','watch_party_preview','watch_party_create','watch_party_join','watch_party_link_profile','watch_party_heartbeat','watch_party_update','watch_party_leave','watch_party_end','watch_party_set_host_only','watch_party_remove_member','watch_party_list_messages','watch_party_send_message','watch_party_clock')")"
    assert_count "watch party client policies" 0 "$(query "select count(*) from pg_policies where schemaname='public' and tablename like 'watch_party%'")"
    assert_count "device preference tables" 3 "$(query "select count(*) from information_schema.tables where table_schema='public' and table_name in ('device_setups','device_sources','device_setup_preferences')")"
    assert_count "device preference RPCs" 6 "$(query "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('device_setup_create','device_setup_restore','device_setups_list','device_sources_list','device_preferences_read','device_preference_write')")"
    assert_count "device setup secret hashed" 0 "$(query "select count(*) from information_schema.columns where table_schema='public' and table_name='device_setups' and column_name in ('binding','secret')")"
    # Every function a signed-in client can execute must be declared in
    # contracts/client-rpcs.json. check-contracts.mjs only ever checked the other
    # direction (declared -> exists in migrations), so a callable RPC could sit
    # undeclared forever — fifteen did, until a 2026-11 catalog measurement found
    # them. The live name list is handed to the checker rather than duplicated here.
    callable_list=$(mktemp)
    query "select distinct p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and has_function_privilege('authenticated', p.oid, 'EXECUTE')" > "$callable_list"
    if node scripts/check-contracts.mjs --db-functions "$callable_list" >/dev/null 2>&1; then
        echo "OK  callable RPCs are declared in the contract ($(grep -c . "$callable_list") names)"
    else
        node scripts/check-contracts.mjs --db-functions "$callable_list" |
            sed -n '/CALLABLE BY SIGNED-IN/,/^$/p' >&2
        rm -f "$callable_list"
        echo "error: RPCs are callable by signed-in clients but absent from the contract" >&2
        exit 1
    fi
    rm -f "$callable_list"

    # 022 documented which tables follow a linked device and which stay first-party.
    # A comment is not a check — 022 exists because two tables had drifted — so both
    # halves of that decision are asserted here rather than remembered. The old
    # assertion covered only addons and plugins, the two that had broken.
    link_tables="'profiles','addons','plugins','iptv_playlists','xtream_accounts','iptv_tmdb_map','iptv_overlay_events','iptv_managed_playlists','radar_follows','radar_prefs','radar_team_follows','sync_devices','sync_invalidations','user_tracker_tokens','profile_tracker_settings','app_announcement_reads','linked_devices'"
    first_party_tables="'library_items','watch_progress','watched_items','collections','profile_settings_blobs','home_catalog_settings','provider_credentials','media_servers'"
    assert_count "link-following policies that use auth.uid()" 0 "$(query "select count(*) from pg_policies where schemaname='public' and tablename in ($link_tables) and tablename <> 'linked_devices' and (coalesce(qual,'') like '%auth.uid()%' or coalesce(with_check,'') like '%auth.uid()%')")"
    # The converse: a first-party table that starts following the link has silently
    # widened who can read it. linked_devices is the link itself and is exempt.
    assert_count "first-party policies that follow the link" 0 "$(query "select count(*) from pg_policies where schemaname='public' and tablename in ($first_party_tables) and (coalesce(qual,'') || coalesce(with_check,'')) ~ '(get_sync_owner|can_access_user_data)'")"
fi
