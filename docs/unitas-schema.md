# Unitas hub database schema

Generated from a live database with all 40 migrations applied (`00000000000000`–`00000000000039`). It covers the schemas the hub owns (`public`, `nuvio_private`, `nuvio_migrations`) and the hub's own objects inside the Supabase `auth`, `storage`, and `realtime` schemas. Supabase's internal tables are not listed.

## Summary

| Object | Count |
| --- | --- |
| Tables in `nuvio_migrations` | 1 |
| Tables in `nuvio_private` | 3 |
| Tables in `public` | 53 |
| Views | 0 |
| Functions in `public` | 183 |
| Functions callable by `anon` | 13 |
| Functions callable by `authenticated` | 136 |
| `SECURITY DEFINER` functions | 166 |
| RLS policies on hub tables | 31 |
| Sequences | 8 |

## Table index

| Table | Columns | RLS | `anon` | `authenticated` |
| --- | --- | --- | --- | --- |
| `nuvio_migrations.schema_migrations` | 2 | off | — | — |
| `nuvio_private.instance_settings` | 3 | off | — | — |
| `nuvio_private.profile_scope_exempt` | 2 | off | — | — |
| `nuvio_private.profile_scoped_tables` | 4 | off | — | — |
| `public.addons` | 9 | on | — | DELETE,INSERT,SELECT,UPDATE |
| `public.app_announcement_reads` | 3 | on | — | DELETE,INSERT,SELECT,UPDATE |
| `public.app_announcements` | 11 | on | — | — |
| `public.avatar_catalog` | 8 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.collections` | 6 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.content_meta_cache` | 4 | on | — | — |
| `public.content_search_cache` | 4 | on | — | — |
| `public.device_login_code_attempts` | 3 | on | — | — |
| `public.device_setup_preferences` | 8 | on | — | — |
| `public.device_setups` | 9 | on | — | — |
| `public.device_sources` | 8 | on | — | — |
| `public.home_catalog_settings` | 6 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.iptv_managed_playlists` | 8 | on | — | SELECT |
| `public.iptv_overlay_events` | 11 | on | — | SELECT |
| `public.iptv_pairing_sessions` | 10 | on | — | — |
| `public.iptv_playlists` | 33 | on | — | SELECT |
| `public.iptv_provider_packages` | 7 | on | — | — |
| `public.iptv_provider_playlists` | 22 | on | — | — |
| `public.iptv_providers` | 7 | on | — | — |
| `public.iptv_setup_codes` | 9 | on | — | — |
| `public.iptv_setup_redemptions` | 10 | on | — | — |
| `public.iptv_sync_state` | 7 | on | — | — |
| `public.iptv_tmdb_map` | 9 | on | — | DELETE,INSERT,SELECT,UPDATE |
| `public.library_item_events` | 18 | on | — | — |
| `public.library_items` | 18 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.linked_devices` | 6 | on | — | SELECT |
| `public.media_servers` | 4 | on | — | — |
| `public.plugins` | 10 | on | — | DELETE,INSERT,SELECT,UPDATE |
| `public.profile_settings_blobs` | 7 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.profile_tracker_settings` | 7 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.profiles` | 17 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.provider_credentials` | 7 | on | — | — |
| `public.radar_fixtures_cache` | 3 | on | — | — |
| `public.radar_follows` | 11 | on | — | SELECT |
| `public.radar_prefs` | 6 | on | — | SELECT |
| `public.radar_team_follows` | 11 | on | — | SELECT |
| `public.sync_codes` | 11 | on | — | — |
| `public.sync_devices` | 6 | on | — | SELECT |
| `public.sync_invalidations` | 7 | on | — | SELECT |
| `public.sync_push_audit_logs` | 18 | on | — | — |
| `public.tracker_tv_login_sessions` | 13 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.tv_login_sessions` | 14 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.user_activity_events` | 20 | on | — | — |
| `public.user_session_devices` | 9 | on | — | — |
| `public.user_tracker_tokens` | 9 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.watch_parties` | 12 | on | — | — |
| `public.watch_party_members` | 12 | on | — | — |
| `public.watch_party_messages` | 7 | on | — | — |
| `public.watch_progress` | 17 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.watch_progress_events` | 14 | on | — | — |
| `public.watched_item_events` | 11 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.watched_items` | 10 | on | DELETE,INSERT,SELECT,UPDATE | DELETE,INSERT,SELECT,UPDATE |
| `public.xtream_accounts` | 11 | on | — | SELECT |

`anon` and `authenticated` show the table privileges each client role holds. RLS policies further limit which rows they can reach.

## Tables

### `nuvio_migrations.schema_migrations`

RLS: **off**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `version` | `text` | no |  |
| `applied_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Primary key `schema_migrations_pkey`: `PRIMARY KEY (version)`

### `nuvio_private.instance_settings`

RLS: **off**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `key` | `text` | no |  |
| `value` | `text` | no |  |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Primary key `instance_settings_pkey`: `PRIMARY KEY (key)`

### `nuvio_private.profile_scope_exempt`

profile_id-bearing tables deliberately excluded from profile erasure, each with a reason.

RLS: **off**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `table_name` | `text` | no |  |
| `reason` | `text` | no |  |

**Constraints**

- Primary key `profile_scope_exempt_pkey`: `PRIMARY KEY (table_name)`

### `nuvio_private.profile_scoped_tables`

Tables erased by delete_profile_scoped_data. A profile-scoped table missing here keeps its rows after a profile delete; assert-schema.sh fails when one does.

RLS: **off**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `table_name` | `text` | no |  |
| `user_column` | `text` | no | `'user_id'::text` |
| `profile_column` | `text` | no | `'profile_id'::text` |
| `delete_order` | `integer` | no |  |

**Constraints**

- Primary key `profile_scoped_tables_pkey`: `PRIMARY KEY (table_name)`

### `public.addons`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `url` | `text` | no |  |
| `name` | `text` | yes |  |
| `enabled` | `boolean` | no | `true` |
| `sort_order` | `integer` | no | `0` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |
| `profile_id` | `integer` | no | `1` |

**Constraints**

- Check `addons_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `addons_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `addons_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `UNIQUE INDEX uq_addon_url ON btree (user_id, md5(url), profile_id)`
- `INDEX idx_addons_user_id ON btree (user_id)`
- `INDEX addons_sort_order_idx ON btree (sort_order)`
- `INDEX idx_addons_user_profile ON btree (user_id, profile_id)`

**Policies**

- `Users can manage own addons`: all for `public`, using `can_access_user_data(user_id)`, check `can_access_user_data(user_id)`

**Triggers**

- `set_updated_at`: `BEFORE UPDATE`, runs `set_updated_at()`

### `public.app_announcement_reads`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `announcement_id` | `text` | no |  |
| `read_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Foreign key `app_announcement_reads_announcement_id_fkey`: `FOREIGN KEY (announcement_id) REFERENCES app_announcements(id) ON DELETE CASCADE`
- Foreign key `app_announcement_reads_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `app_announcement_reads_pkey`: `PRIMARY KEY (user_id, announcement_id)`

**Policies**

- `app_announcement_reads_owner_all`: all for `authenticated`, using `(user_id = get_sync_owner())`, check `(user_id = get_sync_owner())`

### `public.app_announcements`

Server-authored announcements returned by get_app_announcements().

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `text` | no |  |
| `title` | `text` | no | `''::text` |
| `body` | `text` | no | `''::text` |
| `cta_label` | `text` | yes |  |
| `cta_url` | `text` | yes |  |
| `kind` | `text` | yes |  |
| `starts_at` | `timestamp with time zone` | no | `now()` |
| `ends_at` | `timestamp with time zone` | yes |  |
| `active` | `boolean` | no | `true` |
| `platforms` | `text[]` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Primary key `app_announcements_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `INDEX idx_app_announcements_window ON btree (active, starts_at DESC, ends_at)`

### `public.avatar_catalog`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `text` | no |  |
| `display_name` | `text` | no |  |
| `storage_path` | `text` | no |  |
| `category` | `text` | yes | `'character'::text` |
| `sort_order` | `integer` | yes | `0` |
| `is_active` | `boolean` | yes | `true` |
| `created_at` | `timestamp with time zone` | yes | `now()` |
| `bg_color` | `text` | yes |  |

**Constraints**

- Primary key `avatar_catalog_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `INDEX idx_avatar_catalog_active ON btree (is_active, sort_order)`

**Policies**

- `avatar_catalog is world-readable`: select for `anon,authenticated`, using `true`

### `public.collections`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no | `1` |
| `collections_json` | `jsonb` | no | `'[]'::jsonb` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `collections_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `collections_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `collections_pkey`: `PRIMARY KEY (id)`
- Unique `collections_user_profile_unique`: `UNIQUE (user_id, profile_id)`

**Indexes**

- `INDEX idx_collections_user_profile ON btree (user_id, profile_id)`

**Policies**

- `Users can manage own collections`: all for `public`, using `(( SELECT uid() AS uid) = user_id)`, check `(( SELECT uid() AS uid) = user_id)`

### `public.content_meta_cache`

Public episode lists (from the item addon) and TMDB franchise lookups, written only by the content-meta edge function.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `content_type` | `text` | no |  |
| `content_key` | `text` | no |  |
| `payload` | `jsonb` | no |  |
| `fetched_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `content_meta_cache_content_type_check`: `CHECK ((content_type = ANY (ARRAY['movie'::text, 'series'::text])))`
- Primary key `content_meta_cache_pkey`: `PRIMARY KEY (content_type, content_key)`

**Indexes**

- `INDEX idx_content_meta_cache_fetched_at ON btree (fetched_at)`

### `public.content_search_cache`

Public catalog search results (TMDB, MDBList, AniList, Kitsu), written only by the content-search edge function.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `kind` | `text` | no |  |
| `cache_key` | `text` | no |  |
| `payload` | `jsonb` | no |  |
| `fetched_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `content_search_cache_kind_check`: `CHECK ((kind = ANY (ARRAY['search'::text, 'discover'::text])))`
- Primary key `content_search_cache_pkey`: `PRIMARY KEY (kind, cache_key)`

**Indexes**

- `INDEX idx_content_search_cache_fetched_at ON btree (fetched_at)`

