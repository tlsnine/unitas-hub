/** Artwork the portal can render for a title it only knows by id. */
export interface TitleArtwork {
  name: string | null
  poster: string | null
  background: string | null
  logo: string | null
}

/** A Stremio addon's URL without `manifest.json`, so `/meta/...` can be appended. */
export function addonBase(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const path = parsed.pathname.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '')
    return `${parsed.origin}${path}`
  } catch {
    return null
  }
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function httpUrl(value: unknown): string | null {
  const raw = text(value)
  if (!raw) return null
  try {
    const url = new URL(raw)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/**
 * A catalog addon's `/meta` answer, reduced to what the portal renders. Returns
 * null when the addon knows the id but carries nothing displayable, so the
 * caller can move on to the next addon instead of caching a blank.
 */
export function artworkFromMeta(meta: unknown): TitleArtwork | null {
  if (!meta || typeof meta !== 'object') return null
  const record = meta as Record<string, unknown>
  const artwork: TitleArtwork = {
    name: text(record.name),
    poster: httpUrl(record.poster),
    background: httpUrl(record.background) ?? httpUrl(record.backdrop),
    logo: httpUrl(record.logo),
  }
  return artwork.name || artwork.poster || artwork.background || artwork.logo ? artwork : null
}
