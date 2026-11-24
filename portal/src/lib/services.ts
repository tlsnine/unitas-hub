/**
 * Third-party services the hub can hold credentials for. The provider ids and
 * field names are the hub's own allowlist
 * (`sync_normalize_non_tracker_provider_credential`), and `support` is what the
 * clients actually read today (verified against the TV, desktop, and mobile
 * sync services).
 */
export type CredentialField = 'api_key' | 'client_id'

export interface ServiceDefinition {
  id: string
  name: string
  category: 'debrid' | 'metadata' | 'ratings' | 'anime' | 'skip'
  field: CredentialField
  fieldLabel: string
  description: string
  support: string
  docsUrl?: string
}

export const SERVICES: ServiceDefinition[] = [
  {
    id: 'debrid:torbox',
    name: 'TorBox',
    category: 'debrid',
    field: 'api_key',
    fieldLabel: 'API key',
    description: 'Torrent caching, instant availability, and cloud downloads.',
    support: 'TV, desktop, and mobile',
    docsUrl: 'https://torbox.app/settings',
  },
  {
    id: 'debrid:premiumize',
    name: 'Premiumize',
    category: 'debrid',
    field: 'api_key',
    fieldLabel: 'API key',
    description: 'Cached torrents and cloud library.',
    support: 'TV, desktop, and mobile',
    docsUrl: 'https://www.premiumize.me/account',
  },
  {
    id: 'debrid:realdebrid',
    name: 'Real-Debrid',
    category: 'debrid',
    field: 'api_key',
    fieldLabel: 'API token',
    description: 'Unrestricted links and cached torrents.',
    support: 'TV, desktop, and mobile',
    docsUrl: 'https://real-debrid.com/apitoken',
  },
  {
    id: 'tmdb',
    name: 'TMDB',
    category: 'metadata',
    field: 'api_key',
    fieldLabel: 'API key (v3)',
    description: 'Artwork, cast, collections, and episode metadata. Also powers Explore search.',
    support: 'Portal, desktop, and mobile. The TV ships its own key and has no field for this.',
    docsUrl: 'https://www.themoviedb.org/settings/api',
  },
  {
    id: 'mdblist',
    name: 'MDBList',
    category: 'ratings',
    field: 'api_key',
    fieldLabel: 'API key',
    description: 'Ratings from IMDb, Trakt, Letterboxd, RT, and Metacritic. Explore searches titles; IMDb-id lookup needs TMDB.',
    support: 'TV, desktop, and mobile',
    docsUrl: 'https://mdblist.com/preferences/',
  },
  {
    id: 'animeskip',
    name: 'AnimeSkip',
    category: 'anime',
    field: 'client_id',
    fieldLabel: 'Client ID',
    description: 'Anime intro and outro skip data.',
    support: 'TV, desktop, and mobile',
    docsUrl: 'https://anime-skip.com/',
  },
  {
    id: 'introdb',
    name: 'IntroDB',
    category: 'skip',
    field: 'api_key',
    fieldLabel: 'API key',
    description: 'Intro and credits markers for movies and series.',
    support: 'Desktop and mobile. The TV asks IntroDB without a user key.',
    docsUrl: 'https://introdb.app/',
  },
]

/** Services the apps connect to with OAuth; the hub never stores their tokens. */
export const OAUTH_SERVICES = [
  { id: 'trakt', name: 'Trakt', note: 'Connected in the app; tokens stay on the device.' },
  { id: 'simkl', name: 'Simkl', note: 'Connected in the app; tokens stay on the device.' },
]

/** OAuth token slots the hub does support for some clients. */
export const TRACKER_SERVICES = [
  { id: 'mal', name: 'MyAnimeList' },
  { id: 'anilist', name: 'AniList' },
  { id: 'kitsu', name: 'Kitsu' },
]

export function serviceDefinition(provider: string): ServiceDefinition | undefined {
  return SERVICES.find((service) => service.id === provider)
}

export function credentialJson(field: CredentialField, value: string): Record<string, string> {
  return { [field]: value.trim() }
}

export function serviceName(provider: string): string {
  return serviceDefinition(provider)?.name ?? provider
}

export function trackerName(id: string): string {
  return TRACKER_SERVICES.find((tracker) => tracker.id === id)?.name ?? id
}
