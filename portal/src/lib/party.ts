import { safeRandomUUID } from '@/lib/uuid'

/**
 * Watch party helpers shared by the portal page and its tests.
 *
 * The party code alphabet and length mirror the clients (and the server): six
 * characters, no 0/O/1/I so a code read aloud or typed on a remote cannot be
 * turned into a different one.
 */
export const PARTY_CODE_LENGTH = 6
export const PARTY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function normalizePartyCode(input: string): string {
  return input
    .toUpperCase()
    .split('')
    .filter((char) => PARTY_CODE_ALPHABET.includes(char))
    .join('')
    .slice(0, PARTY_CODE_LENGTH)
}

export function isCompletePartyCode(input: string): boolean {
  return normalizePartyCode(input).length === PARTY_CODE_LENGTH
}

/** `ABC 123` while typing and in the UI, the bare code on the wire. */
export function formatPartyCode(input: string): string {
  const code = normalizePartyCode(input)
  return code.length === PARTY_CODE_LENGTH ? `${code.slice(0, 3)} ${code.slice(3)}` : code
}

/**
 * The stable device id a portal seat is keyed by. It is this browser's identity
 * for party purposes only: the server matches a seat by device AND account, so
 * a guessed id is useless.
 */
const DEVICE_KEY = 'unitas.portal.device'

export function portalDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_KEY)
    if (existing && /^[A-Za-z0-9_-]{16,128}$/.test(existing)) return existing
    const created = safeRandomUUID()
    window.localStorage.setItem(DEVICE_KEY, created)
    return created
  } catch {
    // Private mode with storage disabled: a per-session id still works.
    return safeRandomUUID()
  }
}

/** What the server's in-band party codes mean to a person. */
export function partyErrorText(code: string | null | undefined): string {
  switch (code) {
    case 'sign_in_required':
      return 'Sign in to join a watch party.'
    case 'party_not_found':
      return 'No party uses that code. Check it with whoever invited you.'
    case 'party_ended':
      return 'That party has ended.'
    case 'party_full':
      return 'That party is full.'
    case 'removed':
      return 'The host removed this device from the party.'
    case 'not_member':
      return 'This device is no longer in that party.'
    case 'not_host':
      return 'Only the host can do that.'
    case 'rate_limited':
      return 'Too many messages. Wait a few seconds.'
    case 'invalid_body':
      return 'A message needs 1 to 500 characters.'
    case 'invalid_media':
      return 'That title cannot be shared with a party.'
    case 'cannot_remove_host':
      return 'The host cannot be removed.'
    case 'unavailable':
      return 'Watch parties are turned off on this server.'
    default:
      return code ? `Watch party error: ${code}` : 'Something went wrong.'
  }
}

/** The line under the poster: `Title`, or `Title · S1E2 Episode name`. */
export function partyMediaTitle(media: {
  title?: string | null
  season?: number | null
  episode?: number | null
  episode_title?: string | null
} | null | undefined): string {
  if (!media) return 'Unknown title'
  const parts = [media.title?.trim() || 'Untitled']
  if (media.season != null && media.episode != null) {
    parts.push(`S${media.season}E${media.episode}`)
  }
  if (media.episode_title?.trim()) parts.push(media.episode_title.trim())
  return parts.join(' · ')
}

/** A library row as the party media object the clients and the server expect. */
export function partyMediaFromLibrary(item: {
  content_id: string
  content_type: string
  name: string
  poster?: string | null
  background?: string | null
  description?: string | null
}): Record<string, unknown> {
  return {
    type: item.content_type,
    meta_id: item.content_id,
    meta_type: item.content_type,
    title: item.name,
    poster: item.poster ?? null,
    background: item.background ?? null,
    description: item.description ?? null,
  }
}

export function formatSentAt(sentAtMs: number): string {
  if (!Number.isFinite(sentAtMs) || sentAtMs <= 0) return ''
  return new Date(sentAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
