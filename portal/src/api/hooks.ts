import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteById, invokeFunction, rpc, selectRows } from '@/api/client'
import { runtimeConfig } from '@/config/runtime'
import { addonBase, artworkFromMeta, type TitleArtwork } from '@/lib/addonArtwork'
import { addonManifestUrl, parseManifestCatalogs } from '@/lib/homeCatalogs'
import { getSupabase } from '@/lib/supabase'
import { safeRandomUUID } from '@/lib/uuid'
import type {
  AddonCatalogDescriptor,
  AddonRow,
  Announcement,
  AvatarCatalogRow,
  CollectionRow,
  HomeCatalogSettingsRow,
  ContentMetaRequest,
  ContentMetaResponse,
  IptvPlaylist,
  IptvPushResult,
  IptvState,
  LibraryDeleteKey,
  LibraryItem,
  LinkedDeviceRow,
  PartyHistory,
  PartySendResult,
  PartySnapshot,
  PluginRow,
  Profile,
  PushLibraryItem,
  RadarCatalog,
  RadarFixture,
  RadarFollow,
  RadarLeague,
  RadarTeam,
  RadarTeamFollow,
  RadarPrefs,
  SearchHit,
  SearchMediaType,
  SearchProviderId,
  SearchResponse,
  SessionRow,
  ServiceCredentialRow,
  SettingsBlob,
  SyncOverview,
  WatchedDeleteKey,
  WatchedItem,
  WatchProgressRow,
} from '@/api/types'

/**
 * Fetch windows. Each is a *page*, not the account: a longer list is reported as
 * truncated and gets a control that reaches the rest (ADR-0011).
 */
export const LIBRARY_PAGE_SIZE = 500
export const WATCHED_PAGE_SIZE = 1000
export const WATCH_PROGRESS_LIMIT = 500

export const queryKeys = {
  profiles: ['profiles'] as const,
  avatarCatalog: ['avatar-catalog'] as const,
  homeCatalogSettings: (profileId: number) => ['home-catalog-settings', profileId] as const,
  addonManifests: (profileId: number, key: string) =>
    ['addon-manifests', profileId, key] as const,
  overview: (profileId?: number) => ['overview', profileId] as const,
  watchProgress: (profileId: number) => ['watch-progress', profileId] as const,
  watched: (profileId: number, pageSize = WATCHED_PAGE_SIZE) => ['watched', profileId, pageSize] as const,
  library: (profileId: number, limit = LIBRARY_PAGE_SIZE) => ['library', profileId, limit] as const,
  contentMeta: (profileId: number, key: string) => ['content-meta', profileId, key] as const,
  contentSearch: (profileId: number, key: string) => ['content-search', profileId, key] as const,
  discover: (profileId: number, key: string) => ['content-discover', profileId, key] as const,
  serviceCredentials: (profileId: number) => ['service-credentials', profileId] as const,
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

/**
 * The server's preset avatar catalog (`get_avatar_catalog`). The APK refreshes
 * this every 15 minutes, so the portal holds it for the same window.
 */
export function useAvatarCatalog() {
  return useQuery({
    queryKey: queryKeys.avatarCatalog,
    queryFn: () => rpc<AvatarCatalogRow[]>('get_avatar_catalog'),
    staleTime: 15 * 60 * 1000,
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
        p_limit: WATCH_PROGRESS_LIMIT,
      }),
  })
}

export function useWatched(profileId: number, pageSize = WATCHED_PAGE_SIZE) {
  return useQuery({
    queryKey: queryKeys.watched(profileId, pageSize),
    queryFn: () =>
      rpc<WatchedItem[]>('sync_pull_watched_items', {
        p_profile_id: profileId,
        p_page: 1,
        p_page_size: pageSize,
      }),
  })
}

