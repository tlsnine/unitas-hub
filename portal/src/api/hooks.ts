import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteById, rpc, selectRows } from '@/api/client'
import { getSupabase } from '@/lib/supabase'
import type {
  AddonRow,
  Announcement,
  CollectionRow,
  IptvPlaylist,
  IptvPushResult,
  IptvState,
  LibraryItem,
  LinkedDeviceRow,
  PartyHistory,
  PartySendResult,
  PartySnapshot,
  PluginRow,
  Profile,
  RadarFollow,
  SessionRow,
  SettingsBlob,
  SyncOverview,
  WatchedItem,
  WatchProgressRow,
} from '@/api/types'

export const queryKeys = {
  profiles: ['profiles'] as const,
  overview: (profileId?: number) => ['overview', profileId] as const,
  watchProgress: (profileId: number) => ['watch-progress', profileId] as const,
  watched: (profileId: number) => ['watched', profileId] as const,
  library: (profileId: number) => ['library', profileId] as const,
  collections: (profileId: number) => ['collections', profileId] as const,
  addons: (profileId: number) => ['addons', profileId] as const,
  plugins: (profileId: number) => ['plugins', profileId] as const,
  sessions: ['sessions'] as const,
  linkedDevices: ['linked-devices'] as const,
  settings: (profileId: number, platform: string) => ['settings', profileId, platform] as const,
  iptv: (profileId: number) => ['iptv', profileId] as const,
  radar: (profileId: number) => ['radar', profileId] as const,
  party: (partyId: string, deviceId: string) => ['party', partyId, deviceId] as const,
  partyMessages: (partyId: string, deviceId: string) =>
    ['party-messages', partyId, deviceId] as const,
}

export function useProfiles(enabled = true) {
  return useQuery({
    queryKey: queryKeys.profiles,
    queryFn: () => rpc<Profile[]>('sync_pull_profiles'),
    enabled,
  })
}

export function useSyncOverview(profileId?: number) {
  return useQuery({
    queryKey: queryKeys.overview(profileId),
    queryFn: () => rpc<SyncOverview>('get_sync_overview'),
  })
}

export function useWatchProgress(profileId: number) {
  return useQuery({
    queryKey: queryKeys.watchProgress(profileId),
    queryFn: () =>
      rpc<WatchProgressRow[]>('sync_pull_watch_progress', {
        p_profile_id: profileId,
        p_since_last_watched: null,
        p_limit: 500,
      }),
  })
}

export function useWatched(profileId: number) {
  return useQuery({
    queryKey: queryKeys.watched(profileId),
    queryFn: () =>
      rpc<WatchedItem[]>('sync_pull_watched_items', {
        p_profile_id: profileId,
        p_page: 1,
        p_page_size: 1000,
      }),
  })
}

export function useLibrary(profileId: number) {
  return useQuery({
    queryKey: queryKeys.library(profileId),
    queryFn: () =>
      rpc<LibraryItem[]>('sync_pull_library', {
        p_profile_id: profileId,
        p_limit: 500,
        p_offset: 0,
      }),
  })
}

export function useCollections(profileId: number) {
  return useQuery({
    queryKey: queryKeys.collections(profileId),
    queryFn: () => rpc<CollectionRow[]>('sync_pull_collections', { p_profile_id: profileId }),
  })
}

export function useAddons(profileId: number) {
  return useQuery({
    queryKey: queryKeys.addons(profileId),
    queryFn: () => selectRows<AddonRow>('addons', profileId),
  })
}

export function usePlugins(profileId: number) {
  return useQuery({
    queryKey: queryKeys.plugins(profileId),
    queryFn: () => selectRows<PluginRow>('plugins', profileId, 'sort_order'),
  })
}

export function useSessions() {
  return useQuery({
    queryKey: queryKeys.sessions,
    queryFn: () => rpc<SessionRow[]>('list_my_sessions'),
  })
}

export function useSettings(profileId: number, platform: string) {
  return useQuery({
    queryKey: queryKeys.settings(profileId, platform),
    queryFn: () =>
      rpc<SettingsBlob[]>('sync_pull_profile_settings_blob', {
        p_profile_id: profileId,
        p_platform: platform,
      }),
  })
}

export function useIptvPlaylists(profileId: number) {
  return useQuery({
    queryKey: queryKeys.iptv(profileId),
    queryFn: () =>
      rpc<IptvState>('sync_pull_iptv_playlists_v2', {
        p_profile_id: profileId,
      }),
  })
}

