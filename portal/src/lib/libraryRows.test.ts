import { describe, expect, it } from 'vitest'
import type { ContentMeta, LibraryItem } from '@/api/types'
import { buildLibraryRows, contentStateKey, libraryDeleteKeys } from '@/lib/libraryRows'

function item(overrides: Partial<LibraryItem> & { content_id: string }): LibraryItem {
  return {
    id: overrides.content_id,
    content_type: 'movie',
    name: overrides.content_id,
    poster: null,
    poster_shape: 'POSTER',
    background: null,
    description: null,
    release_info: null,
    imdb_rating: null,
    genres: [],
    addon_base_url: null,
    added_at: 0,
    profile_id: 1,
    ...overrides,
  }
}

describe('buildLibraryRows', () => {
  it('groups two movies of one collection into a single row at the first position', () => {
    const library = [
      item({ content_id: 'tt0120737', name: 'The Fellowship of the Ring', release_info: '2001', added_at: 5 }),
      item({ content_id: 'tt0167261', name: 'The Two Towers', release_info: '2002', added_at: 4 }),
    ]
    const meta: Record<string, ContentMeta> = {
      'movie:tt0120737': { collection: { id: 119, name: 'The Lord of the Rings Collection', poster: 'c.jpg' } },
      'movie:tt0167261': { collection: { id: 119, name: 'The Lord of the Rings Collection', poster: 'c.jpg' } },
    }

    const rows = buildLibraryRows(library, meta)

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: 'collection',
      title: 'The Lord of the Rings Collection',
      poster: 'c.jpg',
      addedAt: 5,
    })
    expect(rows[0]!.items?.map((part) => part.content_id)).toEqual(['tt0120737', 'tt0167261'])
  })

  it('sorts collection parts by release year, not by library order', () => {
    const library = [
      item({ content_id: 'tt0167260', name: 'The Return of the King', release_info: '2003' }),
      item({ content_id: 'tt0120737', name: 'The Fellowship of the Ring', release_info: '2001' }),
    ]
    const meta = {
      'movie:tt0167260': { collection: { id: 119, name: 'LOTR', poster: null } },
      'movie:tt0120737': { collection: { id: 119, name: 'LOTR', poster: null } },
    }

    const row = buildLibraryRows(library, meta)[0]!

    expect(row.items?.map((part) => part.content_id)).toEqual(['tt0120737', 'tt0167260'])
    expect(row.poster).toBeNull()
  })

  it('keeps a single collection member as a normal movie row', () => {
    const library = [item({ content_id: 'tt0120737', name: 'The Fellowship of the Ring' })]
    const meta = { 'movie:tt0120737': { collection: { id: 119, name: 'LOTR', poster: null } } }

    const rows = buildLibraryRows(library, meta)

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'item', title: 'The Fellowship of the Ring' })
  })

  it('attaches episode lists to series rows and leaves other rows flat', () => {
    const library = [
      item({ content_id: 'tt23112594', content_type: 'series', name: 'VisionQuest' }),
      item({ content_id: 'tt999', name: 'Unrelated Movie' }),
    ]
    const meta: Record<string, ContentMeta> = {
      'series:tt23112594': {
        videos: [
          {
            season: 1,
            episode: 1,
            title: 'No Strings',
            overview: null,
            thumbnail: null,
            released: null,
            runtime: null,
            rating: null,
          },
        ],
      },
    }

    const rows = buildLibraryRows(library, meta)

    expect(rows.map((row) => row.kind)).toEqual(['item', 'item'])
    expect(rows[0]!.videos).toHaveLength(1)
    expect(rows[1]!.videos).toBeUndefined()
  })

  it('keeps non-movie types out of collection grouping', () => {
    const library = [item({ content_id: 'series:x', content_type: 'series', name: 'Show' })]
    const meta = { 'series:x': { collection: { id: 1, name: 'Nope', poster: null } } }

    const row = buildLibraryRows(library, meta)[0]!

    expect(row.kind).toBe('item')
  })
})

describe('libraryDeleteKeys', () => {
  it('returns one key for a title and every member key for a collection', () => {
    const meta: Record<string, ContentMeta> = {
      'movie:a': { collection: { id: 7, name: 'Saga', poster: null } },
      'movie:b': { collection: { id: 7, name: 'Saga', poster: null } },
    }
    const rows = buildLibraryRows(
      [item({ content_id: 'a' }), item({ content_id: 'b' })],
      meta,
    )

    expect(libraryDeleteKeys(rows[0]!)).toEqual([
      { content_id: 'a', content_type: 'movie' },
      { content_id: 'b', content_type: 'movie' },
    ])
    expect(libraryDeleteKeys({ ...rows[0]!, kind: 'item', item: rows[0]!.items![0] })).toEqual([
      { content_id: 'a', content_type: 'movie' },
    ])
  })
})

describe('contentStateKey', () => {
  it('distinguishes episode rows from the movie-level row', () => {
    expect(contentStateKey('tt1', null, null)).toBe('tt1||')
    expect(contentStateKey('tt1', 1, 2)).toBe('tt1|1|2')
  })
})