### `public.device_login_code_attempts`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | no | `identity` |
| `user_id` | `uuid` | no |  |
| `attempted_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Foreign key `device_login_code_attempts_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `device_login_code_attempts_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `INDEX idx_device_login_code_attempts_user_time ON btree (user_id, attempted_at DESC)`

### `public.device_setup_preferences`

Append-only per-device source choices. The row id is the revision the clients page by.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | no | `identity` |
| `setup_id` | `uuid` | no |  |
| `owner_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `source_id` | `uuid` | no |  |
| `enabled` | `boolean` | yes |  |
| `mutation` | `text` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `device_setup_preferences_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `device_setup_preferences_owner_id_fkey`: `FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE`
- Foreign key `device_setup_preferences_setup_id_fkey`: `FOREIGN KEY (setup_id) REFERENCES device_setups(id) ON DELETE CASCADE`
- Primary key `device_setup_preferences_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `INDEX idx_device_setup_preferences_log ON btree (setup_id, id)`
- `INDEX idx_device_setup_preferences_slot ON btree (setup_id, profile_id, source_id, id DESC)`
- `UNIQUE INDEX idx_device_setup_preferences_mutation ON btree (setup_id, mutation) WHERE (mutation IS NOT NULL)`

### `public.device_setups`

One installation identity per device: client-chosen id, sha256 of the device secret, generation.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no |  |
| `owner_id` | `uuid` | no |  |
| `label` | `text` | no | `'This device'::text` |
| `platform` | `text` | yes |  |
| `secret_hash` | `text` | no |  |
| `generation` | `bigint` | no | `1` |
| `last_seen_at` | `timestamp with time zone` | no | `now()` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `device_setups_generation_check`: `CHECK ((generation >= 1))`
- Foreign key `device_setups_owner_id_fkey`: `FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `device_setups_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `INDEX idx_device_setups_owner ON btree (owner_id, last_seen_at DESC)`

### `public.device_sources`

Stable per-account source ids so a device choice survives renames and edits.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `kind` | `text` | no |  |
| `source_ref` | `text` | no |  |
| `source_id` | `uuid` | no | `gen_random_uuid()` |
| `name` | `text` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `device_sources_kind_check`: `CHECK ((kind = ANY (ARRAY['addon'::text, 'media_server'::text, 'iptv'::text])))`
- Check `device_sources_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `device_sources_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Unique `device_sources_key`: `UNIQUE (user_id, profile_id, kind, source_ref)`
- Unique `device_sources_source_key`: `UNIQUE (user_id, profile_id, source_id)`

### `public.home_catalog_settings`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no | `uid()` |
| `profile_id` | `integer` | no | `1` |
| `settings_json` | `jsonb` | no | `'{}'::jsonb` |
| `updated_at` | `timestamp with time zone` | no | `now()` |
| `platform` | `text` | no | `'tv'::text` |
| `id` | `uuid` | no | `gen_random_uuid()` |

**Constraints**

- Check `home_catalog_settings_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Primary key `home_catalog_settings_pkey`: `PRIMARY KEY (id)`
- Unique `home_catalog_settings_user_profile_platform_unique`: `UNIQUE (user_id, profile_id, platform)`

**Policies**

- `Users can insert own home catalog settings`: insert for `public`, check `(user_id = uid())`
- `Users can read own home catalog settings`: select for `public`, using `(user_id = uid())`
- `Users can update own home catalog settings`: update for `public`, using `(user_id = uid())`

### `public.iptv_managed_playlists`

Provider-managed playlist metadata. Detach removes the metadata, not the playlist.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `playlist_key` | `text` | no |  |
| `provider_name` | `text` | no | `'your provider'::text` |
| `service_name` | `text` | yes |  |
| `support` | `jsonb` | no | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `iptv_managed_playlists_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `iptv_managed_playlists_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `iptv_managed_playlists_pkey`: `PRIMARY KEY (user_id, profile_id, playlist_key)`

**Policies**

- `iptv_managed_playlists_owner_read`: select for `authenticated`, using `(user_id = get_sync_owner())`

### `public.iptv_overlay_events`

Append-only IPTV overlay edits. Clients pull by event_id cursor.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `event_id` | `bigint` | no | `identity` |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `kind` | `text` | no |  |
| `okey` | `text` | no |  |
| `playlist_id` | `text` | yes |  |
| `operation` | `text` | no |  |
| `value` | `jsonb` | no | `'{}'::jsonb` |
| `updated_at` | `bigint` | no |  |
| `origin_client_id` | `text` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `iptv_overlay_events_operation_check`: `CHECK ((operation = ANY (ARRAY['upsert'::text, 'delete'::text])))`
- Check `iptv_overlay_events_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `iptv_overlay_events_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `iptv_overlay_events_pkey`: `PRIMARY KEY (event_id)`

**Indexes**

- `INDEX idx_iptv_overlay_events_key ON btree (user_id, profile_id, kind, okey, event_id DESC)`
- `INDEX idx_iptv_overlay_events_profile_cursor ON btree (user_id, profile_id, event_id)`

**Policies**

- `iptv_overlay_owner_read`: select for `authenticated`, using `(user_id = get_sync_owner())`

### `public.iptv_pairing_sessions`

Short-lived QR/web IPTV pairing sessions. Payload is delivered once to the device holding the secret.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `code` | `text` | no |  |
| `code_hash` | `text` | no |  |
| `status` | `text` | no | `'pending'::text` |
| `payload` | `jsonb` | yes |  |
| `payload_returned` | `boolean` | no | `false` |
| `submitted_by` | `uuid` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `expires_at` | `timestamp with time zone` | no | `(now() + '00:10:00'::interval)` |
| `consumed_at` | `timestamp with time zone` | yes |  |

**Constraints**

- Check `iptv_pairing_sessions_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'consumed'::text, 'expired'::text])))`
- Foreign key `iptv_pairing_sessions_submitted_by_fkey`: `FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE SET NULL`
- Primary key `iptv_pairing_sessions_pkey`: `PRIMARY KEY (id)`
- Unique `iptv_pairing_sessions_code_key`: `UNIQUE (code)`

**Indexes**

- `INDEX idx_iptv_pairing_sessions_expiry ON btree (expires_at)`

### `public.iptv_playlists`

Per-profile IPTV playlist configuration. Credentials are owner-readable only; never expose this table to anon.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `playlist_key` | `text` | no |  |
| `backup_urls` | `jsonb` | no | `'[]'::jsonb` |
| `source_type` | `text` | no | `'xtream'::text` |
| `name` | `text` | yes |  |
| `enabled` | `boolean` | no | `true` |
| `sort_order` | `integer` | no | `0` |
| `base_url` | `text` | yes |  |
| `username` | `text` | yes |  |
| `password` | `text` | yes |  |
| `epg_url` | `text` | yes |  |
| `dns_provider` | `text` | no | `'system'::text` |
| `auto_refresh_hours` | `integer` | no | `0` |
| `content_types` | `jsonb` | no | `'["live", "movies", "series"]'::jsonb` |
| `category_selections` | `jsonb` | yes |  |
| `url` | `text` | yes |  |
| `user_agent` | `text` | yes |  |
| `file_name` | `text` | yes |  |
| `portal_url` | `text` | yes |  |
| `mac_address` | `text` | yes |  |
| `stalker_username` | `text` | yes |  |
| `stalker_password` | `text` | yes |  |
| `serial_number` | `text` | yes |  |
| `device_id` | `text` | yes |  |
| `send_device_id` | `boolean` | no | `true` |
| `device_id2` | `text` | yes |  |
| `signature` | `text` | yes |  |
| `stb_model` | `text` | yes |  |
| `hw_version` | `text` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `iptv_playlists_auto_refresh_hours_check`: `CHECK ((auto_refresh_hours >= 0))`
- Check `iptv_playlists_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Check `iptv_playlists_source_type_check`: `CHECK ((source_type = ANY (ARRAY['xtream'::text, 'm3u_url'::text, 'm3u_file'::text, 'stalker'::text])))`
- Foreign key `iptv_playlists_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `iptv_playlists_pkey`: `PRIMARY KEY (id)`
- Unique `iptv_playlists_user_profile_key`: `UNIQUE (user_id, profile_id, playlist_key)`

**Indexes**

- `INDEX idx_iptv_playlists_profile_order ON btree (user_id, profile_id, sort_order, playlist_key)`

**Policies**

- `iptv_playlists_owner_read`: select for `authenticated`, using `(user_id = get_sync_owner())`

### `public.iptv_provider_packages`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `provider_id` | `uuid` | no |  |
| `name` | `text` | no |  |
| `addons` | `jsonb` | no | `'[]'::jsonb` |
| `active` | `boolean` | no | `true` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Foreign key `iptv_provider_packages_provider_id_fkey`: `FOREIGN KEY (provider_id) REFERENCES iptv_providers(id) ON DELETE CASCADE`
- Primary key `iptv_provider_packages_pkey`: `PRIMARY KEY (id)`
- Unique `iptv_provider_packages_name_key`: `UNIQUE (provider_id, name)`

### `public.iptv_provider_playlists`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `package_id` | `uuid` | no |  |
| `playlist_key` | `text` | no |  |
| `name` | `text` | yes |  |
| `source_type` | `text` | no | `'xtream'::text` |
| `base_url` | `text` | yes |  |
| `username` | `text` | yes |  |
| `password` | `text` | yes |  |
| `epg_url` | `text` | yes |  |
| `dns_provider` | `text` | no | `'system'::text` |
| `auto_refresh_hours` | `integer` | no | `24` |
| `content_types` | `jsonb` | no | `'["live", "movies", "series"]'::jsonb` |
| `url` | `text` | yes |  |
| `user_agent` | `text` | yes |  |
| `portal_url` | `text` | yes |  |
| `mac_address` | `text` | yes |  |
| `stalker_username` | `text` | yes |  |
| `stalker_password` | `text` | yes |  |
| `backup_urls` | `jsonb` | no | `'[]'::jsonb` |
| `sort_order` | `integer` | no | `0` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `iptv_provider_playlists_auto_refresh_hours_check`: `CHECK ((auto_refresh_hours >= 0))`
- Check `iptv_provider_playlists_source_type_check`: `CHECK ((source_type = ANY (ARRAY['xtream'::text, 'm3u_url'::text, 'm3u_file'::text, 'stalker'::text])))`
- Foreign key `iptv_provider_playlists_package_id_fkey`: `FOREIGN KEY (package_id) REFERENCES iptv_provider_packages(id) ON DELETE CASCADE`
- Primary key `iptv_provider_playlists_pkey`: `PRIMARY KEY (id)`
- Unique `iptv_provider_playlists_key`: `UNIQUE (package_id, playlist_key)`

**Indexes**

- `INDEX idx_iptv_provider_playlists_order ON btree (package_id, sort_order, playlist_key)`

### `public.iptv_providers`

Provider catalog. Operator-managed; no client RLS grants.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `slug` | `text` | no |  |
| `name` | `text` | no |  |
| `support` | `jsonb` | no | `'{}'::jsonb` |
| `active` | `boolean` | no | `true` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Primary key `iptv_providers_pkey`: `PRIMARY KEY (id)`
- Unique `iptv_providers_slug_key`: `UNIQUE (slug)`

### `public.iptv_setup_codes`

sha256 of a provider setup code. Plaintext codes are never stored.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `code_hash` | `text` | no |  |
| `package_id` | `uuid` | no |  |
| `status` | `text` | no | `'active'::text` |
| `redemption_limit` | `integer` | no | `1` |
| `redemption_count` | `integer` | no | `0` |
| `expires_at` | `timestamp with time zone` | no | `(now() + '30 days'::interval)` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `iptv_setup_codes_redemption_count_check`: `CHECK ((redemption_count >= 0))`
- Check `iptv_setup_codes_redemption_limit_check`: `CHECK ((redemption_limit >= 1))`
- Check `iptv_setup_codes_status_check`: `CHECK ((status = ANY (ARRAY['active'::text, 'redeemed'::text, 'revoked'::text, 'expired'::text])))`
- Foreign key `iptv_setup_codes_package_id_fkey`: `FOREIGN KEY (package_id) REFERENCES iptv_provider_packages(id) ON DELETE CASCADE`
- Primary key `iptv_setup_codes_pkey`: `PRIMARY KEY (id)`
- Unique `iptv_setup_codes_code_hash_key`: `UNIQUE (code_hash)`

**Indexes**

- `INDEX idx_iptv_setup_codes_package ON btree (package_id, status)`

### `public.iptv_setup_redemptions`

One row per account or device that used a setup code; result/payload make repeat calls idempotent.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `setup_code_id` | `uuid` | no |  |
| `user_id` | `uuid` | yes |  |
| `profile_id` | `integer` | yes |  |
| `claim_hash` | `text` | yes |  |
| `status` | `text` | no | `'redeemed'::text` |
| `payload` | `jsonb` | yes |  |
| `result` | `jsonb` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `iptv_setup_redemptions_owner_check`: `CHECK (((user_id IS NOT NULL) OR (claim_hash IS NOT NULL)))`
- Check `iptv_setup_redemptions_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Check `iptv_setup_redemptions_status_check`: `CHECK ((status = ANY (ARRAY['redeemed'::text, 'delivered'::text, 'claimed'::text])))`
- Foreign key `iptv_setup_redemptions_setup_code_id_fkey`: `FOREIGN KEY (setup_code_id) REFERENCES iptv_setup_codes(id) ON DELETE CASCADE`
- Foreign key `iptv_setup_redemptions_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `iptv_setup_redemptions_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `UNIQUE INDEX idx_iptv_setup_redemptions_claim ON btree (claim_hash) WHERE (claim_hash IS NOT NULL)`
- `UNIQUE INDEX idx_iptv_setup_redemptions_account ON btree (setup_code_id, user_id) WHERE (user_id IS NOT NULL)`