export function useLibrary(profileId: number, limit = LIBRARY_PAGE_SIZE) {
  return useQuery({
    queryKey: queryKeys.library(profileId, limit),
    queryFn: () =>
      rpc<LibraryItem[]>('sync_pull_library', {
        p_profile_id: profileId,
        p_limit: limit,
        p_offset: 0,
      }),
  })
}

export function useDeleteLibraryItems(profileId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (keys: LibraryDeleteKey[]) =>
      rpc<void>('sync_delete_library_items', {
        p_keys: keys,
        p_profile_id: profileId,
        p_origin_client_id: 'unitas-portal',
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['library', profileId] })
      void client.invalidateQueries({ queryKey: queryKeys.overview(profileId) })
    },
  })
}

export function useAddLibraryItems(profileId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (items: PushLibraryItem[]) =>
      rpc<void>('sync_push_library_items', {
        p_items: items,
        p_profile_id: profileId,
        p_origin_client_id: 'unitas-portal',
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['library', profileId] })
      void client.invalidateQueries({ queryKey: queryKeys.overview(profileId) })
    },
  })
}

export function useDeleteWatchedItems(profileId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (keys: WatchedDeleteKey[]) =>
      rpc<void>('sync_delete_watched_items', {
        p_keys: keys,
        p_profile_id: profileId,
        p_origin_client_id: 'unitas-portal',
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['watched', profileId] })
      void client.invalidateQueries({ queryKey: queryKeys.overview(profileId) })
    },
  })
}

export function useDeleteWatchProgress(profileId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (keys: string[]) =>
      rpc<void>('sync_delete_watch_progress', {
        p_keys: keys,
        p_profile_id: profileId,
        p_origin_client_id: 'unitas-portal',
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.watchProgress(profileId) })
      void client.invalidateQueries({ queryKey: queryKeys.overview(profileId) })
    },
  })
}

/**
 * Artwork resolved without the hub, for deployments where `content-meta` is
 * older than the portal. The hub function is the normal path; this only runs
 * for the ids it could not fill in, and only against the account's own addons.
 */
export function useAddonArtwork(
  profileId: number,
  requests: ContentMetaRequest[],
  bases: string[],
) {
  const requestKey = requests
    .map((request) => `${request.content_type}:${request.content_id}`)
    .join(',')
  const baseKey = bases.join(',')

  return useQuery({
    queryKey: ['addon-artwork', profileId, requestKey, baseKey],
    enabled: requests.length > 0 && bases.length > 0,
    staleTime: 6 * 60 * 60 * 1000,
    queryFn: async () => {
      const artwork: Record<string, TitleArtwork> = {}
      for (const request of requests) {
        const key = `${request.content_type}:${request.content_id}`
        for (const base of bases.slice(0, 5)) {
          try {
            const response = await fetch(
              `${base}/meta/${request.content_type}/${encodeURIComponent(request.content_id)}.json`,
              { signal: AbortSignal.timeout(6_000) },
            )
            if (!response.ok) continue
            const found = artworkFromMeta((await response.json())?.meta)
            if (found) {
              artwork[key] = found
              break
            }
          } catch {
            // Slow, offline, or simply does not carry this id: try the next addon.
          }
        }
      }
      return artwork
    },
  })
}

export function useContentMeta(profileId: number, items: ContentMetaRequest[]) {
  const requests = useMemo(() => {
    const seen = new Set<string>()
    const list: ContentMetaRequest[] = []
    for (const item of items) {
      if (item.content_type !== 'movie' && item.content_type !== 'series') continue
      const key = `${item.content_type}:${item.content_id}`
      if (seen.has(key)) continue
      seen.add(key)
      list.push({
        content_type: item.content_type,
        content_id: item.content_id,
        addon_base_url: item.addon_base_url,
      })
    }
    return list
  }, [items])

  const key = requests.map((request) => `${request.content_type}:${request.content_id}`).join(',')

  return useQuery({
    queryKey: queryKeys.contentMeta(profileId, key),
    enabled: requests.length > 0,
    staleTime: 6 * 60 * 60 * 1000,
    queryFn: async () => {
      const batches: (typeof requests)[] = []
      for (let index = 0; index < requests.length; index += 100) {
        batches.push(requests.slice(index, index + 100))
      }
      const items: ContentMetaResponse['items'] = {}
      let tmdb = false
      for (const batch of batches) {
        const { data, error } = await getSupabase().functions.invoke('content-meta', {
          body: { profile_id: profileId, items: batch },
        })
        if (error) throw error
        const response = data as ContentMetaResponse
        Object.assign(items, response.items)
        tmdb = tmdb || response.tmdb
      }
      return { ok: true, tmdb, items } satisfies ContentMetaResponse
    },
  })
}

