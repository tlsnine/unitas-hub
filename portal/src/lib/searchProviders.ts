import type { SearchAvailability, SearchProviderId } from '@/api/types'

/**
 * How each searchable credential slot is presented.
 *
 * The set is fixed here for labels only — whether a source is actually offered is
 * decided by the hub, which reports it in every search response. A profile with
 * no TMDB key gets `available: false` rather than a chip that returns nothing.
 */
export interface SearchSourceDefinition {
  id: SearchProviderId
  label: string
  /** What this source is good for, shown as the chip tooltip. */
  note: string
}

export const SEARCH_SOURCES: SearchSourceDefinition[] = [
  { id: 'tmdb', label: 'TMDB', note: 'Catalog search, artwork, and episode lists.' },
  { id: 'mdblist', label: 'MDBList', note: 'IMDb-sourced results with IMDb, Trakt, and RT ratings.' },
  { id: 'anilist', label: 'AniList', note: 'Anime titles, from your stored AniList tracker.' },
  { id: 'kitsu', label: 'Kitsu', note: 'Anime titles, from your stored Kitsu tracker.' },
]

export function searchSource(id: SearchProviderId): SearchSourceDefinition {
  return SEARCH_SOURCES.find((source) => source.id === id) ?? { id, label: id, note: '' }
}

/** Order a response's availability list by the display order above. */
export function sortAvailability(available: SearchAvailability[] | undefined): SearchAvailability[] {
  if (!available?.length) return []
  const order = new Map(SEARCH_SOURCES.map((source, index) => [source.id, index]))
  return [...available].sort(
    (a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99),
  )
}

/** Sources the hub can actually query for this profile. */
export function usableSources(available: SearchAvailability[] | undefined): SearchProviderId[] {
  return sortAvailability(available)
    .filter((entry) => entry.available)
    .map((entry) => entry.id)
}

/** The reason a configured-but-unusable source is offered anyway, for the empty state. */
export function unavailableReason(available: SearchAvailability[] | undefined): string | null {
  const entries = available ?? []
  if (entries.length === 0) return null
  if (entries.some((entry) => entry.available)) return null
  return entries[0]?.reason ?? 'no-credential'
}

const IMDB_ID_INPUT = /^tt\d{5,}$/i

/** Sources that can turn an IMDb id into a title. */
const ID_LOOKUP_SOURCES: SearchProviderId[] = ['tmdb', 'mdblist']

/**
 * True when the user pasted an IMDb id but no connected source can resolve it.
 *
 * TMDB resolves ids through /find and MDBList through /imdb/{type}/{id}, so either
 * one suffices. A profile with only an anime tracker gets nothing for `tt…`, and
 * without this the search box looks broken rather than limited. False before the
 * first response arrives (`available` undefined), so it never flashes while typing.
 */
export function imdbIdLookupUnavailable(
  query: string,
  available: SearchAvailability[] | undefined,
): boolean {
  if (!available?.length) return false
  if (!IMDB_ID_INPUT.test(query.trim())) return false
  return !available.some((entry) => entry.available && ID_LOOKUP_SOURCES.includes(entry.id))
}