### `public.iptv_sync_state`

Revision/generation contract for IPTV playlist v2 sync. Internal only.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `revision` | `bigint` | no | `0` |
| `generation` | `bigint` | no | `0` |
| `last_mutation_id` | `text` | yes |  |
| `last_mutation_hash` | `text` | yes |  |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `iptv_sync_state_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `iptv_sync_state_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `iptv_sync_state_pkey`: `PRIMARY KEY (user_id, profile_id)`

### `public.iptv_tmdb_map`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no | `get_sync_owner()` |
| `provider_key` | `text` | no |  |
| `content_type` | `text` | no |  |
| `tmdb_id` | `integer` | no |  |
| `stream_id` | `integer` | yes |  |
| `matched_name` | `text` | yes |  |
| `updated_at_ms` | `bigint` | no |  |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Foreign key `iptv_tmdb_map_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `iptv_tmdb_map_pkey`: `PRIMARY KEY (user_id, provider_key, content_type, tmdb_id)`

**Indexes**

- `INDEX idx_iptv_tmdb_map_pull ON btree (user_id, provider_key, updated_at_ms)`

**Policies**

- `iptv_tmdb_map_owner_all`: all for `authenticated`, using `(user_id = get_sync_owner())`, check `(user_id = get_sync_owner())`

### `public.library_item_events`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `event_id` | `bigint` | no | `identity` |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `operation` | `text` | no |  |
| `content_id` | `text` | no |  |
| `content_type` | `text` | no |  |
| `name` | `text` | no | `''::text` |
| `poster` | `text` | yes |  |
| `poster_shape` | `text` | no | `'POSTER'::text` |
| `background` | `text` | yes |  |
| `description` | `text` | yes |  |
| `release_info` | `text` | yes |  |
| `imdb_rating` | `real` | yes |  |
| `genres` | `text[]` | no | `'{}'::text[]` |
| `addon_base_url` | `text` | yes |  |
| `added_at` | `bigint` | no | `0` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `logo` | `text` | yes |  |

**Constraints**

- Check `library_item_events_operation_check`: `CHECK ((operation = ANY (ARRAY['upsert'::text, 'delete'::text])))`
- Check `library_item_events_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `library_item_events_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `library_item_events_pkey`: `PRIMARY KEY (event_id)`

**Indexes**

- `INDEX library_item_events_owner_profile_event_idx ON btree (user_id, profile_id, event_id)`

### `public.library_items`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `content_id` | `text` | no |  |
| `content_type` | `text` | no |  |
| `name` | `text` | no | `''::text` |
| `poster` | `text` | yes |  |
| `poster_shape` | `text` | no | `'POSTER'::text` |
| `background` | `text` | yes |  |
| `description` | `text` | yes |  |
| `release_info` | `text` | yes |  |
| `imdb_rating` | `real` | yes |  |
| `genres` | `text[]` | yes | `'{}'::text[]` |
| `addon_base_url` | `text` | yes |  |
| `added_at` | `bigint` | no | `0` |
| `created_at` | `timestamp with time zone` | yes | `now()` |
| `updated_at` | `timestamp with time zone` | yes | `now()` |
| `profile_id` | `integer` | no | `1` |
| `logo` | `text` | yes |  |

**Constraints**

- Check `library_items_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `library_items_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `library_items_pkey`: `PRIMARY KEY (id)`
- Unique `library_items_user_id_content_id_content_type_profile_id_key`: `UNIQUE (user_id, content_id, content_type, profile_id)`

**Indexes**

- `INDEX idx_library_items_user_profile_added_at ON btree (user_id, profile_id, added_at DESC)`
- `INDEX idx_library_items_user_id ON btree (user_id)`

**Policies**

- `Users can manage own library items`: all for `public`, using `(( SELECT uid() AS uid) = user_id)`, check `(( SELECT uid() AS uid) = user_id)`

**Triggers**

- `library_item_delta_events_trigger`: `AFTER INSERT OR DELETE OR UPDATE`, runs `record_library_item_delta_event()`

### `public.linked_devices`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `owner_id` | `uuid` | no |  |
| `device_user_id` | `uuid` | no |  |
| `device_name` | `text` | yes |  |
| `platform` | `text` | yes |  |
| `linked_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `linked_devices_not_self`: `CHECK ((owner_id <> device_user_id))`
- Foreign key `linked_devices_device_user_id_fkey`: `FOREIGN KEY (device_user_id) REFERENCES users(id) ON DELETE CASCADE`
- Foreign key `linked_devices_owner_id_fkey`: `FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `linked_devices_pkey`: `PRIMARY KEY (id)`
- Unique `linked_devices_device_unique`: `UNIQUE (device_user_id)`

**Indexes**

- `INDEX idx_linked_devices_owner ON btree (owner_id, linked_at DESC)`

**Policies**

- `linked_devices_read`: select for `authenticated`, using `((owner_id = uid()) OR (device_user_id = uid()))`

### `public.media_servers`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `servers_json` | `jsonb` | no | `'[]'::jsonb` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `media_servers_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Check `media_servers_servers_json_array`: `CHECK ((jsonb_typeof(servers_json) = 'array'::text))`
- Foreign key `media_servers_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `media_servers_pkey`: `PRIMARY KEY (user_id, profile_id)`

**Policies**

- `Users can manage own media servers`: all for `authenticated`, using `(( SELECT uid() AS uid) = user_id)`, check `(( SELECT uid() AS uid) = user_id)`

### `public.plugins`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `url` | `text` | no |  |
| `name` | `text` | yes |  |
| `enabled` | `boolean` | no | `true` |
| `sort_order` | `integer` | no | `0` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |
| `profile_id` | `integer` | no | `1` |
| `repo_type` | `text` | yes |  |

**Constraints**

- Check `plugins_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `plugins_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `plugins_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `UNIQUE INDEX uq_plugin_url ON btree (user_id, md5(url), profile_id)`
- `INDEX idx_plugins_user_id ON btree (user_id)`
- `INDEX plugins_sort_order_idx ON btree (sort_order)`
- `INDEX idx_plugins_user_profile ON btree (user_id, profile_id)`

**Policies**

- `Users can manage own plugins`: all for `public`, using `can_access_user_data(user_id)`, check `can_access_user_data(user_id)`

**Triggers**

- `set_updated_at`: `BEFORE UPDATE`, runs `set_updated_at()`

### `public.profile_settings_blobs`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `settings_json` | `jsonb` | no | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |
| `platform` | `text` | no | `'tv'::text` |

**Constraints**

- Check `profile_settings_blobs_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `profile_settings_blobs_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `profile_settings_blobs_pkey`: `PRIMARY KEY (id)`
- Unique `profile_settings_blobs_user_profile_platform_unique`: `UNIQUE (user_id, profile_id, platform)`

**Indexes**

- `INDEX idx_profile_settings_blobs_user_profile ON btree (user_id, profile_id)`

**Policies**

- `Users can manage own profile settings blobs`: all for `public`, using `(( SELECT uid() AS uid) = user_id)`, check `(( SELECT uid() AS uid) = user_id)`

**Triggers**

- `normalize_tv_subtitle_colors`: `BEFORE INSERT OR UPDATE OF settings_json, platform`, runs `normalize_tv_profile_settings_colors()`
- `notify_profile_settings_change`: `AFTER INSERT OR UPDATE OF settings_json`, runs `notify_profile_settings_change()`

### `public.profile_tracker_settings`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `tracker` | `text` | no |  |
| `enabled_statuses` | `text[]` | no | `'{}'::text[]` |
| `row_order` | `text[]` | no | `'{}'::text[]` |
| `send_progress` | `boolean` | no | `true` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `profile_tracker_settings_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Check `profile_tracker_settings_tracker_check`: `CHECK ((tracker = ANY (ARRAY['mal'::text, 'anilist'::text, 'kitsu'::text])))`
- Foreign key `profile_tracker_settings_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `profile_tracker_settings_pkey`: `PRIMARY KEY (user_id, profile_id, tracker)`

