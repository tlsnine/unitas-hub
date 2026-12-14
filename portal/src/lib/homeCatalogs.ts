import type {
  AddonCatalogDescriptor,
  HomeCatalogItem,
  HomeCatalogSettingsRow,
} from '@/api/types'

export const HOME_CATALOG_PLATFORM = 'home_catalog_shared'
export const STREAM_BADGE_IMPORT_LIMIT = 3

export interface HomeCatalogCandidate extends AddonCatalogDescriptor {
  key: string
  isCollection: boolean
  collectionId: string
}

export interface ParsedHomeCatalogSettings {
  items: HomeCatalogItem[]
  settingsJson: Record<string, unknown>
  hideUnreleasedContent: boolean
}

const KNOWN_TYPES = new Set(['movie', 'series', 'channel', 'tv'])

/** Mirror the TV's catalogTypeKey: known content types are lower-cased, others stay raw. */
export function catalogTypeKey(value: string): string {
  const raw = value.trim()
  const lower = raw.toLowerCase()
  return KNOWN_TYPES.has(lower) ? lower : raw
}

export function catalogRowKey(addonId: string, type: string, catalogId: string): string {
  return `${addonId}_${catalogTypeKey(type)}_${catalogId}`
}

export function collectionRowKey(collectionId: string): string {
  return `collection_${collectionId}`
}

export function homeCatalogItemKey(item: Pick<HomeCatalogItem, 'is_collection' | 'collection_id' | 'addon_id' | 'type' | 'catalog_id'>): string {
  return item.is_collection
    ? collectionRowKey(item.collection_id)
    : catalogRowKey(item.addon_id, item.type, item.catalog_id)
}

export function homeCatalogCandidateKey(candidate: Pick<HomeCatalogCandidate, 'isCollection' | 'collectionId' | 'addonId' | 'type' | 'catalogId'>): string {
  return candidate.isCollection
    ? collectionRowKey(candidate.collectionId)
    : catalogRowKey(candidate.addonId, candidate.type, candidate.catalogId)
}

/**
 * Addon URLs may carry configuration query parameters. The TV app requests
 * `<base>/manifest.json<query>`, so the portal must preserve the query too.
 */
