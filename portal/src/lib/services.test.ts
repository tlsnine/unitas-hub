import { describe, expect, it } from 'vitest'
import {
  OAUTH_SERVICES,
  SERVICES,
  TRACKER_SERVICES,
  credentialJson,
  serviceDefinition,
  serviceName,
  trackerName,
} from '@/lib/services'

// The hub's allowlist in sync_normalize_non_tracker_provider_credential.
const HUB_PROVIDERS = [
  'debrid:torbox',
  'debrid:premiumize',
  'debrid:realdebrid',
  'tmdb',
  'mdblist',
  'animeskip',
  'introdb',
]

describe('service catalog', () => {
  it('covers every provider the hub accepts', () => {
    expect(SERVICES.map((service) => service.id).sort()).toEqual([...HUB_PROVIDERS].sort())
  })

  it('uses the hub field per provider', () => {
    expect(serviceDefinition('animeskip')?.field).toBe('client_id')
    expect(serviceDefinition('mdblist')?.field).toBe('api_key')
    expect(credentialJson('client_id', '  abc  ')).toEqual({ client_id: 'abc' })
    expect(credentialJson('api_key', ' key ')).toEqual({ api_key: 'key' })
  })

  it('keeps an unknown provider readable instead of inventing a service', () => {
    expect(serviceDefinition('trakt')).toBeUndefined()
    expect(serviceName('trakt')).toBe('trakt')
  })

  it('lists OAuth and tracker names without credential fields', () => {
    expect(OAUTH_SERVICES.map((service) => service.id)).toEqual(['trakt', 'simkl'])
    expect(TRACKER_SERVICES.map((tracker) => tracker.id)).toEqual(['mal', 'anilist', 'kitsu'])
    expect(trackerName('mal')).toBe('MyAnimeList')
    expect(trackerName('unknown')).toBe('unknown')
  })
})