**Policies**

- `tracker_settings_owner_rw`: all for `public`, using `(user_id = get_sync_owner())`, check `(user_id = get_sync_owner())`

### `public.profiles`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `profile_index` | `integer` | no |  |
| `name` | `text` | no | `''::text` |
| `avatar_color_hex` | `text` | no | `'#1E88E5'::text` |
| `uses_primary_addons` | `boolean` | no | `false` |
| `uses_primary_plugins` | `boolean` | no | `false` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |
| `profile_id` | `integer` | no | `1` |
| `avatar_id` | `text` | yes |  |
| `pin_enabled` | `boolean` | no | `false` |
| `pin_hash` | `text` | yes |  |
| `pin_updated_at` | `timestamp with time zone` | yes |  |
| `failed_pin_attempts` | `integer` | no | `0` |
| `pin_locked_until` | `timestamp with time zone` | yes |  |
| `avatar_url` | `text` | yes |  |

**Constraints**

- Check `chk_primary_no_uses_primary`: `CHECK (((profile_index > 1) OR ((uses_primary_addons = false) AND (uses_primary_plugins = false))))`
- Check `profiles_avatar_url_http_check`: `CHECK (((avatar_url IS NULL) OR ((char_length(avatar_url) <= 2048) AND (avatar_url ~* '^https?://\S+$'::text)))) NOT VALID`
- Check `profiles_failed_pin_attempts_non_negative`: `CHECK ((failed_pin_attempts >= 0))`
- Check `profiles_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `fk_profiles_avatar_id`: `FOREIGN KEY (avatar_id) REFERENCES avatar_catalog(id) ON DELETE SET NULL`
- Foreign key `profiles_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `profiles_pkey`: `PRIMARY KEY (id)`
- Unique `profiles_user_id_profile_index_key`: `UNIQUE (user_id, profile_index)`

**Policies**

- `Users manage own profiles`: all for `public`, using `can_access_user_data(user_id)`, check `(user_id = get_sync_owner())`

**Triggers**

- `cleanup_profile_scoped_data_before_delete`: `BEFORE DELETE`, runs `cleanup_profile_scoped_data_on_delete()`
- `on_profile_created_addons`: `AFTER INSERT`, runs `handle_new_profile_default_addons()`

### `public.provider_credentials`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no | `1` |
| `provider` | `text` | no |  |
| `credential_json` | `jsonb` | no | `'{}'::jsonb` |
| `updated_at` | `timestamp with time zone` | no | `now()` |
| `account_label` | `text` | yes |  |
| `verified_at` | `timestamp with time zone` | yes |  |

**Constraints**

- Check `provider_credentials_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Check `provider_credentials_provider_not_blank`: `CHECK ((btrim(provider) <> ''::text))`
- Foreign key `provider_credentials_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `provider_credentials_pkey`: `PRIMARY KEY (user_id, profile_id, provider)`

**Policies**

- `Users can manage own provider credentials`: all for `public`, using `(( SELECT uid() AS uid) = user_id)`, check `(( SELECT uid() AS uid) = user_id)`

**Triggers**

- `notify_provider_credentials_delete`: `AFTER DELETE`, runs `notify_provider_credentials_change()`
- `notify_provider_credentials_insert`: `AFTER INSERT`, runs `notify_provider_credentials_change()`
- `notify_provider_credentials_update`: `AFTER UPDATE`, runs `notify_provider_credentials_change()`
- `prune_blank_provider_credential`: `BEFORE INSERT OR UPDATE`, runs `prune_blank_provider_credential()`

### `public.radar_fixtures_cache`

TheSportsDB responses cached by the public radar-fixtures edge function.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `cache_key` | `text` | no |  |
| `payload` | `jsonb` | no |  |
| `fetched_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Primary key `radar_fixtures_cache_pkey`: `PRIMARY KEY (cache_key)`

**Indexes**

- `INDEX idx_radar_fixtures_cache_fetched_at ON btree (fetched_at)`

### `public.radar_follows`

Sports Centre followed leagues, one full-replace set per profile.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `league_id` | `text` | no |  |
| `sport` | `text` | no | `''::text` |
| `name` | `text` | yes |  |
| `badge` | `text` | yes |  |
| `banner` | `text` | yes |  |
| `keywords` | `text[]` | no | `'{}'::text[]` |
| `custom` | `boolean` | no | `false` |
| `sort_order` | `integer` | no | `0` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `radar_follows_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `radar_follows_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `radar_follows_pkey`: `PRIMARY KEY (user_id, profile_id, league_id)`

**Indexes**

- `INDEX idx_radar_follows_profile_order ON btree (user_id, profile_id, sort_order)`

**Policies**

- `radar_follows_owner_read`: select for `authenticated`, using `(user_id = get_sync_owner())`

### `public.radar_prefs`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `featured_event_id` | `text` | no | `''::text` |
| `opt_in_state` | `text` | no | `'unset'::text` |
| `promo_dismissed` | `boolean` | no | `false` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `radar_prefs_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `radar_prefs_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `radar_prefs_pkey`: `PRIMARY KEY (user_id, profile_id)`

**Policies**

- `radar_prefs_owner_read`: select for `authenticated`, using `(user_id = get_sync_owner())`

### `public.radar_team_follows`

Sports Centre followed teams, one full-replace set per profile.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `team_id` | `text` | no |  |
| `name` | `text` | no | `''::text` |
| `sport` | `text` | no | `''::text` |
| `badge` | `text` | yes |  |
| `league_id` | `text` | yes |  |
| `league` | `text` | yes |  |
| `keywords` | `text[]` | no | `'{}'::text[]` |
| `sort_order` | `integer` | no | `0` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `radar_team_follows_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `radar_team_follows_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `radar_team_follows_pkey`: `PRIMARY KEY (user_id, profile_id, team_id)`

**Indexes**

- `INDEX idx_radar_team_follows_profile_order ON btree (user_id, profile_id, sort_order)`

**Policies**

- `radar_team_follows_owner_read`: select for `authenticated`, using `(user_id = get_sync_owner())`

### `public.sync_codes`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `owner_id` | `uuid` | no |  |
| `code` | `text` | no |  |
| `code_hash` | `text` | no |  |
| `pin_hash` | `text` | no |  |
| `status` | `text` | no | `'active'::text` |
| `failed_attempts` | `integer` | no | `0` |
| `claimed_by` | `uuid` | yes |  |
| `claimed_at` | `timestamp with time zone` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `expires_at` | `timestamp with time zone` | no |  |

**Constraints**

- Check `sync_codes_failed_attempts_check`: `CHECK ((failed_attempts >= 0))`
- Check `sync_codes_status_check`: `CHECK ((status = ANY (ARRAY['active'::text, 'claimed'::text, 'expired'::text, 'revoked'::text])))`
- Foreign key `sync_codes_claimed_by_fkey`: `FOREIGN KEY (claimed_by) REFERENCES users(id) ON DELETE SET NULL`
- Foreign key `sync_codes_owner_id_fkey`: `FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `sync_codes_pkey`: `PRIMARY KEY (id)`
- Unique `sync_codes_code_hash_key`: `UNIQUE (code_hash)`

**Indexes**

- `INDEX idx_sync_codes_expiry ON btree (expires_at)`
- `UNIQUE INDEX idx_sync_codes_one_active_per_owner ON btree (owner_id) WHERE (status = 'active'::text)`

### `public.sync_devices`

Named sync devices reported by clients. Unlink removes the row.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `client_id` | `text` | no |  |
| `device_name` | `text` | yes |  |
| `platform` | `text` | yes |  |
| `first_seen_at` | `timestamp with time zone` | no | `now()` |
| `last_seen_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Foreign key `sync_devices_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `sync_devices_pkey`: `PRIMARY KEY (user_id, client_id)`

**Indexes**

- `INDEX idx_sync_devices_last_seen ON btree (user_id, last_seen_at DESC)`

**Policies**

- `sync_devices_owner_read`: select for `authenticated`, using `(user_id = get_sync_owner())`

### `public.sync_invalidations`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | no | `identity` |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | yes |  |
| `surface` | `text` | no |  |
| `metadata` | `jsonb` | no | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `origin_client_id` | `text` | yes |  |

**Constraints**

- Check `sync_invalidations_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `sync_invalidations_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `sync_invalidations_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `INDEX idx_sync_invalidations_user_created ON btree (user_id, created_at DESC)`

**Policies**

- `sync_invalidations_owner_read`: select for `authenticated`, using `(user_id = get_sync_owner())`

### `public.sync_push_audit_logs`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `extensions.gen_random_uuid()` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `surface` | `text` | no |  |
| `user_id` | `uuid` | no |  |
| `auth_uid` | `uuid` | yes |  |
| `profile_id` | `integer` | yes |  |
| `platform` | `text` | yes |  |
| `request_user_agent` | `text` | yes |  |
| `request_ip` | `text` | yes |  |
| `request_method` | `text` | yes |  |
| `request_path` | `text` | yes |  |
| `old_row_count` | `integer` | yes |  |
| `incoming_row_count` | `integer` | yes |  |
| `deleted_row_count` | `integer` | yes |  |
| `old_payload_hash` | `text` | yes |  |
| `incoming_payload_hash` | `text` | yes |  |
| `deleted_item_hashes` | `jsonb` | no | `'[]'::jsonb` |
| `metadata` | `jsonb` | no | `'{}'::jsonb` |

**Constraints**

- Check `sync_push_audit_logs_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Check `sync_push_audit_logs_surface_check`: `CHECK ((surface = ANY (ARRAY['addons'::text, 'plugins'::text, 'profile_settings'::text])))`
- Primary key `sync_push_audit_logs_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `INDEX sync_push_audit_logs_surface_created_idx ON btree (surface, created_at DESC)`
- `INDEX sync_push_audit_logs_user_profile_created_idx ON btree (user_id, profile_id, created_at DESC)`

### `public.tracker_tv_login_sessions`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `code` | `text` | no |  |
| `tracker` | `text` | no |  |
| `device_nonce` | `text` | no |  |
| `owner_user_id` | `uuid` | no |  |
| `status` | `text` | no | `'pending'::text` |
| `access_token` | `text` | yes |  |
| `refresh_token` | `text` | yes |  |
| `expires_in` | `integer` | yes |  |
| `tracker_user_id` | `text` | yes |  |
| `tracker_username` | `text` | yes |  |
| `redirect_base_url` | `text` | no |  |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `expires_at` | `timestamp with time zone` | no |  |

**Constraints**

- Check `tracker_tv_login_sessions_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'ready'::text, 'expired'::text])))`
- Check `tracker_tv_login_sessions_tracker_check`: `CHECK ((tracker = ANY (ARRAY['mal'::text, 'anilist'::text, 'kitsu'::text])))`
- Foreign key `tracker_tv_login_sessions_owner_user_id_fkey`: `FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `tracker_tv_login_sessions_pkey`: `PRIMARY KEY (code)`

