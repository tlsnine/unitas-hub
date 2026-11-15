import { describe, expect, it } from 'vitest'
import { addonBase, artworkFromMeta } from '@/lib/addonArtwork'

describe('addonBase', () => {
  it('strips manifest.json and trailing slashes', () => {
    expect(addonBase('https://catalog.nuvio.tv/manifest.json')).toBe('https://catalog.nuvio.tv')
    expect(addonBase('http://192.0.2.90:6800/abc123/manifest.json')).toBe(
      'http://192.0.2.90:6800/abc123',
    )
    expect(addonBase('https://example.test/addon/')).toBe('https://example.test/addon')
  })

  it('rejects anything that is not an http(s) URL', () => {
    expect(addonBase('not a url')).toBeNull()
    expect(addonBase('file:///tmp/manifest.json')).toBeNull()
  })
})

describe('artworkFromMeta', () => {
  it('keeps the display fields and drops unsafe URLs', () => {
    expect(
      artworkFromMeta({
        name: 'Spider-Man: Brand New Day',
        poster: 'https://image.tmdb.org/t/p/w500/a.jpg',
        background: 'https://image.tmdb.org/t/p/w1280/b.jpg',
        logo: 'javascript:alert(1)',
      }),
    ).toEqual({
      name: 'Spider-Man: Brand New Day',
      poster: 'https://image.tmdb.org/t/p/w500/a.jpg',
      background: 'https://image.tmdb.org/t/p/w1280/b.jpg',
      logo: null,
    })
  })

  it('accepts the backdrop spelling and a missing background', () => {
    expect(artworkFromMeta({ backdrop: 'https://x.test/b.jpg' })).toMatchObject({
      background: 'https://x.test/b.jpg',
    })
  })

  it('returns null when there is nothing to show', () => {
    expect(artworkFromMeta(null)).toBeNull()
    expect(artworkFromMeta({ name: '   ', poster: '' })).toBeNull()
    expect(artworkFromMeta('nope')).toBeNull()
  })
})
