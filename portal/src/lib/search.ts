import type { PushLibraryItem, SearchHit, SearchMediaType } from '@/api/types'

const IMDB_TITLE_LINK = /(?:^|[./])imdb\.com\/title\/(tt\d{5,})/i
const IMDB_ID = /^tt\d{5,}$/i

/**
 * Turn a pasted IMDb title link into the id the providers understand.
 *
 * The search box accepts both an id and a full link such as
 * https://www.imdb.com/title/tt1877830/?ref_=fn_t_1. Only a real IMDb
 * `/title/` link or a bare id is rewritten; ordinary title text is untouched.
 */
export function normalizeSearchQuery(input: string): string {
  const trimmed = input.trim()
  const link = trimmed.match(IMDB_TITLE_LINK)
  if (link?.[1]) return link[1].toLowerCase()
  if (IMDB_ID.test(trimmed)) return trimmed.toLowerCase()
  // Preserve ordinary typing exactly, including a trailing space. Trimming here
  // would make it impossible to type a multi-word title without pasting it.
  return input
}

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
  // Indexed by every id a hit carries, so two hits merge when they agree on
  // *either* id. That matters because the same title arrives with different id
  // sets: TMDB search returns a TMDB id, MDBList search returns both, and
  // MDBList's by-id lookup returns only an IMDb id.
  const byKey = new Map<string, MergedSearchHit>()

  const index = (hit: MergedSearchHit) => {
    if (hit.tmdb_id) byKey.set(`tmdb:${hit.tmdb_id}`, hit)
    if (hit.imdb_id) byKey.set(`imdb:${hit.imdb_id}`, hit)
    if (!hit.tmdb_id && !hit.imdb_id) byKey.set(`${hit.source}:${hit.source_id}`, hit)
  }

  for (const hit of hits) {
    const keys: string[] = []
    if (hit.tmdb_id) keys.push(`tmdb:${hit.tmdb_id}`)
    if (hit.imdb_id) keys.push(`imdb:${hit.imdb_id}`)
    if (keys.length === 0) keys.push(`${hit.source}:${hit.source_id}`)

    let target: MergedSearchHit | undefined
    for (const key of keys) {
      const found = byKey.get(key)
      if (found) {
        target = found
        break
      }
    }

    if (!target) {
      const created: MergedSearchHit = { ...hit, sources: [hit.source] }
      index(created)
      continue
    }

    if (!target.sources.includes(hit.source)) target.sources.push(hit.source)
    target.imdb_id = target.imdb_id ?? hit.imdb_id
    target.tmdb_id = target.tmdb_id ?? hit.tmdb_id
    target.poster = target.poster ?? hit.poster
    target.background = target.background ?? hit.background
    target.overview = target.overview ?? hit.overview
    target.rating = target.rating ?? hit.rating
    target.year = target.year ?? hit.year
    // The merge may have supplied an id this row did not have: index it so a
    // later hit that only knows that id still finds this row.
    index(target)
  }

  return [...new Set(byKey.values())].sort((a, b) => {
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