export function addonManifestUrl(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    let path = parsed.pathname.replace(/\/+$/, '')
    if (!/\/manifest\.json$/i.test(path)) path = `${path}/manifest.json`
    return `${parsed.origin}${path}${parsed.search}`
  } catch {
    return null
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function requiredSearchExtra(catalog: Record<string, unknown>): boolean {
  const extras = Array.isArray(catalog.extra) ? catalog.extra : []
  return extras.some((raw) => {
    const extra = record(raw)
    if (!extra) return false
    return (
      stringValue(extra.name).toLowerCase() === 'search' &&
      (extra.isRequired === true || stringValue(extra.isRequired) === 'true')
    )
  })
}

/** Turn an addon manifest into the catalog descriptors the home layout can show. */
export function parseManifestCatalogs(
  manifest: unknown,
  fallbackAddonName = '',
): AddonCatalogDescriptor[] {
  const body = record(manifest)
  if (!body) return []
  const addonId = stringValue(body.id)
  if (!addonId) return []
  const addonName = stringValue(body.name) || fallbackAddonName || addonId
  const catalogs = Array.isArray(body.catalogs) ? body.catalogs : []
  const descriptors: AddonCatalogDescriptor[] = []
  const seen = new Set<string>()

  for (const raw of catalogs) {
    const catalog = record(raw)
    if (!catalog) continue
    const catalogId = stringValue(catalog.id)
    const type = stringValue(catalog.type)
    if (!catalogId || !type) continue
    if (requiredSearchExtra(catalog)) continue
    if (catalog.showInHome === false || stringValue(catalog.showInHome) === 'false') continue
    const key = catalogRowKey(addonId, type, catalogId)
    if (seen.has(key)) continue
    seen.add(key)
    descriptors.push({
      addonId,
      addonName,
      type,
      catalogId,
      catalogName: stringValue(catalog.name) || catalogId,
    })
  }
  return descriptors
}

export function candidatesFromCatalogs(
  catalogs: AddonCatalogDescriptor[],
  collections: Array<{ id: string; title?: string }>,
): HomeCatalogCandidate[] {
  const candidates: HomeCatalogCandidate[] = catalogs.map((catalog) => ({
    ...catalog,
    key: catalogRowKey(catalog.addonId, catalog.type, catalog.catalogId),
    isCollection: false,
    collectionId: '',
  }))
  const seen = new Set(candidates.map((candidate) => candidate.key))
  for (const collection of collections) {
    const id = stringValue(collection.id)
    if (!id) continue
    const key = collectionRowKey(id)
    if (seen.has(key)) continue
    seen.add(key)
    candidates.push({
      key,
      addonId: '',
      addonName: '',
      type: '',
      catalogId: '',
      catalogName: stringValue(collection.title) || id,
      isCollection: true,
      collectionId: id,
    })
  }
  return candidates
}

function normalizeItem(raw: unknown, index: number): HomeCatalogItem | null {
  const item = record(raw)
  if (!item) return null
  const isCollection = item.is_collection === true
  const addonId = stringValue(item.addon_id)
  const type = stringValue(item.type)
  const catalogId = stringValue(item.catalog_id)
  const collectionId = stringValue(item.collection_id)
  if (!isCollection && (!addonId || !type || !catalogId)) return null
  if (isCollection && !collectionId) return null
  return {
    addon_id: addonId,
    type,
    catalog_id: catalogId,
    enabled: item.enabled !== false,
    order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : index,
    custom_title: stringValue(item.custom_title),
    is_collection: isCollection,
    collection_id: collectionId,
  }
}

export function normalizeHomeCatalogItems(items: unknown): HomeCatalogItem[] {
  if (!Array.isArray(items)) return []
  const seen = new Set<string>()
  const normalized: HomeCatalogItem[] = []
  items.forEach((raw, index) => {
    const item = normalizeItem(raw, index)
    if (!item) return
    const key = homeCatalogItemKey(item)
    if (seen.has(key)) return
    seen.add(key)
    normalized.push(item)
  })
  return normalized
    .sort((a, b) => a.order - b.order)
    .map((item, index) => ({ ...item, order: index }))
}

export function itemFromCandidate(candidate: HomeCatalogCandidate, order: number): HomeCatalogItem {
  return {
    addon_id: candidate.addonId,
    type: candidate.type,
    catalog_id: candidate.catalogId,
    enabled: true,
    order,
    custom_title: '',
    is_collection: candidate.isCollection,
    collection_id: candidate.collectionId,
  }
}

/**
 * Keep the saved order, append newly discovered catalogs/collections, and
 * preserve visibility and custom titles. Rows whose manifest could not be
 * loaded are kept rather than dropped so a failed addon fetch cannot erase a
 * layout.
 */
export function mergeHomeCatalogItems(
  stored: HomeCatalogItem[],
  candidates: HomeCatalogCandidate[],
): HomeCatalogItem[] {
  const candidateByKey = new Map(candidates.map((candidate) => [candidate.key, candidate]))
  const loadedAddonIds = new Set(
    candidates.filter((candidate) => !candidate.isCollection).map((candidate) => candidate.addonId),
  )
  const hasCollectionCandidates = candidates.some((candidate) => candidate.isCollection)
  const merged: HomeCatalogItem[] = []
  const seen = new Set<string>()

  for (const item of normalizeHomeCatalogItems(stored)) {
    const key = homeCatalogItemKey(item)
    if (seen.has(key)) continue
    if (!candidateByKey.has(key)) {
      // Keep a row when its addon did not load at all; drop it only when this
      // addon is known to be installed and the catalog is gone from its manifest.
      if (!item.is_collection && loadedAddonIds.has(item.addon_id)) continue
      if (item.is_collection && hasCollectionCandidates) continue
    }
    seen.add(key)
    merged.push(item)
  }

  for (const candidate of candidates) {
    if (seen.has(candidate.key)) continue
    seen.add(candidate.key)
    merged.push(itemFromCandidate(candidate, merged.length))
  }

  return merged.map((item, index) => ({ ...item, order: index }))
}

export function moveHomeCatalogItem(
  items: HomeCatalogItem[],
  key: string,
  direction: -1 | 1,
): HomeCatalogItem[] {
  const index = items.findIndex((item) => homeCatalogItemKey(item) === key)
  if (index < 0) return items
  const next = index + direction
  if (next < 0 || next >= items.length) return items
  const reordered = [...items]
  const [item] = reordered.splice(index, 1)
  if (!item) return items
  reordered.splice(next, 0, item)
  return reordered.map((entry, order) => ({ ...entry, order }))
}

export function setHomeCatalogItemEnabled(
  items: HomeCatalogItem[],
  key: string,
  enabled: boolean,
): HomeCatalogItem[] {
  return items.map((item) =>
    homeCatalogItemKey(item) === key ? { ...item, enabled } : item,
  )
}

export function setHomeCatalogItemTitle(
  items: HomeCatalogItem[],
  key: string,
  title: string,
): HomeCatalogItem[] {
  const trimmed = title.trim()
  return items.map((item) =>
    homeCatalogItemKey(item) === key ? { ...item, custom_title: trimmed } : item,
  )
}

export function addHomeCatalogCandidate(
  items: HomeCatalogItem[],
  candidate: HomeCatalogCandidate,
): HomeCatalogItem[] {
  const key = candidate.key
  if (items.some((item) => homeCatalogItemKey(item) === key)) {
    return setHomeCatalogItemEnabled(items, key, true)
  }
  return [...items, itemFromCandidate(candidate, items.length)]
}

export function parseHomeCatalogSettings(
  row: HomeCatalogSettingsRow | undefined,
): ParsedHomeCatalogSettings {
  const settingsJson = record(row?.settings_json) ?? {}
  return {
    items: normalizeHomeCatalogItems(settingsJson.items),
    settingsJson,
    hideUnreleasedContent: settingsJson.hide_unreleased_content === true,
  }
}

/** Update items without dropping top-level keys another client wrote. */
export function buildHomeCatalogSettingsJson(
  existing: Record<string, unknown> | undefined,
  items: HomeCatalogItem[],
  hideUnreleasedContent?: boolean,
): Record<string, unknown> {
  const next: Record<string, unknown> = Object.assign({}, existing)
  next.items = normalizeHomeCatalogItems(items)
  if (hideUnreleasedContent !== undefined) {
    next.hide_unreleased_content = hideUnreleasedContent
  }
  return next
}

export function homeCatalogItemLabel(
  item: HomeCatalogItem,
  candidates: HomeCatalogCandidate[],
  collectionNames: Map<string, string>,
): string {
  if (item.custom_title) return item.custom_title
  const key = homeCatalogItemKey(item)
  const candidate = candidates.find((entry) => entry.key === key)
  if (candidate?.catalogName) return candidate.catalogName
  if (item.is_collection) return collectionNames.get(item.collection_id) || item.collection_id
  return [item.type, item.catalog_id].filter(Boolean).join(' · ') || item.catalog_id
}

export function homeCatalogItemMeta(
  item: HomeCatalogItem,
  candidates: HomeCatalogCandidate[],
): string {
  const key = homeCatalogItemKey(item)
  const candidate = candidates.find((entry) => entry.key === key)
  if (item.is_collection) {
    return candidate?.catalogName
      ? `Collection · ${candidate.catalogName}`
      : `Collection · ${item.collection_id}`
  }
  const addon = candidate?.addonName || item.addon_id
  const type = item.type || 'catalog'
  return `${addon} · ${type}`
}

export function homeCatalogCandidateLabel(candidate: HomeCatalogCandidate): string {
  return candidate.isCollection
    ? `Collection · ${candidate.catalogName}`
    : `${candidate.addonName} · ${candidate.catalogName}`
}

export function homeCatalogCandidateMeta(candidate: HomeCatalogCandidate): string {
  return candidate.isCollection
    ? `Collection ${candidate.collectionId}`
    : `${candidate.type} · ${candidate.catalogId}`
}

export function streamBadgeSourceUrls(rulesJson: string): string[] {
  if (!rulesJson.trim()) return []
  try {
    const parsed = JSON.parse(rulesJson) as unknown
    const body = record(parsed)
    if (!body || !Array.isArray(body.imports)) return []
    return body.imports
      .map((raw) => {
        const item = record(raw)
        return item ? stringValue(item.sourceUrl) : ''
      })
      .filter(Boolean)
      .slice(0, STREAM_BADGE_IMPORT_LIMIT)
  } catch {
    return []
  }
}
