import { describe, expect, it } from 'vitest'
import type { AvatarCatalogRow, Profile } from '@/api/types'
import {
  avatarUrlFor,
  clearProfileUnlocks,
  existingProfilePushPayload,
  isCurrentPinRequiredError,
  isProfileUnlocked,
  isValidAvatarUrl,
  isValidPin,
  markProfileUnlocked,
  newProfilePushPayload,
  nextProfileIndex,
  swapProfileUnlocks,
  verifyResultFromRows,
} from '@/lib/profiles'

function profileFor(index: number): Profile {
  return {
    id: `profile-${index}`,
    user_id: 'user-1',
    profile_index: index,
    name: `Profile ${index}`,
    avatar_color_hex: '#1E88E5',
    uses_primary_addons: false,
    uses_primary_plugins: false,
    avatar_id: null,
    avatar_url: null,
    pin_enabled: false,
    pin_locked_until: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

const catalog: AvatarCatalogRow[] = [
  {
    id: 'avatar_neo',
    display_name: 'Neo',
    storage_path: 'avatar_neo.png',
    category: 'movie',
    sort_order: 1,
    is_active: true,
    bg_color: '#88F800',
    created_at: '2026-01-01T00:00:00Z',
  },
]

describe('nextProfileIndex', () => {
  it('creates the primary slot when the account has no profiles', () => {
    expect(nextProfileIndex([])).toBe(1)
  })

  it('reuses the lowest free slot above the primary', () => {
    expect(nextProfileIndex([{ profile_index: 1 }])).toBe(2)
    expect(nextProfileIndex([{ profile_index: 1 }, { profile_index: 2 }, { profile_index: 4 }])).toBe(3)
  })

  it('fills a missing primary before adding another profile', () => {
    expect(nextProfileIndex([{ profile_index: 2 }])).toBe(1)
  })

  it('returns null when all six slots are used', () => {
    const full = [1, 2, 3, 4, 5, 6].map((index) => ({ profile_index: index }))
    expect(nextProfileIndex(full)).toBeNull()
  })
})

describe('profile push payloads', () => {
  it('omits null avatar fields for existing profiles so a stale read cannot clear them', () => {
    const payload = existingProfilePushPayload(profileFor(2))
    expect(payload).not.toHaveProperty('avatar_id')
    expect(payload).not.toHaveProperty('avatar_url')
  })

  it('keeps populated avatar fields on existing profiles', () => {
    const payload = existingProfilePushPayload({
      ...profileFor(2),
      avatar_id: 'avatar_neo',
      avatar_url: 'https://example.com/avatar.png',
    })
    expect(payload.avatar_id).toBe('avatar_neo')
    expect(payload.avatar_url).toBe('https://example.com/avatar.png')
  })

  it('always sends both avatar keys for a new profile and forces primary flags off', () => {
    const payload = newProfilePushPayload({
      profileIndex: 1,
      name: 'Living room',
      avatarColorHex: '#123456',
      usesPrimaryAddons: true,
      usesPrimaryPlugins: true,
      avatarId: 'avatar_neo',
    })
    expect(payload).toMatchObject({
      profile_index: 1,
      uses_primary_addons: false,
      uses_primary_plugins: false,
      avatar_id: 'avatar_neo',
      avatar_url: null,
    })
  })
})

describe('avatar urls', () => {
  it('prefers a custom avatar url', () => {
    expect(
      avatarUrlFor(
        { avatarId: 'avatar_neo', avatarUrl: 'https://cdn.example.com/me.png' },
        catalog,
        'https://api.example.com',
      ),
    ).toBe('https://cdn.example.com/me.png')
  })

  it('resolves a preset through the public avatars bucket', () => {
    expect(
      avatarUrlFor({ avatarId: 'avatar_neo' }, catalog, 'https://api.example.com/'),
    ).toBe('https://api.example.com/storage/v1/object/public/avatars/avatar_neo.png')
  })

  it('keeps an absolute storage path and returns null without a choice', () => {
    expect(
      avatarUrlFor({ avatarId: 'external' }, [
        { ...catalog[0]!, id: 'external', storage_path: 'https://cdn.example.com/neo.png' },
      ], 'https://api.example.com'),
    ).toBe('https://cdn.example.com/neo.png')
    expect(avatarUrlFor({}, catalog, 'https://api.example.com')).toBeNull()
  })
})

describe('profile pin helpers', () => {
  it('accepts only four digits', () => {
    expect(isValidPin('1234')).toBe(true)
    expect(isValidPin('123')).toBe(false)
    expect(isValidPin('12a4')).toBe(false)
  })

  it('recognises the server current-pin error', () => {
    expect(
      isCurrentPinRequiredError({ message: 'Current PIN is required to change PIN' }),
    ).toBe(true)
    expect(isCurrentPinRequiredError(new Error('something else'))).toBe(false)
  })

  it('takes the first row of the verify table', () => {
    expect(verifyResultFromRows([{ unlocked: true, retry_after_seconds: 0 }])).toEqual({
      unlocked: true,
      retry_after_seconds: 0,
    })
    expect(verifyResultFromRows([])).toEqual({ unlocked: false, retry_after_seconds: null })
  })

  it('validates custom avatar urls the same way the server does', () => {
    expect(isValidAvatarUrl('https://example.com/a.png')).toBe(true)
    expect(isValidAvatarUrl('ftp://example.com/a.png')).toBe(false)
    expect(isValidAvatarUrl('not a url')).toBe(false)
  })

  it('tracks unlocked profiles per account for the browser session', () => {
    const values = new Map<string, string>()
    const sessionStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
      removeItem: (key: string) => {
        values.delete(key)
      },
    }
    Object.defineProperty(globalThis, 'window', {
      value: { sessionStorage },
      configurable: true,
    })
    try {
      expect(isProfileUnlocked('user-a', 2)).toBe(false)
      markProfileUnlocked('user-a', 2)
      expect(isProfileUnlocked('user-a', 2)).toBe(true)
      expect(isProfileUnlocked('user-b', 2)).toBe(false)
      swapProfileUnlocks('user-a', 1, 2)
      expect(isProfileUnlocked('user-a', 1)).toBe(true)
      expect(isProfileUnlocked('user-a', 2)).toBe(false)
      clearProfileUnlocks('user-a')
      expect(isProfileUnlocked('user-a', 1)).toBe(false)
    } finally {
      Reflect.deleteProperty(globalThis, 'window')
    }
  })
})
