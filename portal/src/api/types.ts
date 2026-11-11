export interface Profile {
  id: string
  user_id: string
  profile_index: number
  name: string
  avatar_color_hex: string
  uses_primary_addons: boolean
  uses_primary_plugins: boolean
  avatar_id: string | null
  avatar_url: string | null
  pin_enabled: boolean
  pin_locked_until: string | null
  created_at: string
  updated_at: string
}

export interface SyncOverview {
  addons: Record<string, number>
  plugins: Record<string, number>
  library_items: Record<string, number>
  watch_progress: Record<string, number>
  watched_items: Record<string, number>
  profiles: Record<string, { name: string; color: string }>
}

export interface LibraryItem {
  id: string
  content_id: string
  content_type: string
  name: string
  poster: string | null
  poster_shape: string
  background: string | null
  description: string | null
  release_info: string | null
  imdb_rating: number | null
  genres: string[]
  addon_base_url: string | null
  added_at: number
  profile_id: number
}

export interface WatchProgressRow {
  id: string
  content_id: string
  content_type: string
  video_id: string
  season: number | null
  episode: number | null
  position: number
  duration: number
  last_watched: number
  progress_key: string
  profile_id: number
}

export interface WatchedItem {
  id: string
  content_id: string
  content_type: string
  title: string
  season: number | null
  episode: number | null
  watched_at: number
  profile_id: number
}

export interface CollectionRow {
  profile_id: number
  collections_json: Collection[]
  updated_at: string
}

export interface Collection {
  id: string
  name: string
  [key: string]: unknown
}

export interface AddonRow {
  id: string
  url: string
  name: string | null
  enabled: boolean
  sort_order: number
  profile_id: number
}

export interface PluginRow extends AddonRow {
  repo_type: string | null
}

export interface SessionRow {
  session_id: string
  created_at: string
  last_active_at: string
  client_name: string | null
  client_version: string | null
  platform: string | null
  device_name: string | null
  user_agent: string | null
  is_current: boolean
}

export interface SettingsBlob {
  profile_id: number
  settings_json: Record<string, unknown>
  updated_at: string
}

export interface IptvPlaylist {
  id?: string
  playlist_key: string
  name: string | null
  source_type: 'xtream' | 'm3u_url' | 'm3u_file' | 'stalker'
  enabled: boolean
  sort_order: number
  base_url: string | null
  username: string | null
  password?: string | null
  epg_url: string | null
  url: string | null
  file_name: string | null
  portal_url: string | null
  mac_address: string | null
  dns_provider: string
  auto_refresh_hours: number
  content_types: string[]
  category_selections: unknown
  user_agent: string | null
  backup_urls: string[]
  profile_id: number
  stalker_username?: string | null
  stalker_password?: string | null
  serial_number?: string | null
  device_id?: string | null
  send_device_id?: boolean
  device_id2?: string | null
  signature?: string | null
  stb_model?: string | null
  hw_version?: string | null
}

export interface IptvState {
  revision: number
  generation: number
  playlists: IptvPlaylist[]
}

export interface IptvPushResult {
  status: 'ok' | 'conflict' | 'stale_generation' | 'rejected'
  revision?: number
  deduped?: boolean
  current_revision?: number
  current_rows?: IptvPlaylist[]
  message?: string
}

export interface RadarFollow {
  league_id: string
  sport: string
  name: string | null
  badge: string | null
  custom: boolean
  sort_order: number
}

export interface Announcement {
  id: string
  title: string
  body: string
  cta_label: string | null
  cta_url: string | null
  kind: string | null
  starts_at: string
}

export interface PartyMedia {
  type: string
  meta_id: string
  meta_type: string
  video_id?: string | null
  season?: number | null
  episode?: number | null
  title?: string
  episode_title?: string | null
  description?: string | null
  poster?: string | null
  background?: string | null
  logo?: string | null
}

export interface PartyMember {
  id: string
  display_name: string
  avatar_url?: string | null
  avatar_color?: string | null
}

export interface PartyPlayback {
  seq: number
  member_id?: string | null
  paused: boolean
  position_ms: number
  rate: number
  at: number
  media_key?: string | null
  waiting?: boolean
}

export interface PartyInfo {
  id: string
  code: string
  host_member_id: string | null
  host_only: boolean
  max_members: number
  media: PartyMedia
  playback?: PartyPlayback | null
}

export interface PartySnapshot {
  party?: PartyInfo | null
  members: PartyMember[]
  member_id?: string | null
  server_time_ms?: number | null
  error?: string | null
  ok?: boolean | null
}

export interface PartyPreview {
  media?: PartyMedia | null
  host?: PartyMember | null
  members: number
  max_members: number
  error?: string | null
}

export interface PartyMessage {
  id: number
  member_id: string
  name: string
  avatar_url?: string | null
  avatar_color?: string | null
  body: string
  client_id?: string | null
  sent_at: number
  mine: boolean
}

export interface PartySendResult {
  message?: PartyMessage | null
  error?: string | null
}

export interface PartyHistory {
  messages: PartyMessage[]
  error?: string | null
}

export interface LinkedDeviceRow {
  id: string
  owner_id: string
  device_user_id: string
  device_name: string | null
  platform: string | null
  linked_at: string
}
