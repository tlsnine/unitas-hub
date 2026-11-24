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