/** Debounce an input value so a search fires on pause, not per keystroke. */
function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}

/**
 * Catalog search through the hub's content-search function.
 *
 * The hub decides which providers answer (the profile's populated credential
 * slots) and reports that back in `available`; `providers` here only narrows it.
 * The browser never holds a provider key.
 */
export function useContentSearch(
  profileId: number,
  options: { query: string; contentType: SearchMediaType; providers?: SearchProviderId[] },
) {
  const query = useDebounced(options.query.trim(), 450)
  const providers = options.providers ?? []
  const providerKey = [...providers].sort().join('+')

  return useQuery({
    queryKey: queryKeys.contentSearch(
      profileId,
      `${options.contentType}:${providerKey}:${query.toLowerCase()}`,
    ),
    enabled: query.length >= 2,
    // Short on purpose: an empty result is a result, and a stale empty answer after
    // the user fixes a typo or adds a key is worse than one extra round trip.
    staleTime: 60 * 1000,
    queryFn: async () =>
      invokeFunction<SearchResponse>('content-search', {
        profile_id: profileId,
        action: 'search',
        query,
        content_type: options.contentType,
        providers,
      }),
  })
}

/** Popular titles for an empty search box, optionally narrowed to a TMDB genre. */
export function useDiscover(
  profileId: number,
  options: { contentType: SearchMediaType; genre?: number | null },
) {
  return useQuery({
    queryKey: queryKeys.discover(profileId, `${options.contentType}:${options.genre ?? 0}`),
    staleTime: 10 * 60 * 1000,
    queryFn: async () =>
      invokeFunction<SearchResponse>('content-search', {
        profile_id: profileId,
        action: 'discover',
        content_type: options.contentType,
        genre: options.genre ?? null,
      }),
  })
}

/**
 * Resolve a hit's IMDb id before writing it to the library.
 *
 * Search results from TMDB carry only a TMDB id; the apps key their library and
 * watch progress on IMDb ids, so the add path resolves first and stores `tt…`
 * whenever TMDB knows one.
 */
export function useResolveSearchHit(profileId: number) {
  return useMutation({
    mutationFn: async (hit: SearchHit) => {
      const response = await invokeFunction<SearchResponse>('content-search', {
        profile_id: profileId,
        action: 'resolve',
        content_type: hit.content_type,
        tmdb_id: hit.tmdb_id,
        imdb_id: hit.imdb_id,
      })
      return { imdb_id: response.imdb_id ?? null, tmdb_id: response.tmdb_id ?? null }
    },
  })
}

/**
 * Posters for titles the hub only knows by id: the Watch progress and Watched
 * tables. The hub's content-meta is the normal source; when a deployment is
 * older than the portal (or the function is missing) it can answer without
 * artwork, so the account's own addons are the fallback. Sharing this keeps the
 * two tables on the same pipeline.
 */
