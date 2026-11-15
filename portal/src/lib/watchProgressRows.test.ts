import { describe, expect, it } from 'vitest'
import type { WatchProgressRow } from '@/api/types'
import {
  buildProgressRows,
  editionLabel,
  pickEdition,
  progressDeleteKeys,
  progressPercent,
} from '@/lib/watchProgressRows'

function progress(overrides: Partial<WatchProgressRow> & { content_id: string }): WatchProgressRow {
  return {
    id: overrides.progress_key ?? overrides.content_id,
    content_type: 'movie',
    video_id: overrides.content_id,
    season: null,
    episode: null,
    position: 0,
    duration: 100,
    last_watched: 0,
    progress_key: overrides.content_id,
    profile_id: 1,
    name: null,
    poster: null,
    backdrop: null,
    logo: null,
    episode_title: null,
    ...overrides,
  }
}

describe('progressPercent', () => {
  it('rounds and caps at 100, and reports 0 without a duration', () => {
    expect(progressPercent(progress({ content_id: 'a', position: 50 }))).toBe(50)
    expect(progressPercent(progress({ content_id: 'a', position: 900 }))).toBe(100)
    expect(progressPercent(progress({ content_id: 'a', position: 10, duration: 0 }))).toBe(0)
  })
})

describe('editionLabel', () => {
  it('names a movie resume point "Default" when the video id is the content id', () => {
    expect(editionLabel(progress({ content_id: 'tt1' }))).toBe('Default')
  })

  it('prefers the episode, then the episode title', () => {
    expect(
      editionLabel(progress({ content_id: 'tt1', season: 2, episode: 3, episode_title: 'The Wire' })),
    ).toBe('S2E3 · The Wire')
    expect(editionLabel(progress({ content_id: 'tt1', season: 2 }))).toBe('S2')
  })

  it('falls back to the video id for an edition that is not the content itself', () => {
    expect(editionLabel(progress({ content_id: 'tt1', video_id: 'tt1:directors-cut' }))).toBe(
      'tt1:directors-cut',
    )
  })
})

describe('buildProgressRows', () => {
  it('keeps one row per title, newest first', () => {
    const rows = buildProgressRows([
      progress({ content_id: 'tt-old', last_watched: 10 }),
      progress({ content_id: 'tt-new', last_watched: 90 }),
    ])

    expect(rows.map((row) => row.contentId)).toEqual(['tt-new', 'tt-old'])
  })

  it('collapses a series into one row with an edition per episode', () => {
    const rows = buildProgressRows([
      progress({
        content_id: 'tt-serie',
        content_type: 'series',
        season: 1,
        episode: 1,
        progress_key: 'tt-serie_s1e1',
        last_watched: 10,
      }),
      progress({
        content_id: 'tt-serie',
        content_type: 'series',
        season: 1,
        episode: 2,
        progress_key: 'tt-serie_s1e2',
        last_watched: 20,
        episode_title: 'Second',
      }),
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0]?.editions.map((edition) => edition.label)).toEqual([
      'S1E2 · Second',
      'S1E1',
    ])
    expect(rows[0]?.latest).toBe(20)
  })

  it('keeps editions of different content ids apart when they are different titles', () => {
    const rows = buildProgressRows([
      progress({ content_id: 'tt-a', name: 'A' }),
      progress({ content_id: 'tt-b', name: 'B' }),
    ])

    expect(rows).toHaveLength(2)
  })

  it('takes the title and poster from whichever entry carries them', () => {
    const rows = buildProgressRows([
      progress({
        content_id: 'tt1',
        content_type: 'series',
        season: 1,
        episode: 1,
        progress_key: 'tt1_s1e1',
        last_watched: 30,
        poster: 'new.jpg',
      }),
      progress({
        content_id: 'tt1',
        content_type: 'series',
        season: 1,
        episode: 2,
        progress_key: 'tt1_s1e2',
        last_watched: 10,
        name: 'The Show',
        poster: 'old.jpg',
      }),
    ])

    expect(rows[0]).toMatchObject({ title: 'The Show', poster: 'new.jpg' })
  })

  it('dedupes a repeated progress key, keeping the newest write', () => {
    const rows = buildProgressRows([
      progress({ content_id: 'tt1', progress_key: 'tt1', position: 10, last_watched: 1 }),
      progress({ content_id: 'tt1', progress_key: 'tt1', position: 60, last_watched: 2 }),
    ])

    expect(rows[0]?.editions).toHaveLength(1)
    expect(rows[0]?.editions[0]?.percent).toBe(60)
  })

  it('returns nothing for an empty list', () => {
    expect(buildProgressRows([])).toEqual([])
  })
})

describe('pickEdition', () => {
  const [row] = buildProgressRows([
    progress({ content_id: 'tt1', progress_key: 'a', last_watched: 5 }),
    progress({ content_id: 'tt1', progress_key: 'b', last_watched: 9 }),
  ])

  it('defaults to the newest edition', () => {
    expect(row && pickEdition(row, undefined)?.key).toBe('b')
  })

  it('honours a selected edition and survives one disappearing', () => {
    expect(row && pickEdition(row, 'a')?.key).toBe('a')
    expect(row && pickEdition(row, 'gone')?.key).toBe('b')
  })

  it('builds delete keys for every resume point under a title', () => {
    expect(row && progressDeleteKeys(row)).toEqual(['b', 'a'])
  })
})
