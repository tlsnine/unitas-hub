import type { WatchProgressRow } from '@/api/types'

/** One resume point inside a title: an episode of a series, or a distinct edition. */
export interface ProgressEdition {
  key: string
  row: WatchProgressRow
  label: string
  percent: number
}

/** One row of the watch-progress table: a title and every resume point under it. */
export interface ProgressTitleRow {
  id: string
  contentId: string
  contentType: string
  title: string
  poster: string | null
  latest: number
  editions: ProgressEdition[]
}

export function progressPercent(row: WatchProgressRow): number {
  if (!row.duration) return 0
  return Math.min(100, Math.round((row.position / row.duration) * 100))
}

/**
 * What distinguishes one resume point from another under the same title. The
 * hub keys movies by content id alone, so a movie gets "Default"; a series gets
 * the episode, and any extra variant falls back to the video id the client used.
 */
export function editionLabel(row: WatchProgressRow): string {
  const episode =
    row.season != null && row.episode != null
      ? `S${row.season}E${row.episode}`
      : row.season != null
        ? `S${row.season}`
        : row.episode != null
          ? `E${row.episode}`
          : ''
  if (episode) return [episode, row.episode_title].filter(Boolean).join(' · ')
  if (row.episode_title) return row.episode_title
  if (row.video_id && row.video_id !== row.content_id) return row.video_id
  return 'Default'
}

/**
 * Collapses resume points into one row per title. A series otherwise spends a
 * row per watched episode, and a title with several editions (different
 * content ids or video ids for the same thing) repeats its poster for each.
 * The newest resume point wins the row position and the visible selection.
 */
export function buildProgressRows(rows: WatchProgressRow[]): ProgressTitleRow[] {
  const groups = new Map<string, WatchProgressRow[]>()
  for (const row of rows) {
    const groupKey = `${row.content_type}:${row.content_id}`
    const group = groups.get(groupKey)
    if (group) group.push(row)
    else groups.set(groupKey, [row])
  }

  const result: ProgressTitleRow[] = []
  for (const [id, group] of groups) {
    // A client may push the same progress key twice in one batch; the hub keeps
    // the newest, so the listing does too.
    const latestByKey = new Map<string, WatchProgressRow>()
    for (const row of group) {
      const seen = latestByKey.get(row.progress_key)
      if (!seen || row.last_watched > seen.last_watched) latestByKey.set(row.progress_key, row)
    }

    const entries = [...latestByKey.values()].sort((a, b) => b.last_watched - a.last_watched)
    const newest = entries[0]
    if (!newest) continue

    result.push({
      id,
      contentId: newest.content_id,
      contentType: newest.content_type,
      title: entries.find((row) => row.name)?.name ?? '',
      poster: entries.find((row) => row.poster)?.poster ?? null,
      latest: newest.last_watched,
      editions: entries.map((row) => ({
        key: row.progress_key,
        row,
        label: editionLabel(row),
        percent: progressPercent(row),
      })),
    })
  }

  return result.sort((a, b) => b.latest - a.latest)
}

/** The selected resume point, falling back to the newest when it disappeared. */
export function pickEdition(
  row: ProgressTitleRow,
  selectedKey: string | undefined,
): ProgressEdition | undefined {
  if (!selectedKey) return row.editions[0]
  return row.editions.find((edition) => edition.key === selectedKey) ?? row.editions[0]
}

/** Every resume point under a title, for removing the whole row. */
export function progressDeleteKeys(row: ProgressTitleRow): string[] {
  return row.editions.map((edition) => edition.key)
}