export function useTitleArtwork(profileId: number, items: ContentMetaRequest[]) {
  const meta = useContentMeta(profileId, items)
  const addons = useAddons(profileId)

  const addonBases = useMemo(() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const addon of addons.data ?? []) {
      if (addon.enabled === false) continue
      const base = addonBase(addon.url)
      if (base && !seen.has(base)) {
        seen.add(base)
        list.push(base)
      }
    }
    return list
  }, [addons.data])

  const missing = useMemo(
    () =>
      meta.isPending
        ? []
        : items.filter(
            (item) => !meta.data?.items[`${item.content_type}:${item.content_id}`]?.poster,
          ),
    [meta.isPending, meta.data, items],
  )
  const artwork = useAddonArtwork(profileId, missing, addonBases)

  const titleOf = (contentType: string, contentId: string, fallback?: string | null): string => {
    const key = `${contentType}:${contentId}`
    return (
      fallback?.trim() ||
      meta.data?.items[key]?.name ||
      artwork.data?.[key]?.name ||
      contentId
    )
  }

  const posterOf = (
    contentType: string,
    contentId: string,
    fallback?: string | null,
  ): string | undefined => {
    const key = `${contentType}:${contentId}`
    return (
      fallback ||
      meta.data?.items[key]?.poster ||
      artwork.data?.[key]?.poster ||
      undefined
    )
  }

  return { meta, artwork, titleOf, posterOf }
}

