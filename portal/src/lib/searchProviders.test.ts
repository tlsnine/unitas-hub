import { describe, expect, it } from 'vitest'
import type { SearchAvailability } from '@/api/types'
import {
  imdbIdLookupUnavailable,
  searchSource,
  sortAvailability,
  unavailableReason,
  usableSources,
} from '@/lib/searchProviders'

describe('sortAvailability', () => {
  it('orders by the display order regardless of response order', () => {
    const available: SearchAvailability[] = [
      { id: 'kitsu', available: true },
      { id: 'tmdb', available: true },
      { id: 'mdblist', available: false, reason: 'no-credential' },
    ]

    expect(sortAvailability(available).map((entry) => entry.id)).toEqual(['tmdb', 'mdblist', 'kitsu'])
  })

  it('tolerates an absent list', () => {
    expect(sortAvailability(undefined)).toEqual([])
  })
})

describe('usableSources', () => {
  it('returns only the sources the hub can query', () => {
    const available: SearchAvailability[] = [
      { id: 'tmdb', available: true },
      { id: 'mdblist', available: false, reason: 'no-credential' },
    ]

    expect(usableSources(available)).toEqual(['tmdb'])
  })

  it('returns nothing when no slot is populated', () => {
    expect(usableSources([{ id: 'tmdb', available: false, reason: 'no-credential' }])).toEqual([])
  })
})

describe('unavailableReason', () => {
  it('reports the reason only when nothing is usable', () => {
    expect(unavailableReason([{ id: 'tmdb', available: false, reason: 'no-credential' }])).toBe(
      'no-credential',
    )
    expect(unavailableReason([{ id: 'tmdb', available: true }])).toBeNull()
    expect(unavailableReason([])).toBeNull()
    expect(unavailableReason(undefined)).toBeNull()
  })
})

describe('searchSource', () => {
  it('has a label for every known source', () => {
    expect(searchSource('tmdb').label).toBe('TMDB')
    expect(searchSource('mdblist').label).toBe('MDBList')
    expect(searchSource('anilist').label).toBe('AniList')
    expect(searchSource('kitsu').label).toBe('Kitsu')
  })
})

describe('imdbIdLookupUnavailable', () => {
  const animeOnly: SearchAvailability[] = [
    { id: 'tmdb', available: false, reason: 'no-credential' },
    { id: 'mdblist', available: false, reason: 'no-credential' },
    { id: 'anilist', available: true },
  ]

  it('warns when no connected source can resolve an id', () => {
    expect(imdbIdLookupUnavailable('tt1877830', animeOnly)).toBe(true)
  })

  it('stays quiet when MDBList alone can resolve the id', () => {
    const mdblistOnly: SearchAvailability[] = [
      { id: 'tmdb', available: false, reason: 'no-credential' },
      { id: 'mdblist', available: true },
    ]
    expect(imdbIdLookupUnavailable('tt1877830', mdblistOnly)).toBe(false)
  })

  it('stays quiet when TMDB can resolve the id', () => {
    const tmdbOnly: SearchAvailability[] = [{ id: 'tmdb', available: true }]
    expect(imdbIdLookupUnavailable('tt1877830', tmdbOnly)).toBe(false)
  })

  it('stays quiet for title searches', () => {
    expect(imdbIdLookupUnavailable('the batman', animeOnly)).toBe(false)
  })

  it('stays quiet before the first response arrives', () => {
    expect(imdbIdLookupUnavailable('tt1877830', undefined)).toBe(false)
    expect(imdbIdLookupUnavailable('tt1877830', [])).toBe(false)
  })

  it('ignores short or malformed ids', () => {
    expect(imdbIdLookupUnavailable('tt123', animeOnly)).toBe(false)
    expect(imdbIdLookupUnavailable('1877830', animeOnly)).toBe(false)
  })
})
