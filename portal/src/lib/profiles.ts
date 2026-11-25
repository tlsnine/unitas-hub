import type { AvatarCatalogRow, Profile, ProfilePinVerifyResult } from '@/api/types'
import { errorText } from '@/lib/queryClient'

export const MAX_PROFILES = 6
export const PRIMARY_PROFILE_INDEX = 1

export type ProfileAvatarMode = 'initials' | 'preset' | 'custom'

export interface ProfileAvatarDraft {
  avatarId?: string | null
  avatarUrl?: string | null
}

export interface ProfilePushPayload {
  profile_index: number
  name: string
  avatar_color_hex: string
  uses_primary_addons: boolean
  uses_primary_plugins: boolean
  avatar_id?: string | null
  avatar_url?: string | null
}

/**
 * The next slot `sync_push_profiles` should fill. Index 1 is the anchor, so it
 * is only offered when the account has no primary yet; after that the lowest
 * free slot 2..6 wins (the APK does the same). `null` means the account is full.
 */
export function nextProfileIndex(
  profiles: ReadonlyArray<Pick<Profile, 'profile_index'>>,
): number | null {
  const used = new Set(profiles.map((profile) => profile.profile_index))
  if (!used.has(PRIMARY_PROFILE_INDEX)) return PRIMARY_PROFILE_INDEX
  for (let index = 2; index <= MAX_PROFILES; index += 1) {
    if (!used.has(index)) return index
  }
  return null
}

/**
 * Payload for a profile that already exists. A null avatar field is omitted on
 * purpose: `sync_push_profiles` treats a present `avatar_url` key as "clear the
 * custom avatar", so sending a stale null would wipe an avatar another device
 * set after this page loaded.
 */
export function existingProfilePushPayload(profile: Profile): ProfilePushPayload {
  const payload: ProfilePushPayload = {
    profile_index: profile.profile_index,
    name: profile.name,
    avatar_color_hex: profile.avatar_color_hex,
    uses_primary_addons: profile.uses_primary_addons,
    uses_primary_plugins: profile.uses_primary_plugins,
  }
  if (profile.avatar_id) payload.avatar_id = profile.avatar_id
  if (profile.avatar_url) payload.avatar_url = profile.avatar_url
  return payload
}

/** Payload for a new profile. Both avatar keys are sent so the insert is unambiguous. */
export function newProfilePushPayload(input: {
  profileIndex: number
  name: string
  avatarColorHex: string
  usesPrimaryAddons: boolean
  usesPrimaryPlugins: boolean
  avatarId?: string | null
  avatarUrl?: string | null
}): ProfilePushPayload {
  return {
    profile_index: input.profileIndex,
    name: input.name,
    avatar_color_hex: input.avatarColorHex,
    uses_primary_addons: input.profileIndex === PRIMARY_PROFILE_INDEX ? false : input.usesPrimaryAddons,
    uses_primary_plugins:
      input.profileIndex === PRIMARY_PROFILE_INDEX ? false : input.usesPrimaryPlugins,
    avatar_id: input.avatarId ?? null,
    avatar_url: input.avatarUrl ?? null,
  }
}

export function avatarStorageUrl(supabaseUrl: string, storagePath: string): string {
  if (/^https?:\/\//i.test(storagePath)) return storagePath
  const base = supabaseUrl.replace(/\/+$/, '')
  const path = storagePath.replace(/^\/+/, '')
  return `${base}/storage/v1/object/public/avatars/${path}`
}

/** The image a profile card should show: custom URL, then preset catalog image. */
export function avatarUrlFor(
  profile: ProfileAvatarDraft,
  catalog: ReadonlyArray<AvatarCatalogRow> | undefined,
  supabaseUrl: string,
): string | null {
  const custom = profile.avatarUrl?.trim()
  if (custom) return custom
  if (!profile.avatarId) return null
  const preset = catalog?.find((item) => item.id === profile.avatarId)
  if (!preset?.storage_path) return null
  return avatarStorageUrl(supabaseUrl, preset.storage_path)
}

/** Mirrors the server's own guard in sync_patch_profile. */
export function isValidAvatarUrl(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.length <= 2048 && /^https?:\/\/\S+$/i.test(trimmed)
}

export function isValidPin(value: string): boolean {
  return /^\d{4}$/.test(value)
}

export function isCurrentPinRequiredError(error: unknown): boolean {
  return errorText(error).toLowerCase().includes('current pin is required')
}

/**
 * `verify_profile_pin` RETURNS TABLE, so PostgREST hands back an array. The
 * clients decode the list and take the first row; the portal does the same.
 */
export function verifyResultFromRows(rows: unknown): ProfilePinVerifyResult {
  const first = Array.isArray(rows) ? rows[0] : rows
  if (!first || typeof first !== 'object') {
    return { unlocked: false, retry_after_seconds: null }
  }
  const record = first as Record<string, unknown>
  const retry = record.retry_after_seconds
  return {
    unlocked: record.unlocked === true,
    retry_after_seconds: typeof retry === 'number' ? retry : null,
  }
}

export function isProfileLocked(profile: Pick<Profile, 'pin_locked_until'>): boolean {
  if (!profile.pin_locked_until) return false
  const until = Date.parse(profile.pin_locked_until)
  return Number.isFinite(until) && until > Date.now()
}

const unlockStoragePrefix = 'unitas.portal.unlocked-profiles.'

function unlockStorageKey(userId: string): string {
  return `${unlockStoragePrefix}${userId}`
}

function readUnlockedProfiles(userId: string): Set<number> {
  if (typeof window === 'undefined' || !window.sessionStorage) return new Set()
  try {
    const raw = window.sessionStorage.getItem(unlockStorageKey(userId))
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((value): value is number => Number.isInteger(value)))
  } catch {
    return new Set()
  }
}

export function isProfileUnlocked(userId: string | null | undefined, profileIndex: number): boolean {
  if (!userId) return false
  return readUnlockedProfiles(userId).has(profileIndex)
}

export function markProfileUnlocked(userId: string, profileIndex: number): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return
  const unlocked = readUnlockedProfiles(userId)
  unlocked.add(profileIndex)
  window.sessionStorage.setItem(unlockStorageKey(userId), JSON.stringify([...unlocked]))
}

export function clearProfileUnlocks(userId: string): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return
  window.sessionStorage.removeItem(unlockStorageKey(userId))
}

/**
 * Follow a server-side index swap (promote to primary). Unlock state is keyed
 * by profile index, so it has to move with the profile rather than stay put.
 */
export function swapProfileUnlocks(userId: string, a: number, b: number): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return
  const unlocked = readUnlockedProfiles(userId)
  const aWasUnlocked = unlocked.has(a)
  const bWasUnlocked = unlocked.has(b)
  if (bWasUnlocked) unlocked.add(a)
  else unlocked.delete(a)
  if (aWasUnlocked) unlocked.add(b)
  else unlocked.delete(b)
  window.sessionStorage.setItem(unlockStorageKey(userId), JSON.stringify([...unlocked]))
}
