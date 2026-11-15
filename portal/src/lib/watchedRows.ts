import type { WatchedDeleteKey, WatchedItem } from '@/api/types'

/** One watched episode (or the movie itself) under a title. */
export interface WatchedEpisode {
  key: string
  item: WatchedItem
  label: string
  watchedAt: number
}

/** One row of the watched table: a title and every episode watched under it. */
export interface WatchedTitleRow {
  id: string
  contentId: string
  contentType: string
  title: string
  latest: number
  episodes: WatchedEpisode[]
}

export function episodeLabel(item: WatchedItem): string {
  if (item.season != null && item.episode != null) return `S${item.season}E${item.episode}`
  if (item.season != null) return `S${item.season}`
  if (item.episode != null) return `E${item.episode}`
  return '—'
}

function episodeKey(item: WatchedItem): string {
  return `${item.season ?? ''}:${item.episode ?? ''}`
}

/**
 * Collapses watched episodes into one row per title. A series otherwise spends
 * a row per episode, which is most of the page for anyone who watched a season.
 * The newest episode wins the row position and the visible selection.
 */
export function buildWatchedRows(items: WatchedItem[]): WatchedTitleRow[] {
  const groups = new Map<string, WatchedItem[]>()
  for (const item of items) {
    const groupKey = `${item.content_type}:${item.content_id}`
    const group = groups.get(groupKey)
    if (group) group.push(item)
    else groups.set(groupKey, [item])
  }

  const rows: WatchedTitleRow[] = []
  for (const [id, group] of groups) {
    // The hub can hold a repeat of the same episode (a re-watch); keep the last.
    const latestByEpisode = new Map<string, WatchedItem>()
    for (const item of group) {
      const key = episodeKey(item)
      const seen = latestByEpisode.get(key)
      if (!seen || item.watched_at > seen.watched_at) latestByEpisode.set(key, item)
    }

    const entries = [...latestByEpisode.values()].sort((a, b) => b.watched_at - a.watched_at)
    const newest = entries[0]
    if (!newest) continue

    rows.push({
      id,
      contentId: newest.content_id,
      contentType: newest.content_type,
      title: entries.find((item) => item.title)?.title ?? '',
      latest: newest.watched_at,
      episodes: entries.map((item) => ({
        key: episodeKey(item),
        item,
        label: episodeLabel(item),
        watchedAt: item.watched_at,
      })),
    })
  }

  return rows.sort((a, b) => b.latest - a.latest)
}

export function pickEpisode(
  row: WatchedTitleRow,
  selectedKey: string | undefined,
): WatchedEpisode | undefined {
  if (!selectedKey) return row.episodes[0]
  return row.episodes.find((episode) => episode.key === selectedKey) ?? row.episodes[0]
}

/** The delete key for one watched episode or movie. */
export function watchedDeleteKey(
  row: WatchedTitleRow,
  episode: WatchedEpisode,
): WatchedDeleteKey {
  return {
    content_id: row.contentId,
    season: episode.item.season,
    episode: episode.item.episode,
  }
}

/** Every delete key under a title, for removing the whole row. */
export function watchedDeleteKeys(row: WatchedTitleRow): WatchedDeleteKey[] {
  return row.episodes.map((episode) => watchedDeleteKey(row, episode))
}
