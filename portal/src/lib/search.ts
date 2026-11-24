import type { PushLibraryItem, SearchHit, SearchMediaType } from '@/api/types'

/**
 * Client-side view of a search response.
 *
 * The hub does the network work and the merging; these helpers only decide how a
 * hit is identified and how it becomes a library row. Kept pure so the table and
 * the tests agree.
 */

/** Stable identity for a hit: TMDB first, because TMDB and MDBList share that id. */
export function searchHitKey(hit: SearchHit): string {
  if (hit.tmdb_id) return `tmdb:${hit.tmdb_id}`
  if (hit.imdb_id) return `imdb:${hit.imdb_id}`
  return `${hit.source}:${hit.source_id}`
}

/**
 * Merge provider results into one list. Adds a `sources` list so the UI can show
 * which providers agreed on a title, and fills display gaps across duplicates.
 */
export interface MergedSearchHit extends SearchHit {
  sources: string[]
}

export function mergeSearchHits(hits: SearchHit[]): MergedSearchHit[] {
  const merged = new Map<string, MergedSearchHit>()

  for (const hit of hits) {
    const key = searchHitKey(hit)
    const existing = merged.get(key)
    if (!existing) {
      merged.set(key, { ...hit, sources: [hit.source] })
      continue
    }
    if (!existing.sources.includes(hit.source)) existing.sources.push(hit.source)
    existing.imdb_id = existing.imdb_id ?? hit.imdb_id
    existing.tmdb_id = existing.tmdb_id ?? hit.tmdb_id
    existing.poster = existing.poster ?? hit.poster
    existing.background = existing.background ?? hit.background
    existing.overview = existing.overview ?? hit.overview
    existing.rating = existing.rating ?? hit.rating
    existing.year = existing.year ?? hit.year
  }

  return [...merged.values()].sort((a, b) => {
    if (Boolean(a.poster) !== Boolean(b.poster)) return a.poster ? -1 : 1
    return (b.rating ?? 0) - (a.rating ?? 0)
  })
}

export interface ResolvedIds {
  imdb_id?: string | null
  tmdb_id?: number | null
}

/**
 * The `content_id` a library row should carry.
 *
 * The native clients key their library and watch progress on IMDb ids, so an
 * IMDb id always wins. A title TMDB has no IMDb entry for falls back to its TMDB
 * id, which the schema already accepts (`tmdb:` prefix), and anime trackers keep
 * their own namespace.
 */
export function hitContentId(hit: SearchHit, resolved?: ResolvedIds | null): string {
  const imdb = resolved?.imdb_id ?? hit.imdb_id
  if (imdb && /^tt\d+$/.test(imdb)) return imdb

  const tmdbId = resolved?.tmdb_id ?? hit.tmdb_id
  if (tmdbId) return `tmdb:${tmdbId}`

  if (hit.source === 'kitsu') return `kitsu:${hit.source_id}`
  if (hit.source === 'anilist') return `anilist:${hit.source_id}`
  return hit.source_id
}

function normalizedType(hit: SearchHit): SearchMediaType {
  return hit.content_type === 'movie' ? 'movie' : 'series'
}

/** A search hit as the jsonb `sync_push_library_items` expects. */
export function toLibraryItem(
  hit: SearchHit,
  resolved?: ResolvedIds | null,
  now: number = Date.now(),
): PushLibraryItem {
  return {
    content_id: hitContentId(hit, resolved),
    content_type: normalizedType(hit),
    name: hit.title,
    poster: hit.poster,
    poster_shape: 'POSTER',
    background: hit.background,
    description: hit.overview,
    release_info: hit.year,
    imdb_rating: hit.rating,
    genres: [],
    addon_base_url: null,
    added_at: now,
  }
}
