import type { ContentMeta, ContentVideo, LibraryDeleteKey, LibraryItem } from '@/api/types'

/**
 * One row of the library listing: either a real library item (a series row can
 * expand into episodes) or a TMDB collection that groups several movies.
 * Pure on purpose: the portal's table stays easy to test.
 */
export interface LibraryRow {
  id: string
  kind: 'item' | 'collection'
  item?: LibraryItem
  items?: LibraryItem[]
  videos?: ContentVideo[]
  title: string
  poster: string | null
  contentType: string
  addedAt: number
  rating: number | null
  releaseInfo: string | null
}

function yearOf(item: LibraryItem): number {
  const match = /\b(19|20)\d{2}\b/.exec(item.release_info ?? '')
  return match ? Number(match[0]) : 9999
}

function itemRow(item: LibraryItem, meta: ContentMeta | undefined): LibraryRow {
  return {
    id: item.id,
    kind: 'item',
    item,
    videos: meta?.videos,
    title: item.name || item.content_id,
    poster: item.poster,
    contentType: item.content_type,
    addedAt: item.added_at,
    rating: item.imdb_rating,
    releaseInfo: item.release_info,
  }
}

/**
 * Movies that TMDB places in the same collection collapse into one row at the
 * position of the first member; everything else keeps its own row. A collection
 * with a single member in this library stays a normal row (a one-item "franchise"
 * is noise, not grouping).
 */
export function buildLibraryRows(
  items: LibraryItem[],
  meta: Record<string, ContentMeta>,
): LibraryRow[] {
  const rows: LibraryRow[] = []
  const collections = new Map<number, LibraryRow>()

  for (const item of items) {
    const itemMeta = meta[`${item.content_type}:${item.content_id}`]
    const collection = item.content_type === 'movie' ? itemMeta?.collection : null
    if (collection?.id != null) {
      const existing = collections.get(collection.id)
      if (existing) {
        existing.items?.push(item)
        continue
      }
      const row: LibraryRow = {
        id: `collection-${collection.id}`,
        kind: 'collection',
        items: [item],
        title: collection.name || 'Collection',
        poster: collection.poster,
        contentType: 'collection',
        addedAt: item.added_at,
        rating: null,
        releaseInfo: null,
      }
      collections.set(collection.id, row)
      rows.push(row)
      continue
    }
    rows.push(itemRow(item, itemMeta))
  }

  const result: LibraryRow[] = []
  for (const row of rows) {
    if (row.kind !== 'collection') {
      result.push(row)
      continue
    }
    const parts = row.items ?? []
    if (parts.length < 2) {
      const only = parts[0]
      if (only) result.push(itemRow(only, meta[`${only.content_type}:${only.content_id}`]))
      continue
    }
    parts.sort((a, b) => yearOf(a) - yearOf(b) || a.name.localeCompare(b.name))
    row.poster = row.poster ?? parts[0]?.poster ?? null
    row.addedAt = Math.max(...parts.map((part) => part.added_at))
    result.push(row)
  }

  return result
}

/** Every library item a row stands for: one for a title, all members for a collection. */
export function libraryDeleteKeys(row: LibraryRow): LibraryDeleteKey[] {
  const items = row.kind === 'collection' ? row.items ?? [] : row.item ? [row.item] : []
  return items.map((item) => ({
    content_id: item.content_id,
    content_type: item.content_type,
  }))
}

/** The hub keys progress and watched rows by content plus season/episode. */
export function contentStateKey(
  contentId: string,
  season: number | null,
  episode: number | null,
): string {
  return `${contentId}|${season ?? ''}|${episode ?? ''}`
}
