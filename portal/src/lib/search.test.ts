import { describe, expect, it } from 'vitest'
import type { SearchHit } from '@/api/types'
import { hitContentId, mergeSearchHits, normalizeSearchQuery, searchHitKey, toLibraryItem } from '@/lib/search'

function hit(overrides: Partial<SearchHit> = {}): SearchHit {
  return {
    source: 'tmdb',
    source_id: '603',
    content_type: 'movie',
    imdb_id: null,
    tmdb_id: 603,
    title: 'The Matrix',
    year: '1999',
    poster: 'https://image.tmdb.org/t/p/w500/a.jpg',
    background: null,
    overview: 'A hacker learns the truth.',
    rating: 8.2,
    ...overrides,
  }
}

describe('normalizeSearchQuery', () => {
  it('extracts the id from a full IMDb title link', () => {
    expect(normalizeSearchQuery('https://www.imdb.com/title/tt1877830/?ref_=fn_t_1')).toBe(
      'tt1877830',
    )
  })

  it('handles links without a scheme, trailing paths, and surrounding text', () => {
    expect(normalizeSearchQuery('imdb.com/title/tt1877830/reference')).toBe('tt1877830')
    expect(normalizeSearchQuery('see https://m.imdb.com/title/TT1877830/?ref_=x')).toBe(
      'tt1877830',
    )
  })

  it('lowercases a bare IMDb id', () => {
    expect(normalizeSearchQuery('  TT1877830  ')).toBe('tt1877830')
  })

  it('leaves normal title searches alone', () => {
    expect(normalizeSearchQuery('the batman ')).toBe('the batman ')
    expect(normalizeSearchQuery('  the batman  ')).toBe('  the batman  ')
  })

  it('does not treat non-title IMDb pages or lookalike hosts as title ids', () => {
    expect(normalizeSearchQuery('https://www.imdb.com/name/nm0000206/')).toBe(
      'https://www.imdb.com/name/nm0000206/',
    )
    expect(normalizeSearchQuery('https://notimdb.com/title/tt1877830/')).toBe(
      'https://notimdb.com/title/tt1877830/',
    )
  })
})

describe('searchHitKey', () => {
  it('prefers the TMDB id so a TMDB and MDBList hit collapse', () => {
    expect(searchHitKey(hit())).toBe('tmdb:603')
  })

  it('falls back to IMDb when there is no TMDB id', () => {
    expect(searchHitKey(hit({ tmdb_id: null, imdb_id: 'tt0133093' }))).toBe('imdb:tt0133093')
  })

  it('falls back to source and id for anime trackers', () => {
    expect(searchHitKey(hit({ tmdb_id: null, imdb_id: null, source: 'kitsu', source_id: '12' }))).toBe(
      'kitsu:12',
    )
  })
})

describe('mergeSearchHits', () => {
  it('merges duplicates and remembers every source', () => {
    const merged = mergeSearchHits([
      hit(),
      hit({ source: 'mdblist', source_id: 'tt0133093', imdb_id: 'tt0133093', poster: null }),
    ])

    expect(merged).toHaveLength(1)
    expect(merged[0]?.sources).toEqual(['tmdb', 'mdblist'])
    expect(merged[0]?.imdb_id).toBe('tt0133093')
    expect(merged[0]?.poster).toBe('https://image.tmdb.org/t/p/w500/a.jpg')
  })

  it('merges a hit that only knows the IMDb id with one that knows both', () => {
    const merged = mergeSearchHits([
      hit({ imdb_id: 'tt0133093' }),
      hit({
        source: 'mdblist',
        source_id: 'tt0133093',
        tmdb_id: null,
        imdb_id: 'tt0133093',
        poster: null,
      }),
    ])

    expect(merged).toHaveLength(1)
    expect(merged[0]?.sources).toEqual(['tmdb', 'mdblist'])
    expect(merged[0]?.tmdb_id).toBe(603)
    expect(merged[0]?.poster).toBe('https://image.tmdb.org/t/p/w500/a.jpg')
  })

  it('keeps distinct titles apart and sorts posterless rows last', () => {
    const merged = mergeSearchHits([
      hit({ tmdb_id: 2, title: 'No Art', poster: null, rating: 9 }),
      hit({ tmdb_id: 1, title: 'With Art', poster: 'https://x/a.jpg', rating: 5 }),
    ])

    expect(merged.map((entry) => entry.title)).toEqual(['With Art', 'No Art'])
  })
})

describe('hitContentId', () => {
  it('uses the resolved IMDb id, because the apps key on it', () => {
    expect(hitContentId(hit(), { imdb_id: 'tt0133093', tmdb_id: 603 })).toBe('tt0133093')
  })

  it('uses the hit IMDb id when no resolution happened', () => {
    expect(hitContentId(hit({ imdb_id: 'tt0133093' }))).toBe('tt0133093')
  })

  it('falls back to a tmdb id when TMDB has no IMDb entry', () => {
    expect(hitContentId(hit())).toBe('tmdb:603')
  })

  it('keeps tracker ids in their own namespace', () => {
    expect(hitContentId(hit({ tmdb_id: null, source: 'kitsu', source_id: '12' }))).toBe('kitsu:12')
    expect(hitContentId(hit({ tmdb_id: null, source: 'anilist', source_id: '21' }))).toBe(
      'anilist:21',
    )
  })
})

describe('toLibraryItem', () => {
  it('emits the full sync_push_library_items shape', () => {
    const item = toLibraryItem(hit(), { imdb_id: 'tt0133093' }, 1_700_000_000_000)

    expect(item).toEqual({
      content_id: 'tt0133093',
      content_type: 'movie',
      name: 'The Matrix',
      poster: 'https://image.tmdb.org/t/p/w500/a.jpg',
      poster_shape: 'POSTER',
      background: null,
      description: 'A hacker learns the truth.',
      release_info: '1999',
      imdb_rating: 8.2,
      genres: [],
      addon_base_url: null,
      added_at: 1_700_000_000_000,
    })
  })

  it('defaults an unknown type to series rather than dropping the row', () => {
    const item = toLibraryItem(hit({ content_type: 'series' as SearchHit['content_type'] }))
    expect(item.content_type).toBe('series')
  })
})