**Indexes**

- `INDEX tracker_tv_login_sessions_expires_idx ON btree (expires_at)`
- `INDEX tracker_tv_login_sessions_owner_idx ON btree (owner_user_id)`

**Policies**

- `tracker_sessions_owner_read`: select for `public`, using `(uid() = owner_user_id)`

### `public.tv_login_sessions`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `code` | `text` | no |  |
| `device_nonce` | `text` | no |  |
| `device_name` | `text` | yes |  |
| `status` | `text` | no | `'pending'::text` |
| `approved_user_id` | `uuid` | yes |  |
| `poll_interval_seconds` | `integer` | no | `3` |
| `poll_count` | `integer` | no | `0` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `expires_at` | `timestamp with time zone` | no | `(now() + '00:02:00'::interval)` |
| `approved_at` | `timestamp with time zone` | yes |  |
| `exchanged_at` | `timestamp with time zone` | yes |  |
| `user_code` | `text` | yes |  |
| `device_type` | `text` | yes |  |

**Constraints**

- Check `tv_login_sessions_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'exchanged'::text, 'expired'::text, 'cancelled'::text])))`
- Foreign key `tv_login_sessions_approved_user_id_fkey`: `FOREIGN KEY (approved_user_id) REFERENCES users(id) ON DELETE SET NULL`
- Primary key `tv_login_sessions_pkey`: `PRIMARY KEY (id)`
- Unique `tv_login_sessions_code_key`: `UNIQUE (code)`

**Indexes**

- `INDEX idx_tv_login_sessions_status ON btree (status)`
- `INDEX idx_tv_login_sessions_expires_at ON btree (expires_at)`
- `INDEX idx_tv_login_sessions_approved_user_id ON btree (approved_user_id)`
- `INDEX idx_tv_login_sessions_code ON btree (code)`
- `INDEX idx_tv_login_sessions_created_at ON btree (created_at)`
- `UNIQUE INDEX idx_tv_login_sessions_pending_user_code ON btree (user_code) WHERE ((status = 'pending'::text) AND (user_code IS NOT NULL))`

**Policies**

- `No direct access to tv_login_sessions`: all for `anon,authenticated`, using `false`, check `false`

### `public.user_activity_events`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `user_id` | `uuid` | no |  |
| `actor_user_id` | `uuid` | yes |  |
| `profile_id` | `integer` | yes |  |
| `platform` | `text` | no | `'unknown'::text` |
| `app_version` | `text` | yes |  |
| `device_id` | `text` | yes |  |
| `device_name` | `text` | yes |  |
| `event_type` | `text` | no |  |
| `entity_type` | `text` | yes |  |
| `entity_key` | `text` | yes |  |
| `action` | `text` | yes |  |
| `status` | `text` | no |  |
| `duration_ms` | `integer` | yes |  |
| `item_count` | `integer` | yes |  |
| `error_code` | `text` | yes |  |
| `error_message` | `text` | yes |  |
| `correlation_id` | `uuid` | yes |  |
| `metadata` | `jsonb` | no | `'{}'::jsonb` |

**Constraints**

- Check `user_activity_events_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Check `user_activity_events_status_check`: `CHECK ((status = ANY (ARRAY['started'::text, 'succeeded'::text, 'failed'::text, 'skipped'::text])))`
- Foreign key `user_activity_events_actor_user_id_fkey`: `FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL`
- Foreign key `user_activity_events_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `user_activity_events_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `INDEX user_activity_events_user_profile_created_idx ON btree (user_id, profile_id, created_at DESC)`
- `INDEX user_activity_events_non_success_status_idx ON btree (status, created_at DESC) WHERE (status <> 'succeeded'::text)`
- `INDEX user_activity_events_created_brin_idx ON brin (created_at)`
- `INDEX user_activity_events_event_created_idx ON btree (event_type, created_at DESC)`
- `INDEX user_activity_events_correlation_idx ON btree (correlation_id) WHERE (correlation_id IS NOT NULL)`
- `INDEX user_activity_events_actor_created_idx ON btree (actor_user_id, created_at DESC)`
- `INDEX user_activity_events_user_created_idx ON btree (user_id, created_at DESC)`

### `public.user_session_devices`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `session_id` | `uuid` | no |  |
| `user_id` | `uuid` | no |  |
| `client_name` | `text` | no |  |
| `client_version` | `text` | yes |  |
| `platform` | `text` | no |  |
| `device_name` | `text` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `last_seen_at` | `timestamp with time zone` | no | `now()` |
| `installation_id` | `text` | no |  |

**Constraints**

- Check `user_session_devices_client_name_length`: `CHECK ((char_length(client_name) <= 80))`
- Check `user_session_devices_client_version_length`: `CHECK ((char_length(client_version) <= 40))`
- Check `user_session_devices_device_name_length`: `CHECK ((char_length(device_name) <= 160))`
- Check `user_session_devices_installation_id_format`: `CHECK (((char_length(installation_id) >= 16) AND (char_length(installation_id) <= 96) AND (installation_id ~ '^[A-Za-z0-9_-]+$'::text)))`
- Check `user_session_devices_official_client`: `CHECK ((client_name = ANY (ARRAY['Nuvio Web'::text, 'Nuvio Mobile'::text, 'Nuvio TV'::text, 'Nuvio Desktop'::text])))`
- Check `user_session_devices_platform_length`: `CHECK ((char_length(platform) <= 80))`
- Foreign key `user_session_devices_session_id_fkey`: `FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE`
- Foreign key `user_session_devices_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `user_session_devices_pkey`: `PRIMARY KEY (session_id)`
- Unique `user_session_devices_user_installation_unique`: `UNIQUE (user_id, installation_id)`

**Indexes**

- `INDEX user_session_devices_user_last_seen_idx ON btree (user_id, last_seen_at DESC)`

**Policies**

- `Users can read their own session device metadata`: select for `authenticated`, using `(user_id = uid())`

### `public.user_tracker_tokens`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `tracker` | `text` | no |  |
| `access_token` | `text` | no |  |
| `refresh_token` | `text` | yes |  |
| `expires_at` | `timestamp with time zone` | yes |  |
| `tracker_user_id` | `text` | yes |  |
| `tracker_username` | `text` | yes |  |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `user_tracker_tokens_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Check `user_tracker_tokens_tracker_check`: `CHECK ((tracker = ANY (ARRAY['mal'::text, 'anilist'::text, 'kitsu'::text])))`
- Foreign key `user_tracker_tokens_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `user_tracker_tokens_pkey`: `PRIMARY KEY (user_id, profile_id, tracker)`

**Policies**

- `tracker_tokens_owner_rw`: all for `public`, using `(user_id = get_sync_owner())`, check `(user_id = get_sync_owner())`

### `public.watch_parties`

Watch party: one title and one shared playback state, joined by a 6-character code.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `owner_id` | `uuid` | no |  |
| `code` | `text` | no |  |
| `host_member_id` | `uuid` | yes |  |
| `host_only` | `boolean` | no | `false` |
| `max_members` | `integer` | no | `8` |
| `status` | `text` | no | `'open'::text` |
| `media` | `jsonb` | no |  |
| `playback` | `jsonb` | yes |  |
| `ended_at` | `timestamp with time zone` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `watch_parties_max_members_check`: `CHECK (((max_members >= 2) AND (max_members <= 32)))`
- Check `watch_parties_status_check`: `CHECK ((status = ANY (ARRAY['open'::text, 'ended'::text])))`
- Foreign key `watch_parties_host_member_fkey`: `FOREIGN KEY (host_member_id) REFERENCES watch_party_members(id) ON DELETE SET NULL`
- Foreign key `watch_parties_owner_id_fkey`: `FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `watch_parties_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `UNIQUE INDEX idx_watch_parties_open_code ON btree (code) WHERE (status = 'open'::text)`
- `INDEX idx_watch_parties_open ON btree (created_at DESC) WHERE (status = 'open'::text)`

### `public.watch_party_members`