function iptvPayload(row: IptvPlaylist) {
  return {
    playlist_key: row.playlist_key,
    source_type: row.source_type,
    name: row.name,
    enabled: row.enabled,
    sort_order: row.sort_order,
    base_url: row.base_url,
    username: row.username,
    password: row.password,
    epg_url: row.epg_url,
    dns_provider: row.dns_provider,
    auto_refresh_hours: row.auto_refresh_hours,
    content_types: row.content_types,
    category_selections: row.category_selections,
    url: row.url,
    user_agent: row.user_agent,
    file_name: row.file_name,
    portal_url: row.portal_url,
    mac_address: row.mac_address,
    stalker_username: row.stalker_username,
    stalker_password: row.stalker_password,
    serial_number: row.serial_number,
    device_id: row.device_id,
    send_device_id: row.send_device_id,
    device_id2: row.device_id2,
    signature: row.signature,
    stb_model: row.stb_model,
    hw_version: row.hw_version,
    backup_urls: row.backup_urls,
  }
}

export function usePushIptvPlaylists(profileId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { state: IptvState; playlists: IptvPlaylist[]; deleteAll?: boolean }) =>
      rpc<IptvPushResult>('sync_push_iptv_playlists_v2', {
        p_profile_id: profileId,
        p_expected_revision: input.state.revision,
        p_playlists: input.playlists.map(iptvPayload),
        p_source_types: ['xtream', 'm3u_url', 'm3u_file', 'stalker'],
        p_delete_all: input.deleteAll ?? false,
        p_mutation_id: crypto.randomUUID(),
        p_expected_generation: input.state.generation,
      }),
    onSuccess: (result) => {
      if (result.status === 'ok' || result.status === 'conflict') {
        void client.invalidateQueries({ queryKey: queryKeys.iptv(profileId) })
        void client.invalidateQueries({ queryKey: queryKeys.overview(profileId) })
      }
    },
  })
}

export function useRadar(profileId: number) {
  return useQuery({
    queryKey: queryKeys.radar(profileId),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from('radar_follows')
        .select('*')
        .eq('profile_id', profileId)
        .order('sort_order', { ascending: true })
      if (error) throw error
      return (data ?? []) as RadarFollow[]
    },
  })
}

export function useAnnouncements() {
  return useQuery({
    queryKey: ['announcements'],
    queryFn: () => rpc<Announcement[]>('get_app_announcements', { p_platform: 'web' }),
    staleTime: 5 * 60_000,
  })
}

export function useDeleteAddon(profileId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteById('addons', id),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.addons(profileId) }),
  })
}

export function useDeletePlugin(profileId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteById('plugins', id),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.plugins(profileId) }),
  })
}

/**
 * Keeps this browser's seat alive and returns the party snapshot. The server
 * sweeps a seat that has not been seen for ten minutes, so a slower poll is
 * still safe; 20s keeps members and the title fresh without hammering it.
 */
export function usePartySnapshot(partyId: string | null, deviceId: string) {
  return useQuery({
    queryKey: queryKeys.party(partyId ?? '', deviceId),
    queryFn: () =>
      rpc<PartySnapshot>('watch_party_heartbeat', {
        p_party_id: partyId,
        p_device_id: deviceId,
      }),
    enabled: Boolean(partyId),
    refetchInterval: 20_000,
    staleTime: 5_000,
  })
}

/**
 * Chat history, polled. The party channel is a fast path the portal does not
 * subscribe to, so the stored messages are the source of truth here.
 */
export function usePartyMessages(partyId: string | null, deviceId: string) {
  return useQuery({
    queryKey: queryKeys.partyMessages(partyId ?? '', deviceId),
    queryFn: () =>
      rpc<PartyHistory>('watch_party_list_messages', {
        p_party_id: partyId,
        p_device_id: deviceId,
      }),
    enabled: Boolean(partyId),
    refetchInterval: 4_000,
    staleTime: 1_000,
  })
}

export function useSendPartyMessage(partyId: string, deviceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: string) =>
      rpc<PartySendResult>('watch_party_send_message', {
        p_party_id: partyId,
        p_device_id: deviceId,
        p_body: body,
        p_client_id: crypto.randomUUID().replace(/-/g, '').slice(0, 20),
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: queryKeys.partyMessages(partyId, deviceId) }),
  })
}

/**
 * Devices that use this account's data through a sync code (the TV "Sync
 * Code" flow). Read straight from the table: the 018 policy lets an account
 * see its own links and a linked device see its own row.
 */
export function useLinkedDevices() {
  return useQuery({
    queryKey: queryKeys.linkedDevices,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from('linked_devices')
        .select('*')
        .order('linked_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as LinkedDeviceRow[]
    },
  })
}
