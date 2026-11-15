import { describe, expect, it } from 'vitest'
import type { WatchedItem } from '@/api/types'
import {
  buildWatchedRows,
  episodeLabel,
  pickEpisode,
  watchedDeleteKey,
  watchedDeleteKeys,
} from '@/lib/watchedRows'

function watched(overrides: Partial<WatchedItem> & { content_id: string }): WatchedItem {
  return {
    id: `${overrides.content_id}:${overrides.season ?? ''}:${overrides.episode ?? ''}`,
    content_type: 'series',
    title: 'The Show',
    season: null,
    episode: null,
    watched_at: 0,
    profile_id: 1,
    ...overrides,
  }
}

describe('episodeLabel', () => {
  it('names the episode, or a partial season/episode', () => {
    expect(episodeLabel(watched({ content_id: 'a', season: 2, episode: 3 }))).toBe('S2E3')
    expect(episodeLabel(watched({ content_id: 'a', season: 2 }))).toBe('S2')
    expect(episodeLabel(watched({ content_id: 'a', episode: 3 }))).toBe('E3')
  })

  it('uses a dash for a movie', () => {
    expect(episodeLabel(watched({ content_id: 'a', content_type: 'movie' }))).toBe('—')
  })
})

describe('buildWatchedRows', () => {
  it('keeps one row per title, newest first', () => {
    const rows = buildWatchedRows([
      watched({ content_id: 'tt-old', watched_at: 10 }),
      watched({ content_id: 'tt-new', watched_at: 90 }),
    ])

    expect(rows.map((row) => row.contentId)).toEqual(['tt-new', 'tt-old'])
  })

  it('collapses a season into one row with an episode per entry', () => {
    const rows = buildWatchedRows([
      watched({ content_id: 'tt-show', season: 1, episode: 1, watched_at: 10 }),
      watched({ content_id: 'tt-show', season: 1, episode: 2, watched_at: 20 }),
      watched({ content_id: 'tt-show', season: 1, episode: 3, watched_at: 30 }),
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0]?.episodes.map((episode) => episode.label)).toEqual(['S1E3', 'S1E2', 'S1E1'])
    expect(rows[0]?.latest).toBe(30)
  })

  it('does not merge different titles', () => {
    const rows = buildWatchedRows([
      watched({ content_id: 'tt-a' }),
      watched({ content_id: 'tt-b' }),
    ])

    expect(rows).toHaveLength(2)
  })

  it('takes the title from whichever entry carries one', () => {
    const rows = buildWatchedRows([
      watched({ content_id: 'tt-show', season: 1, episode: 2, watched_at: 20, title: '' }),
      watched({ content_id: 'tt-show', season: 1, episode: 1, watched_at: 10, title: 'The Show' }),
    ])

    expect(rows[0]?.title).toBe('The Show')
  })

  it('keeps the newest watch of a repeated episode', () => {
    const rows = buildWatchedRows([
      watched({ content_id: 'tt-show', season: 1, episode: 1, watched_at: 10 }),
      watched({ content_id: 'tt-show', season: 1, episode: 1, watched_at: 40 }),
    ])

    expect(rows[0]?.episodes).toHaveLength(1)
    expect(rows[0]?.episodes[0]?.watchedAt).toBe(40)
  })

  it('treats the same episode number of different shows as separate rows', () => {
    const rows = buildWatchedRows([
      watched({ content_id: 'tt-a', season: 1, episode: 1 }),
      watched({ content_id: 'tt-b', season: 1, episode: 1 }),
    ])

    expect(rows).toHaveLength(2)
  })

  it('returns nothing for an empty list', () => {
    expect(buildWatchedRows([])).toEqual([])
  })
})

describe('pickEpisode', () => {
  const [row] = buildWatchedRows([
    watched({ content_id: 'tt-show', season: 1, episode: 1, watched_at: 10 }),
    watched({ content_id: 'tt-show', season: 1, episode: 2, watched_at: 20 }),
  ])

  it('defaults to the newest episode', () => {
    expect(row && pickEpisode(row, undefined)?.label).toBe('S1E2')
  })

  it('honours a selection and survives one disappearing', () => {
    expect(row && pickEpisode(row, '1:1')?.label).toBe('S1E1')
    expect(row && pickEpisode(row, 'gone')?.label).toBe('S1E2')
  })

  it('builds delete keys for the selected episode and the whole title', () => {
    const selected = row && pickEpisode(row, '1:1')
    expect(row && selected && watchedDeleteKey(row, selected)).toEqual({
      content_id: 'tt-show',
      season: 1,
      episode: 1,
    })
    expect(row && watchedDeleteKeys(row)).toEqual([
      { content_id: 'tt-show', season: 1, episode: 2 },
      { content_id: 'tt-show', season: 1, episode: 1 },
    ])
  })
})