One seat per device per party. Rows are never deleted so chat keeps its author.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `party_id` | `uuid` | no |  |
| `user_id` | `uuid` | no |  |
| `device_id` | `text` | no |  |
| `profile_id` | `integer` | yes |  |
| `display_name` | `text` | no | `'Guest'::text` |
| `avatar_url` | `text` | yes |  |
| `avatar_color` | `text` | yes |  |
| `last_seen_at` | `timestamp with time zone` | no | `now()` |
| `left_at` | `timestamp with time zone` | yes |  |
| `removed_at` | `timestamp with time zone` | yes |  |
| `created_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `watch_party_members_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `watch_party_members_party_id_fkey`: `FOREIGN KEY (party_id) REFERENCES watch_parties(id) ON DELETE CASCADE`
- Foreign key `watch_party_members_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `watch_party_members_pkey`: `PRIMARY KEY (id)`
- Unique `watch_party_members_device_key`: `UNIQUE (party_id, device_id)`

**Indexes**

- `INDEX idx_watch_party_members_live ON btree (party_id, created_at) WHERE ((left_at IS NULL) AND (removed_at IS NULL))`
- `INDEX idx_watch_party_members_account ON btree (user_id, last_seen_at DESC)`

### `public.watch_party_messages`

Party chat. client_id makes a retried send idempotent.

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | no | `identity` |
| `party_id` | `uuid` | no |  |
| `member_id` | `uuid` | no |  |
| `body` | `text` | no |  |
| `client_id` | `text` | yes |  |
| `sent_at` | `bigint` | no |  |
| `created_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `watch_party_messages_body_check`: `CHECK (((char_length(body) >= 1) AND (char_length(body) <= 500)))`
- Foreign key `watch_party_messages_member_id_fkey`: `FOREIGN KEY (member_id) REFERENCES watch_party_members(id) ON DELETE CASCADE`
- Foreign key `watch_party_messages_party_id_fkey`: `FOREIGN KEY (party_id) REFERENCES watch_parties(id) ON DELETE CASCADE`
- Primary key `watch_party_messages_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `INDEX idx_watch_party_messages_party ON btree (party_id, id)`
- `UNIQUE INDEX idx_watch_party_messages_client ON btree (party_id, client_id) WHERE (client_id IS NOT NULL)`

### `public.watch_progress`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `content_id` | `text` | no |  |
| `content_type` | `text` | no |  |
| `video_id` | `text` | no |  |
| `season` | `integer` | yes |  |
| `episode` | `integer` | yes |  |
| `position` | `bigint` | no | `0` |
| `duration` | `bigint` | no | `0` |
| `last_watched` | `bigint` | no | `0` |
| `progress_key` | `text` | no |  |
| `profile_id` | `integer` | no | `1` |
| `name` | `text` | yes |  |
| `poster` | `text` | yes |  |
| `backdrop` | `text` | yes |  |
| `logo` | `text` | yes |  |
| `episode_title` | `text` | yes |  |

**Constraints**

- Check `watch_progress_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `watch_progress_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `watch_progress_pkey`: `PRIMARY KEY (id)`
- Unique `watch_progress_user_profile_progress_key`: `UNIQUE (user_id, profile_id, progress_key)`

**Indexes**

- `INDEX idx_wp_user_profile_lastwatched ON btree (user_id, profile_id, last_watched DESC)`

**Policies**

- `Users can manage own watch progress`: all for `public`, using `(( SELECT uid() AS uid) = user_id)`, check `(( SELECT uid() AS uid) = user_id)`

**Triggers**

- `trg_fix_watch_progress_key`: `BEFORE INSERT OR UPDATE`, runs `fix_watch_progress_key()`
- `watch_progress_delta_events_trigger`: `AFTER INSERT OR DELETE OR UPDATE`, runs `record_watch_progress_delta_event()`

### `public.watch_progress_events`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `event_id` | `bigint` | no | `nextval('watch_progress_events_event_id_seq'::regclass)` |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no | `1` |
| `operation` | `text` | no |  |
| `progress_key` | `text` | no |  |
| `content_id` | `text` | no |  |
| `content_type` | `text` | no |  |
| `video_id` | `text` | no | `''::text` |
| `season` | `integer` | yes |  |
| `episode` | `integer` | yes |  |
| `position` | `bigint` | no | `0` |
| `duration` | `bigint` | no | `0` |
| `last_watched` | `bigint` | no | `0` |
| `created_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `watch_progress_events_operation_check`: `CHECK ((operation = ANY (ARRAY['upsert'::text, 'delete'::text])))`
- Check `watch_progress_events_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `watch_progress_events_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `watch_progress_events_pkey`: `PRIMARY KEY (event_id)`

**Indexes**

- `INDEX idx_watch_progress_events_owner_profile_event ON btree (user_id, profile_id, event_id)`

### `public.watched_item_events`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `event_id` | `bigint` | no | `nextval('watched_item_events_event_id_seq'::regclass)` |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no | `1` |
| `operation` | `text` | no |  |
| `content_id` | `text` | no |  |
| `content_type` | `text` | no |  |
| `title` | `text` | no | `''::text` |
| `season` | `integer` | yes |  |
| `episode` | `integer` | yes |  |
| `watched_at` | `bigint` | no | `0` |
| `created_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `watched_item_events_operation_check`: `CHECK ((operation = ANY (ARRAY['upsert'::text, 'delete'::text])))`
- Check `watched_item_events_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `watched_item_events_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `watched_item_events_pkey`: `PRIMARY KEY (event_id)`

**Indexes**

- `INDEX idx_watched_item_events_owner_profile_event ON btree (user_id, profile_id, event_id)`

### `public.watched_items`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `content_id` | `text` | no |  |
| `content_type` | `text` | no |  |
| `title` | `text` | no | `''::text` |
| `season` | `integer` | yes |  |
| `episode` | `integer` | yes |  |
| `watched_at` | `bigint` | no |  |
| `created_at` | `timestamp with time zone` | yes | `now()` |
| `profile_id` | `integer` | no | `1` |

**Constraints**

- Check `watched_items_profile_id_range`: `CHECK (((profile_id >= 1) AND (profile_id <= 6))) NOT VALID`
- Foreign key `watched_items_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `watched_items_pkey`: `PRIMARY KEY (id)`

**Indexes**

- `UNIQUE INDEX idx_watched_items_unique ON btree (user_id, content_id, COALESCE(season, '-1'::integer), COALESCE(episode, '-1'::integer), profile_id)`
- `INDEX idx_watched_items_user_id ON btree (user_id)`
- `INDEX idx_watched_items_user_profile_watched_at ON btree (user_id, profile_id, watched_at DESC)`

**Policies**

- `Users can manage own watched items`: all for `public`, using `(( SELECT uid() AS uid) = user_id)`, check `(( SELECT uid() AS uid) = user_id)`

### `public.xtream_accounts`

RLS: **on**

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` |
| `user_id` | `uuid` | no |  |
| `profile_id` | `integer` | no |  |
| `base_url` | `text` | no |  |
| `username` | `text` | no | `''::text` |
| `password` | `text` | no | `''::text` |
| `name` | `text` | yes |  |
| `enabled` | `boolean` | no | `true` |
| `sort_order` | `integer` | no | `0` |
| `created_at` | `timestamp with time zone` | no | `now()` |
| `updated_at` | `timestamp with time zone` | no | `now()` |

**Constraints**

- Check `xtream_accounts_profile_id_check`: `CHECK (((profile_id >= 1) AND (profile_id <= 6)))`
- Foreign key `xtream_accounts_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Primary key `xtream_accounts_pkey`: `PRIMARY KEY (id)`
- Unique `xtream_accounts_user_profile_key`: `UNIQUE (user_id, profile_id, base_url, username)`

**Indexes**

- `INDEX idx_xtream_accounts_profile ON btree (user_id, profile_id, sort_order)`

**Policies**

- `xtream_accounts_owner_read`: select for `authenticated`, using `(user_id = get_sync_owner())`

## Functions

**Access** says who may call the function over the API: `anon` (anyone, signed in or not), `auth` (signed-in users), or `internal` (neither; used by other functions, triggers, or the server). **Definer** marks `SECURITY DEFINER` functions, which run with the owner's rights.

### Public (anon) RPCs (13)

| Function | Arguments | Returns | Definer | Volatility |
| --- | --- | --- | --- | --- |
| `public.create_iptv_pairing` | `p_code text, p_code_hash text` | `TABLE(code text, expires_at text, poll_interval_seconds integer)` | yes | volatile |
| `public.device_redeem_setup` | `p_code text, p_claim_hash text` | `jsonb` | yes | volatile |
| `public.get_app_announcements` | `p_platform text` | `TABLE(id text, title text, body text, cta_label text, cta_url text, kind text, starts_at timestamp with time zone)` | yes | volatile |
| `public.get_avatar_catalog` | none | `SETOF avatar_catalog` | yes | stable |
| `public.health_ping` | none | `boolean` | yes | volatile |
| `public.poll_iptv_pairing` | `p_code text, p_code_hash text` | `TABLE(status text, payload jsonb, expires_at text, poll_interval_seconds integer)` | yes | volatile |
| `public.poll_tv_login_session` | `p_code text, p_device_nonce text` | `TABLE(status text, expires_at timestamp with time zone, poll_interval_seconds integer)` | yes | volatile |
| `public.preview_setup` | `p_code text` | `jsonb` | yes | volatile |
| `public.start_device_login_session` | `p_device_nonce text, p_redirect_base_url text, p_device_name text, p_device_type text` | `TABLE(device_code text, user_code text, verification_uri text, verification_uri_complete text, expires_at timestamp with time zone, poll_interval_seconds integer)` | yes | volatile |
| `public.start_tv_login_session` | `p_device_nonce text, p_redirect_base_url text, p_device_name text` | `TABLE(code text, web_url text, expires_at timestamp with time zone, poll_interval_seconds integer)` | yes | volatile |
| `public.sync_code_features_enabled` | none | `boolean` | yes | stable |
| `public.watch_party_enabled` | none | `boolean` | yes | stable |
| `public.watch_party_preview` | `p_code text` | `jsonb` | yes | stable |

### Signed-in (authenticated) RPCs (123)