export function useServiceCredentials(profileId: number) {
  return useQuery({
    queryKey: queryKeys.serviceCredentials(profileId),
    queryFn: () =>
      rpc<ServiceCredentialRow[]>('get_service_credentials', { p_profile_id: profileId }),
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

export interface AddonManifestIssue {
  addonId: string
  addonName: string
  url: string
  message: string
}

export interface AddonManifestResult {
  catalogs: AddonCatalogDescriptor[]
  errors: AddonManifestIssue[]
}

/**
 * Read installed addon manifests in the browser so the catalog layout editor can
 * offer catalogs the TV has not pushed yet. A single unreachable addon only
 * removes its own catalogs from the picker; saved rows stay editable.
 */
export function useAddonManifests(profileId: number, enabled = true) {
  const addons = useAddons(profileId)
  const enabledAddons = useMemo(
    () => (addons.data ?? []).filter((addon) => addon.enabled !== false),
    [addons.data],
  )
  const addonKey = enabledAddons
    .map((addon) => `${addon.id}:${addon.url}:${addon.name ?? ''}`)
    .join('|')

  return useQuery({
    queryKey: queryKeys.addonManifests(profileId, addonKey),
    enabled: enabled && addons.isSuccess && enabledAddons.length > 0,
    staleTime: 15 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<AddonManifestResult> => {
      const results = await Promise.all(
        enabledAddons.map(async (addon) => {
          const manifestUrl = addonManifestUrl(addon.url)
          if (!manifestUrl) {
            return {
              catalogs: [] as AddonCatalogDescriptor[],
              error: {
                addonId: addon.id,
                addonName: addon.name || addon.url,
                url: addon.url,
                message: 'Not a valid http(s) addon URL',
              } satisfies AddonManifestIssue,
            }
          }
          try {
            const response = await fetch(manifestUrl, {
              signal: AbortSignal.timeout(8_000),
            })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const manifest = (await response.json()) as unknown
            return {
              catalogs: parseManifestCatalogs(manifest, addon.name || ''),
              error: null,
            }
          } catch (error) {
            return {
              catalogs: [] as AddonCatalogDescriptor[],
              error: {
                addonId: addon.id,
                addonName: addon.name || addon.url,
                url: addon.url,
                message: error instanceof Error ? error.message : 'Could not load manifest',
              } satisfies AddonManifestIssue,
            }
          }
        }),
      )

      const seen = new Set<string>()
      const catalogs: AddonCatalogDescriptor[] = []
      for (const catalog of results.flatMap((result) => result.catalogs)) {
        const key = `${catalog.addonId}_${catalog.type}_${catalog.catalogId}`
        if (seen.has(key)) continue
        seen.add(key)
        catalogs.push(catalog)
      }
      return {
        catalogs,
        errors: results.flatMap((result) => (result.error ? [result.error] : [])),
      }
    },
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

/** The cross-platform home catalog row blob used by TV and desktop. */
export function useHomeCatalogSettings(profileId: number, enabled = true) {
  return useQuery({
    queryKey: queryKeys.homeCatalogSettings(profileId),
    enabled,
    queryFn: () =>
      rpc<HomeCatalogSettingsRow[]>('sync_pull_home_catalog_settings', {
        p_profile_id: profileId,
        p_platform: 'home_catalog_shared',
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
        p_mutation_id: safeRandomUUID(),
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

const radarFunctionUrl = (query: string) =>
  `${runtimeConfig.supabaseUrl}/functions/v1/radar-fixtures?${query}`

// radar-fixtures is public, but both gateways still require a credential:
// Kong key-auth on self-hosted and Caddy on the hosted LAN overlay. A raw fetch
// does not inherit the Supabase client's headers, so send the publishable key.
const radarFetch = (query: string) =>
  fetch(radarFunctionUrl(query), {
    headers: { apikey: runtimeConfig.supabaseAnonKey },
  })

export function useRadarTeams(profileId: number) {
  return useQuery({
    queryKey: [...queryKeys.radar(profileId), 'teams'],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from('radar_team_follows')
        .select('*')
        .eq('profile_id', profileId)
        .order('sort_order', { ascending: true })
      if (error) throw error
      return (data ?? []) as RadarTeamFollow[]
    },
  })
}

export function useRadarPrefs(profileId: number) {
  return useQuery({
    queryKey: [...queryKeys.radar(profileId), 'prefs'],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from('radar_prefs')
        .select('*')
        .eq('profile_id', profileId)
        .limit(1)
      if (error) throw error
      return ((data ?? [])[0] as RadarPrefs | undefined) ?? null
    },
  })
}

export function useRadarCatalog() {
  return useQuery({
    queryKey: ['radar-catalog'],
    staleTime: 24 * 60 * 60 * 1000,
    queryFn: async () => {
      const response = await radarFetch('catalog=1')
      if (!response.ok) throw new Error(`Radar catalog failed (HTTP ${response.status})`)
      const payload = await response.json()
      return payload.payload as RadarCatalog
    },
  })
}

export function useRadarLeagueSearch(text: string) {
  const query = text.trim()
  return useQuery({
    queryKey: ['radar-league-search', query],
    enabled: query.length >= 2,
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const response = await radarFetch(`league_search=${encodeURIComponent(query)}`)
      if (!response.ok) throw new Error(`League search failed (HTTP ${response.status})`)
      return ((await response.json()).leagues ?? []) as RadarLeague[]
    },
  })
}

export function useRadarTeamSearch(text: string) {
  const query = text.trim()
  return useQuery({
    queryKey: ['radar-team-search', query],
    enabled: query.length >= 2,
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const response = await radarFetch(`team_search=${encodeURIComponent(query)}`)
      if (!response.ok) throw new Error(`Team search failed (HTTP ${response.status})`)
      return ((await response.json()).teams ?? []) as RadarTeam[]
    },
  })
}

export interface RadarFixturesPayload {
  fixtures: Record<string, RadarFixture[]>
  teamFixtures: Record<string, RadarFixture[]>
}

export function useRadarFixtures(leagueIds: string[], teamIds: string[]) {
  const leagues = [...leagueIds].sort().join(',')
  const teams = [...teamIds].sort().join(',')
  return useQuery({
    queryKey: ['radar-fixtures', leagues, teams],
    enabled: Boolean(leagues || teams),
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const params = new URLSearchParams()
      if (leagues) params.set('league_ids', leagues)
      if (teams) params.set('team_ids', teams)
      const response = await radarFetch(params.toString())
      if (!response.ok) throw new Error(`Fixtures failed (HTTP ${response.status})`)
      const payload = await response.json()
      return {
        fixtures: payload.fixtures ?? {},
        teamFixtures: payload.teamFixtures ?? {},
      } as RadarFixturesPayload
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
        p_client_id: safeRandomUUID().replace(/-/g, '').slice(0, 20),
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
