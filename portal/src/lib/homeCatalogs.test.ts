import { describe, expect, it } from 'vitest'
import type { HomeCatalogItem } from '@/api/types'
import {
  addHomeCatalogCandidate,
  addonManifestUrl,
  buildHomeCatalogSettingsJson,
  homeCatalogCandidateKey,
  homeCatalogItemKey,
  mergeHomeCatalogItems,
  moveHomeCatalogItem,
  parseHomeCatalogSettings,
  parseManifestCatalogs,
  setHomeCatalogItemEnabled,
  setHomeCatalogItemTitle,
  streamBadgeSourceUrls,
  type HomeCatalogCandidate,
} from '@/lib/homeCatalogs'

function item(overrides: Partial<HomeCatalogItem> = {}): HomeCatalogItem {
  return {
    addon_id: 'addon-a',
    type: 'movie',
    catalog_id: 'top',
    enabled: true,
    order: 0,
    custom_title: '',
    is_collection: false,
    collection_id: '',
    ...overrides,
  }
}

function candidate(overrides: Partial<HomeCatalogCandidate> = {}): HomeCatalogCandidate {
  const base: HomeCatalogCandidate = {
    key: 'addon-a_movie_top',
    addonId: 'addon-a',
    addonName: 'Addon A',
    type: 'movie',
    catalogId: 'top',
    catalogName: 'Top movies',
    isCollection: false,
    collectionId: '',
  }
  return { ...base, ...overrides, key: overrides.key ?? homeCatalogCandidateKey({ ...base, ...overrides }) }
}

describe('home catalog keys and manifests', () => {
  it('keeps addon query parameters when building the manifest URL', () => {
    expect(addonManifestUrl('https://addon.example/config?token=abc')).toBe(
      'https://addon.example/config/manifest.json?token=abc',
    )
    expect(addonManifestUrl('https://addon.example/config/manifest.json?x=1')).toBe(
      'https://addon.example/config/manifest.json?x=1',
    )
  })

  it('parses catalogs and mirrors the TV filters', () => {
    const catalogs = parseManifestCatalogs(
      {
        id: 'addon-a',
        name: 'Addon A',
        catalogs: [
          { type: 'movie', id: 'top', name: 'Top movies' },
          { type: 'series', id: 'search', name: 'Search', showInHome: false },
          {
            type: 'series',
            id: 'required-search',
            name: 'Search only',
            extra: [{ name: 'search', isRequired: true }],
          },
        ],
      },
      'Fallback',
    )
    expect(catalogs).toEqual([
      {
        addonId: 'addon-a',
        addonName: 'Addon A',
        type: 'movie',
        catalogId: 'top',
        catalogName: 'Top movies',
      },
    ])
  })

  it('builds stable keys for catalogs and collections', () => {
    expect(homeCatalogItemKey(item())).toBe('addon-a_movie_top')
    expect(homeCatalogItemKey(item({ is_collection: true, collection_id: 'c1' }))).toBe(
      'collection_c1',
    )
  })
})

describe('mergeHomeCatalogItems', () => {
  it('keeps saved order and edits, then appends new catalogs', () => {
    const merged = mergeHomeCatalogItems(
      [
        item({ catalog_id: 'second', order: 0 }),
        item({ catalog_id: 'first', order: 1, enabled: false, custom_title: 'Mine' }),
      ],
      [
        candidate({ catalogId: 'first', catalogName: 'First', key: 'addon-a_movie_first' }),
        candidate({ catalogId: 'second', catalogName: 'Second', key: 'addon-a_movie_second' }),
        candidate({ catalogId: 'new', catalogName: 'New', key: 'addon-a_movie_new' }),
      ],
    )
    expect(merged.map((entry) => entry.catalog_id)).toEqual(['second', 'first', 'new'])
    expect(merged[1]).toMatchObject({ enabled: false, custom_title: 'Mine', order: 1 })
    expect(merged[2]).toMatchObject({ catalog_id: 'new', enabled: true, order: 2 })
  })

  it('keeps stored rows when manifests failed to load', () => {
    const merged = mergeHomeCatalogItems([item()], [])
    expect(merged).toHaveLength(1)
    expect(merged[0]?.catalog_id).toBe('top')
  })

  it('drops a missing row only when its addon loaded without that catalog', () => {
    const merged = mergeHomeCatalogItems(
      [item({ addon_id: 'addon-a', catalog_id: 'gone' })],
      [candidate({ catalogId: 'new', key: 'addon-a_movie_new', catalogName: 'New' })],
    )
    expect(merged.map((entry) => entry.catalog_id)).toEqual(['new'])
  })
})

describe('home catalog edits', () => {
  const rows = [
    item({ catalog_id: 'a', order: 0 }),
    item({ catalog_id: 'b', order: 1 }),
    item({ catalog_id: 'c', order: 2 }),
  ]

  it('moves rows and renumbers the order', () => {
    const moved = moveHomeCatalogItem(rows, 'addon-a_movie_b', -1)
    expect(moved.map((entry) => entry.catalog_id)).toEqual(['b', 'a', 'c'])
    expect(moved.map((entry) => entry.order)).toEqual([0, 1, 2])
  })

  it('toggles visibility, edits titles, and adds candidates', () => {
    const hidden = setHomeCatalogItemEnabled(rows, 'addon-a_movie_a', false)
    expect(hidden[0]?.enabled).toBe(false)

    const titled = setHomeCatalogItemTitle(rows, 'addon-a_movie_b', '  My row  ')
    expect(titled[1]?.custom_title).toBe('My row')

    const added = addHomeCatalogCandidate(rows, candidate({ catalogId: 'd', key: 'addon-a_movie_d' }))
    expect(added.map((entry) => entry.catalog_id)).toEqual(['a', 'b', 'c', 'd'])
    expect(added[3]?.order).toBe(3)
  })
})

describe('home catalog JSON', () => {
  it('preserves unknown keys and updates items + hide-unreleased', () => {
    const json = buildHomeCatalogSettingsJson(
      { show_catalog_type: false, future_key: 'keep' },
      [item()],
      true,
    )
    expect(json.show_catalog_type).toBe(false)
    expect(json.future_key).toBe('keep')
    expect(json.hide_unreleased_content).toBe(true)
    expect(json.items).toHaveLength(1)
  })

  it('parses a stored row safely', () => {
    const parsed = parseHomeCatalogSettings({
      user_id: 'u',
      profile_id: 1,
      platform: 'home_catalog_shared',
      updated_at: '',
      settings_json: { hide_unreleased_content: true, items: [{ ...item(), order: 4 }] },
    })
    expect(parsed.hideUnreleasedContent).toBe(true)
    expect(parsed.items[0]).toMatchObject({ catalog_id: 'top', order: 0 })
  })

  it('reads Fusion badge source URLs', () => {
    expect(
      streamBadgeSourceUrls(
        JSON.stringify({ imports: [{ sourceUrl: 'https://badges.example/one.json' }] }),
      ),
    ).toEqual(['https://badges.example/one.json'])
    expect(streamBadgeSourceUrls('not json')).toEqual([])
  })
})