| Function | Arguments | Returns | Definer | Volatility |
| --- | --- | --- | --- | --- |
| `public.approve_device_login_session` | `p_user_code text` | `TABLE(success boolean, message text, device_name text, device_type text)` | yes | volatile |
| `public.approve_tv_login_session` | `p_code text` | `TABLE(success boolean, message text)` | yes | volatile |
| `public.can_access_user_data` | `p_user_id uuid` | `boolean` | yes | stable |
| `public.claim_device_setup` | `p_claim_token text, p_profile_index integer, p_skip_addons boolean` | `jsonb` | yes | volatile |
| `public.claim_sync_code` | `p_code text, p_pin text, p_device_name text` | `TABLE(result_owner_id uuid, success boolean, message text)` | yes | volatile |
| `public.clear_profile_pin` | `p_profile_id integer, p_current_pin text` | `void` | yes | volatile |
| `public.clear_profile_pin_with_account_password` | `p_account_password text, p_profile_id integer` | `void` | yes | volatile |
| `public.clear_tracker_tokens` | `p_profile_id integer, p_tracker text` | `void` | yes | volatile |
| `public.detach_managed_playlist` | `p_profile_id integer, p_playlist_key text` | `jsonb` | yes | volatile |
| `public.device_preference_write` | `p_setup text, p_generation bigint, p_binding text, p_mutation text, p_profile integer, p_source text, p_enabled boolean, p_expected_revision bigint` | `jsonb` | yes | volatile |
| `public.device_preferences_read` | `p_setup text, p_cursor bigint, p_limit integer, p_until bigint` | `jsonb` | yes | volatile |
| `public.device_setup_create` | `p_setup text, p_label text, p_platform text, p_binding text, p_copy_from text` | `jsonb` | yes | volatile |
| `public.device_setup_restore` | `p_setup text, p_expected_generation bigint, p_binding text` | `jsonb` | yes | volatile |
| `public.device_setups_list` | none | `TABLE(id uuid, label text, platform text, generation bigint, revision bigint, last_used_at text)` | yes | stable |
| `public.device_sources_list` | `p_profile integer` | `TABLE(source_id uuid, kind text, source_ref text, name text, account_enabled boolean, storage_profile integer)` | yes | volatile |
| `public.generate_sync_code` | `p_pin text` | `TABLE(code text)` | yes | volatile |
| `public.get_device_login_session` | `p_user_code text` | `TABLE(success boolean, message text, user_code text, device_name text, device_type text, expires_at timestamp with time zone)` | yes | volatile |
| `public.get_managed_playlists` | `p_profile_id integer` | `TABLE(playlist_key text, provider_name text, service_name text, support jsonb)` | yes | volatile |
| `public.get_profile_tracker_settings` | `p_profile_id integer` | `SETOF profile_tracker_settings` | yes | volatile |
| `public.get_service_credentials` | `p_profile_id integer` | `TABLE(kind text, provider text, account text, verified_at timestamp with time zone, updated_at timestamp with time zone)` | yes | volatile |
| `public.get_sync_code` | `p_pin text` | `TABLE(code text)` | yes | volatile |
| `public.get_sync_overview` | none | `jsonb` | yes | volatile |
| `public.get_sync_owner` | none | `uuid` | yes | stable |
| `public.get_tracker_tokens` | `p_profile_id integer` | `SETOF user_tracker_tokens` | yes | volatile |
| `public.list_my_sessions` | none | `TABLE(session_id uuid, created_at timestamp with time zone, last_active_at timestamp with time zone, client_name text, client_version text, platform text, device_name text, user_agent text, is_current boolean)` | yes | stable |
| `public.poll_tracker_tv_login_session` | `p_tracker text, p_code text, p_device_nonce text` | `TABLE(status text, access_token text, refresh_token text, expires_in integer, user_id text, username text, poll_interval_seconds integer)` | yes | volatile |
| `public.record_activity_event` | `p_event_type text, p_status text, p_profile_id integer, p_platform text, p_app_version text, p_device_id text, p_device_name text, p_entity_type text, p_entity_key text, p_action text, p_duration_ms integer, p_item_count integer, p_error_code text, p_error_message text, p_correlation_id uuid, p_metadata jsonb` | `uuid` | yes | volatile |
| `public.redeem_setup` | `p_code text, p_profile_index integer, p_skip_addons boolean` | `jsonb` | yes | volatile |
| `public.register_current_device` | `p_installation_id text, p_client_name text, p_client_version text, p_platform text, p_device_name text` | `boolean` | yes | volatile |
| `public.register_current_session` | `p_client_name text, p_client_version text, p_platform text, p_device_name text` | `boolean` | yes | volatile |
| `public.report_device` | `p_client_id text, p_device_name text, p_platform text` | `void` | yes | volatile |
| `public.revoke_my_session` | `p_session_id uuid` | `boolean` | yes | volatile |
| `public.set_profile_pin` | `p_profile_id integer, p_pin text, p_current_pin text` | `void` | yes | volatile |
| `public.start_tracker_tv_login_session` | `p_tracker text, p_device_nonce text, p_redirect_base_url text` | `TABLE(code text, web_url text, expires_at timestamp with time zone, poll_interval_seconds integer)` | yes | volatile |
| `public.submit_iptv_pairing` | `p_code text, p_playlist jsonb` | `jsonb` | yes | volatile |
| `public.sync_clone_profile` | `p_source_profile_id integer, p_target_profile_id integer, p_copy_library boolean, p_copy_progress boolean, p_copy_watched boolean, p_copy_collections boolean, p_copy_addons boolean, p_copy_plugins boolean, p_origin_client_id text` | `jsonb` | yes | volatile |
| `public.sync_code_claim` | `p_code text, p_pin text, p_device_name text` | `TABLE(result_owner_id uuid, success boolean, message text)` | yes | volatile |
| `public.sync_code_generate` | `p_pin text` | `TABLE(code text)` | yes | volatile |
| `public.sync_copy_profile_setup` | `p_source_profile_id integer, p_target_profile_id integer, p_copy_tv boolean, p_copy_mobile boolean, p_copy_desktop boolean, p_copy_provider_credentials boolean, p_replace_provider_credentials boolean, p_origin_client_id text` | `TABLE(source_profile_id integer, target_profile_id integer, tv_status text, provider_credentials_status text)` | yes | volatile |
| `public.sync_delete_iptv_overlay` | `p_profile_id integer, p_keys jsonb, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_delete_library_items` | `p_keys jsonb, p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_delete_profile_data` | `p_profile_id integer` | `void` | yes | volatile |
| `public.sync_delete_profile_data` | `p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_delete_provider_credentials` | `p_profile_id integer, p_provider text, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_delete_watch_progress` | `p_keys jsonb, p_profile_id integer` | `void` | yes | volatile |
| `public.sync_delete_watch_progress` | `p_keys jsonb, p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_delete_watch_progress` | `p_progress_key text, p_profile_id integer` | `void` | yes | volatile |
| `public.sync_delete_watched_items` | `p_keys jsonb, p_profile_id integer` | `void` | yes | volatile |
| `public.sync_delete_watched_items` | `p_keys jsonb, p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_export_account_backup` | none | `jsonb` | yes | volatile |
| `public.sync_get_library_delta_cursor` | `p_profile_id integer` | `bigint` | yes | volatile |
| `public.sync_get_surface_versions` | `p_profile_id integer` | `TABLE(profile_id integer, surface text, version bigint)` | yes | volatile |
| `public.sync_get_watch_progress_delta_cursor` | `p_profile_id integer` | `bigint` | yes | volatile |
| `public.sync_get_watched_items_delta_cursor` | `p_profile_id integer` | `bigint` | yes | volatile |
| `public.sync_patch_profile` | `p_profile_id integer, p_name text, p_avatar_color_hex text, p_uses_primary_addons boolean, p_uses_primary_plugins boolean, p_avatar_url text, p_avatar_url_provided boolean, p_avatar_id text, p_avatar_id_provided boolean, p_profile_background_id text, p_profile_background_id_provided boolean, p_profile_background_url text, p_profile_background_url_provided boolean` | `TABLE(id uuid, user_id uuid, profile_index integer, name text, avatar_color_hex text, uses_primary_addons boolean, uses_primary_plugins boolean, avatar_id text, avatar_url text, profile_background_id text, profile_background_url text, created_at timestamp with time zone, updated_at timestamp with time zone)` | yes | volatile |
| `public.sync_pull_collections` | `p_profile_id integer` | `TABLE(profile_id integer, collections_json jsonb, updated_at timestamp with time zone)` | yes | volatile |
| `public.sync_pull_home_catalog_settings` | `p_profile_id integer` | `SETOF home_catalog_settings` | yes | volatile |
| `public.sync_pull_home_catalog_settings` | `p_profile_id integer, p_platform text` | `SETOF home_catalog_settings` | yes | volatile |
| `public.sync_pull_iptv_overlay_delta` | `p_profile_id integer, p_since_event_id bigint, p_limit integer` | `TABLE(event_id bigint, operation text, kind text, okey text, playlist_id text, value jsonb, updated_at bigint)` | yes | volatile |
| `public.sync_pull_iptv_playlists_v2` | `p_profile_id integer` | `jsonb` | yes | volatile |
| `public.sync_pull_library` | `p_profile_id integer, p_limit integer, p_offset integer` | `SETOF library_items` | yes | volatile |
| `public.sync_pull_library_delta` | `p_profile_id integer, p_since_event_id bigint, p_limit integer` | `TABLE(event_id bigint, operation text, content_id text, content_type text, name text, poster text, poster_shape text, background text, description text, release_info text, imdb_rating real, genres text[], addon_base_url text, added_at bigint, logo text)` | yes | volatile |
| `public.sync_pull_media_servers` | `p_profile_id integer` | `TABLE(servers_json jsonb, updated_at timestamp with time zone)` | yes | volatile |
| `public.sync_pull_profile_locks` | none | `TABLE(profile_index integer, pin_enabled boolean, pin_locked_until timestamp with time zone)` | yes | volatile |
| `public.sync_pull_profile_settings_blob` | `p_profile_id integer` | `TABLE(profile_id integer, settings_json jsonb, updated_at timestamp with time zone)` | yes | volatile |
| `public.sync_pull_profile_settings_blob` | `p_profile_id integer, p_platform text` | `TABLE(profile_id integer, settings_json jsonb, updated_at timestamp with time zone)` | yes | volatile |
| `public.sync_pull_profiles` | none | `TABLE(id uuid, user_id uuid, profile_index integer, name text, avatar_color_hex text, uses_primary_addons boolean, uses_primary_plugins boolean, avatar_id text, avatar_url text, pin_enabled boolean, pin_locked_until timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone)` | yes | volatile |
| `public.sync_pull_provider_credentials` | `p_profile_id integer` | `TABLE(provider text, credential_json jsonb, updated_at timestamp with time zone)` | yes | volatile |
| `public.sync_pull_watch_progress` | `p_profile_id integer, p_since_last_watched bigint, p_limit integer` | `SETOF watch_progress` | yes | volatile |
| `public.sync_pull_watch_progress_delta` | `p_profile_id integer, p_since_event_id bigint, p_limit integer` | `TABLE(event_id bigint, operation text, progress_key text, content_id text, content_type text, video_id text, season integer, episode integer, "position" bigint, duration bigint, last_watched bigint)` | yes | volatile |
| `public.sync_pull_watched_items` | `p_profile_id integer, p_page integer, p_page_size integer` | `SETOF watched_items` | yes | volatile |
| `public.sync_pull_watched_items_delta` | `p_profile_id integer, p_since_event_id bigint, p_limit integer` | `TABLE(event_id bigint, operation text, content_id text, content_type text, title text, season integer, episode integer, watched_at bigint)` | yes | volatile |
| `public.sync_push_addons` | `p_addons jsonb, p_profile_id integer` | `void` | yes | volatile |
| `public.sync_push_addons` | `p_addons jsonb, p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_collections` | `p_profile_id integer, p_collections_json jsonb` | `void` | yes | volatile |
| `public.sync_push_collections` | `p_profile_id integer, p_collections_json jsonb, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_home_catalog_settings` | `p_profile_id integer, p_settings_json jsonb` | `void` | yes | volatile |
| `public.sync_push_home_catalog_settings` | `p_profile_id integer, p_settings_json jsonb, p_platform text` | `void` | yes | volatile |
| `public.sync_push_home_catalog_settings` | `p_profile_id integer, p_settings_json jsonb, p_platform text, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_iptv_overlay` | `p_profile_id integer, p_items jsonb, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_iptv_playlists` | `p_profile_id integer, p_playlists jsonb, p_source_types jsonb, p_only_if_empty boolean` | `void` | yes | volatile |
| `public.sync_push_iptv_playlists_v2` | `p_profile_id integer, p_expected_revision bigint, p_playlists jsonb, p_source_types jsonb, p_delete_all boolean, p_mutation_id text, p_expected_generation bigint` | `jsonb` | yes | volatile |
| `public.sync_push_library` | `p_items jsonb, p_profile_id integer` | `void` | yes | volatile |
| `public.sync_push_library` | `p_items jsonb, p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_library_items` | `p_items jsonb, p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_media_servers` | `p_profile_id integer, p_servers jsonb, p_origin_client_id text` | `timestamp with time zone` | yes | volatile |
| `public.sync_push_plugins` | `p_plugins jsonb, p_profile_id integer` | `void` | yes | volatile |
| `public.sync_push_plugins` | `p_plugins jsonb, p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_profile_settings_blob` | `p_profile_id integer, p_settings_json jsonb` | `void` | yes | volatile |
| `public.sync_push_profile_settings_blob` | `p_profile_id integer, p_settings_json jsonb, p_platform text` | `void` | yes | volatile |
| `public.sync_push_profile_settings_blob` | `p_profile_id integer, p_settings_json jsonb, p_platform text, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_profile_settings_blob_guarded` | `p_profile_id integer, p_settings_json jsonb, p_platform text, p_expected_updated_at timestamp with time zone` | `timestamp with time zone` | yes | volatile |
| `public.sync_push_profiles` | `p_profiles jsonb` | `void` | yes | volatile |
| `public.sync_push_profiles` | `p_profiles jsonb, p_client_max_profiles integer` | `void` | yes | volatile |
| `public.sync_push_profiles` | `p_profiles jsonb, p_client_max_profiles integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_provider_credentials` | `p_profile_id integer, p_credentials jsonb, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_radar` | `p_profile_id integer, p_follows jsonb, p_prefs jsonb, p_teams jsonb` | `void` | yes | volatile |
| `public.sync_push_watch_progress` | `p_entries jsonb, p_profile_id integer` | `void` | yes | volatile |
| `public.sync_push_watch_progress` | `p_entries jsonb, p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_watched_items` | `p_items jsonb, p_profile_id integer` | `void` | yes | volatile |
| `public.sync_push_watched_items` | `p_items jsonb, p_profile_id integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_push_xtream_accounts` | `p_profile_id integer, p_accounts jsonb` | `void` | yes | volatile |
| `public.sync_restore_account_backup` | `p_backup jsonb, p_mode text` | `jsonb` | yes | volatile |
| `public.sync_seed_provider_credentials` | `p_profile_id integer, p_credentials jsonb, p_origin_client_id text` | `void` | yes | volatile |
| `public.sync_swap_profile_index` | `p_a integer, p_b integer, p_origin_client_id text` | `void` | yes | volatile |
| `public.unlink_device` | `p_client_id text` | `boolean` | yes | volatile |
| `public.unlink_device` | `p_device_user_id uuid` | `boolean` | yes | volatile |
| `public.upsert_profile_tracker_settings` | `p_profile_id integer, p_tracker text, p_enabled_statuses text[], p_row_order text[], p_send_progress boolean` | `void` | yes | volatile |
| `public.upsert_tracker_tokens` | `p_profile_id integer, p_tracker text, p_access_token text, p_refresh_token text, p_expires_in_seconds integer, p_tracker_user_id text, p_username text` | `void` | yes | volatile |
| `public.verify_profile_pin` | `p_profile_id integer, p_pin text` | `TABLE(unlocked boolean, retry_after_seconds integer)` | yes | volatile |
| `public.watch_party_clock` | none | `bigint` | yes | volatile |
| `public.watch_party_create` | `p_device_id text, p_display_name text, p_avatar_url text, p_avatar_color text, p_media jsonb, p_playback jsonb, p_profile_index integer` | `jsonb` | yes | volatile |
| `public.watch_party_end` | `p_party_id uuid, p_device_id text` | `jsonb` | yes | volatile |
| `public.watch_party_heartbeat` | `p_party_id uuid, p_device_id text` | `jsonb` | yes | volatile |
| `public.watch_party_join` | `p_code text, p_device_id text, p_display_name text, p_avatar_url text, p_avatar_color text, p_profile_index integer` | `jsonb` | yes | volatile |
| `public.watch_party_leave` | `p_party_id uuid, p_device_id text` | `jsonb` | yes | volatile |
| `public.watch_party_link_profile` | `p_device_id text, p_profile_index integer, p_member_id uuid` | `jsonb` | yes | volatile |
| `public.watch_party_list_messages` | `p_party_id uuid, p_device_id text, p_after bigint` | `jsonb` | yes | volatile |
| `public.watch_party_remove_member` | `p_party_id uuid, p_device_id text, p_member_id uuid` | `jsonb` | yes | volatile |
| `public.watch_party_send_message` | `p_party_id uuid, p_device_id text, p_body text, p_client_id text` | `jsonb` | yes | volatile |
| `public.watch_party_set_host_only` | `p_party_id uuid, p_device_id text, p_host_only boolean` | `jsonb` | yes | volatile |
| `public.watch_party_topic_member` | `p_topic text` | `boolean` | yes | stable |
| `public.watch_party_update` | `p_party_id uuid, p_device_id text, p_media jsonb, p_playback jsonb` | `jsonb` | yes | volatile |

### Internal functions (47)

| Function | Arguments | Returns | Definer | Volatility |
| --- | --- | --- | --- | --- |
| `public.assert_device_login_code_attempt_allowed` | `p_user_id uuid` | `void` | yes | volatile |
| `public.cleanup_anonymous_users` | none | `integer` | yes | volatile |
| `public.cleanup_profile_scoped_data_on_delete` | none | `trigger` | yes | volatile |
| `public.consume_tv_login_session` | `p_code text, p_device_nonce text` | `TABLE(approved_user_id uuid)` | yes | volatile |
| `public.delete_profile_scoped_data` | `p_user_id uuid, p_profile_id integer` | `void` | yes | volatile |
| `public.device_setup_owned` | `p_setup text` | `device_setups` | yes | stable |
| `public.device_setup_require` | `p_setup text, p_binding text, p_generation bigint` | `device_setups` | yes | volatile |
| `public.device_setup_revision` | `p_setup uuid` | `bigint` | yes | stable |
| `public.device_sources_register` | `p_owner uuid, p_profile integer` | `void` | yes | volatile |
| `public.emit_sync_invalidation` | `p_user_id uuid, p_profile_id integer, p_surface text, p_metadata jsonb` | `void` | yes | volatile |
| `public.expire_old_tv_login_sessions` | none | `void` |  | volatile |
| `public.fix_watch_progress_key` | none | `trigger` |  | volatile |
| `public.handle_new_profile_default_addons` | none | `trigger` | yes | volatile |
| `public.handle_new_user_default_addons` | none | `trigger` | yes | volatile |
| `public.iptv_apply_playlists` | `p_user_id uuid, p_profile_id integer, p_playlists jsonb, p_source_types text[], p_delete_all boolean` | `void` | yes | volatile |
| `public.iptv_install_setup_payload` | `p_user_id uuid, p_profile_id integer, p_provider_name text, p_service_name text, p_support jsonb, p_playlists jsonb, p_addons jsonb, p_skip_addons boolean` | `jsonb` | yes | volatile |
| `public.iptv_setup_code_require` | `p_code text, p_for_update boolean` | `jsonb` | yes | volatile |
| `public.iptv_setup_normalize_code` | `p_code text` | `text` |  | immutable |
| `public.iptv_setup_package_payload` | `p_package_id uuid` | `jsonb` | yes | stable |
| `public.iptv_setup_playlist_verdict` | `p_item jsonb` | `TABLE(action text, reason text)` |  | immutable |
| `public.iptv_setup_url_is_safe` | `p_url text` | `boolean` |  | immutable |
| `public.iptv_sync_state_for` | `p_user_id uuid, p_profile_id integer` | `TABLE(revision bigint, generation bigint)` | yes | volatile |
| `public.normalize_device_login_user_code` | `p_code text` | `text` |  | immutable |
| `public.normalize_tv_profile_settings_colors` | none | `trigger` |  | volatile |
| `public.normalize_tv_subtitle_colors` | `p_settings jsonb` | `jsonb` |  | immutable |
| `public.notify_profile_settings_change` | none | `trigger` | yes | volatile |
| `public.notify_provider_credentials_change` | none | `trigger` | yes | volatile |
| `public.nuvio_default_catalog_url` | none | `text` | yes | stable |
| `public.prune_blank_provider_credential` | none | `trigger` | yes | volatile |
| `public.random_device_login_user_code` | none | `text` |  | volatile |
| `public.random_tv_login_code` | none | `text` |  | volatile |
| `public.record_library_item_delta_event` | none | `trigger` | yes | volatile |
| `public.record_watch_progress_delta_event` | none | `trigger` | yes | volatile |
| `public.set_updated_at` | none | `trigger` |  | volatile |
| `public.sync_current_origin_client_id` | none | `text` |  | stable |
| `public.sync_effective_owner` | `p_user_id uuid` | `uuid` | yes | stable |
| `public.sync_normalize_media_server` | `p_server jsonb` | `jsonb` |  | immutable |
| `public.sync_normalize_non_tracker_provider_credential` | `p_provider text, p_credential_json jsonb` | `jsonb` |  | immutable |
| `public.sync_set_origin_client_id` | `p_origin_client_id text` | `void` | yes | volatile |
| `public.watch_party_active_member` | `p_party_id uuid, p_device_id text` | `SETOF watch_party_members` | yes | stable |
| `public.watch_party_clean_avatar` | `p_url text` | `text` |  | immutable |
| `public.watch_party_clean_color` | `p_color text` | `text` |  | immutable |
| `public.watch_party_clean_name` | `p_name text` | `text` |  | immutable |
| `public.watch_party_error` | `p_code text` | `jsonb` | yes | volatile |
| `public.watch_party_max_members` | none | `integer` | yes | stable |
| `public.watch_party_snapshot` | `p_party_id uuid, p_member_id uuid` | `jsonb` | yes | volatile |
| `public.watch_party_sweep` | `p_party_id uuid` | `void` | yes | volatile |

## Hub objects in Supabase schemas

### Triggers on Supabase tables

- `auth.users` → `on_auth_user_created_addons`: `handle_new_user_default_addons()`

### Storage buckets

| Bucket | Public | Size limit | Allowed types |
| --- | --- | --- | --- |
| `avatars` | yes | 5242880 | image/png, image/jpeg, image/webp |
| `covers` | yes | 5242880 | any |

### Policies on Supabase tables

- `storage.objects` / `Public avatar read access`: select for `public`, using `(bucket_id = 'avatars'::text)`

### Realtime publication

- `public.sync_invalidations` in publication `supabase_realtime`

### Sequences

- `public.library_item_events_event_id_seq`
- `public.watched_item_events_event_id_seq`
- `public.watch_progress_events_event_id_seq`
- `public.device_login_code_attempts_id_seq`
- `public.sync_invalidations_id_seq`
- `public.iptv_overlay_events_event_id_seq`
- `public.watch_party_messages_id_seq`
- `public.device_setup_preferences_id_seq`
