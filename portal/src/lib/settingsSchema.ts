/**
 * The settings blob is `{ version, features: { <feature>: { <key>: { type, value } } } }`
 * and is shared with the clients through `sync_push_profile_settings_blob_guarded`.
 *
 * Two rules make the portal safe to edit:
 *  - every write sends the WHOLE blob back (the client's import clears its
 *    DataStore and replays the blob, so a partial blob would erase settings);
 *  - only fields the operator touched are rewritten, and unknown keys/features
 *    are preserved byte-for-byte.
 */
export type SettingType = 'string' | 'boolean' | 'int' | 'long' | 'float' | 'double' | 'string_set'

export interface EncodedSetting {
  type: string
  value: unknown
}

export type FeatureSettings = Record<string, EncodedSetting>

export interface SettingsJson {
  version?: number
  features?: Record<string, FeatureSettings>
  [key: string]: unknown
}

export type ControlKind = 'switch' | 'slider' | 'number' | 'select' | 'text' | 'color' | 'tags'

export interface SettingField {
  feature: string
  key: string
  label: string
  description?: string
  control: ControlKind
  type: SettingType
  default: unknown
  min?: number
  max?: number
  step?: number
  unit?: string
  options?: { label: string; value: string }[]
}

export interface SettingGroup {
  id: string
  title: string
  description?: string
  fields: SettingField[]
}

// Third-party credentials are never synced (the clients exclude them); keep them
// out of the generic editor too so a legacy blob cannot leak them into the UI.
const SECRET_KEYS: Record<string, string[]> = {
  debrid_settings: ['torbox_api_key', 'premiumize_api_key', 'real_debrid_api_key'],
  mdblist_settings: ['mdblist_api_key'],
  animeskip_settings: ['animeskip_client_id'],
}

// Internal bookkeeping keys that are in the blob but meaningless to edit.
const HIDDEN_KEYS = new Set([
  'has_chosen_layout',
  'last_non_off_discover_location',
  'search_discover_enabled',
  'home_catalog_order_keys',
  'disabled_home_catalog_keys',
  'custom_catalog_titles',
  'remembered_library_source_mode',
  'remembered_watch_progress_source',
])

export function readSetting(
  settings: SettingsJson | undefined,
  feature: string,
  key: string,
): EncodedSetting | undefined {
  const value = settings?.features?.[feature]?.[key]
  return value && typeof value === 'object' ? (value as EncodedSetting) : undefined
}

function fieldDefaults(field: SettingField): unknown {
  if (field.type === 'boolean') return Boolean(field.default)
  if (field.type === 'string_set') return Array.isArray(field.default) ? field.default : []
  if (field.type === 'int' || field.type === 'float' || field.type === 'long' || field.type === 'double') {
    return typeof field.default === 'number' ? field.default : 0
  }
  return typeof field.default === 'string' ? field.default : ''
}

export function readValue(settings: SettingsJson | undefined, field: SettingField): unknown {
  const encoded = readSetting(settings, field.feature, field.key)
  if (!encoded) return fieldDefaults(field)
  if (field.type === 'string_set') {
    return Array.isArray(encoded.value) ? (encoded.value as string[]) : []
  }
  return encoded.value
}

export function encodeSetting(type: SettingType, value: unknown): EncodedSetting {
  if (type === 'boolean') return { type: 'boolean', value: Boolean(value) }
  if (type === 'string_set') {
    return { type: 'string_set', value: Array.isArray(value) ? [...value].map(String).sort() : [] }
  }
  if (type === 'string') return { type: 'string', value: String(value ?? '') }
  if (type === 'int' || type === 'long') return { type, value: Math.round(Number(value ?? 0)) }
  return { type, value: Number(value ?? 0) }
}

export function patchSetting(
  settings: SettingsJson | undefined,
  field: SettingField,
  value: unknown,
): SettingsJson {
  const next: SettingsJson = structuredClone(settings ?? {}) as SettingsJson
  next.version = typeof next.version === 'number' ? next.version : 1
  const features = (next.features ??= {})
  const feature = (features[field.feature] ??= {})
  feature[field.key] = encodeSetting(field.type, value)
  return next
}

function normalized(value: unknown): string {
  if (Array.isArray(value)) return JSON.stringify([...value].map(String).sort())
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return JSON.stringify(value ?? null)
}

export function isChanged(settings: SettingsJson | undefined, draft: SettingsJson | undefined, field: SettingField): boolean {
  return normalized(readValue(settings, field)) !== normalized(readValue(draft, field))
}

export function changedFields(
  settings: SettingsJson | undefined,
  draft: SettingsJson | undefined,
  fields: SettingField[],
): SettingField[] {
  return fields.filter((field) => isChanged(settings, draft, field))
}

// Android stores subtitle colours as signed ARGB ints.
export function colorToHex(value: unknown): string {
  const int = Number(value ?? 0)
  const unsigned = int >>> 0
  const alpha = (unsigned >>> 24) & 0xff
  const red = (unsigned >>> 16) & 0xff
  const green = (unsigned >>> 8) & 0xff
  const blue = unsigned & 0xff
  const pad = (part: number) => part.toString(16).padStart(2, '0')
  const rgb = `#${pad(red)}${pad(green)}${pad(blue)}`
  return alpha === 0xff ? rgb : `${rgb}${pad(alpha)}`
}

export function hexToColor(hex: string): number {
  const cleaned = hex.replace('#', '')
  if (cleaned.length === 8) {
    return Number.parseInt(cleaned, 16) | 0
  }
  const rgb = Number.parseInt(cleaned.slice(0, 6).padEnd(6, '0'), 16)
  return ((0xff << 24) | rgb) | 0
}

export function humanizeKey(key: string): string {
  const text = key
    .replace(/^v\d+_?/, '')
    .replace(/_/g, ' ')
    .trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : key
}

const EXPERIENCE: SettingGroup = {
  id: 'experience',
  title: 'Experience',
  description: 'How much of the TV interface is shown.',
  fields: [
    {
      feature: 'experience_settings',
      key: 'mode',
      label: 'Mode',
      description: 'Essential hides advanced menus; Advanced exposes every setting and layout option.',
      control: 'select',
      type: 'string',
      default: 'ESSENTIAL',
      options: [
        { label: 'Essential', value: 'ESSENTIAL' },
        { label: 'Advanced', value: 'ADVANCED' },
      ],
    },
  ],
}

const HOME_LAYOUT: SettingGroup = {
  id: 'layout',
  title: 'Home layout',
  description: 'Rows, focus behaviour and card labels on the TV home screen.',
  fields: [
    {
      feature: 'layout_settings',
      key: 'selected_layout',
      label: 'Layout',
      control: 'select',
      type: 'string',
      default: 'MODERN',
      options: [
        { label: 'Modern', value: 'MODERN' },
        { label: 'Grid', value: 'GRID' },
        { label: 'Classic', value: 'CLASSIC' },
      ],
    },
    {
      feature: 'layout_settings',
      key: 'continue_watching_enabled',
      label: 'Continue watching row',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'hero_section_enabled',
      label: 'Hero section',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'poster_labels_enabled',
      label: 'Poster labels',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'catalog_addon_name_enabled',
      label: 'Show addon name on catalogs',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'catalog_type_suffix_enabled',
      label: 'Show catalog type suffix',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'sidebar_collapsed_by_default',
      label: 'Collapse the sidebar by default',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'modern_sidebar_enabled',
      label: 'Glass sidebar',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'focused_poster_backdrop_expand_enabled',
      label: 'Expand the focused card',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'focused_poster_backdrop_expand_delay_seconds',
      label: 'Expansion delay',
      control: 'slider',
      type: 'int',
      default: 3,
      min: 0,
      max: 15,
      step: 1,
      unit: 's',
    },
    {
      feature: 'layout_settings',
      key: 'focused_poster_backdrop_trailer_enabled',
      label: 'Play trailers on focus',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'focused_poster_backdrop_trailer_muted',
      label: 'Mute focus trailers',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'focused_poster_backdrop_trailer_playback_target',
      label: 'Focus trailer target',
      control: 'select',
      type: 'string',
      default: 'HERO_MEDIA',
      options: [
        { label: 'Expanded card', value: 'EXPANDED_CARD' },
        { label: 'Hero media', value: 'HERO_MEDIA' },
      ],
    },
  ],
}

const PLAYBACK: SettingGroup = {
  id: 'playback',
  title: 'Playback',
  description: 'Player behaviour, next episode and skip handling. Device-specific playback engines stay on the device.',
  fields: [
    { feature: 'player_settings', key: 'skip_intro_enabled', label: 'Skip intro prompt', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'parental_guide_enabled', label: 'Parental guide prompt', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'pause_overlay_enabled', label: 'Pause overlay', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'osd_clock_enabled', label: 'Clock in the player', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'loading_overlay_enabled', label: 'Loading overlay', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'show_player_loading_status', label: 'Show loading status text', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'playback_issue_reports_enabled', label: 'Playback issue reports', control: 'switch', type: 'boolean', default: false },
    { feature: 'player_settings', key: 'skip_silence', label: 'Skip silence', control: 'switch', type: 'boolean', default: false },
    {
      feature: 'player_settings',
      key: 'auto_skip_segment_types',
      label: 'Auto-skip segments',
      description: 'Segments skipped without asking.',
      control: 'tags',
      type: 'string_set',
      default: [],
      options: [
        { label: 'Intro', value: 'intro' },
        { label: 'Recap', value: 'recap' },
        { label: 'Outro', value: 'outro' },
        { label: 'Movie credits', value: 'movie-credits' },
      ],
    },
    {
      feature: 'player_settings',
      key: 'preferred_audio_language',
      label: 'Preferred audio language',
      description: 'A language code such as en, de, or device for the device locale.',
      control: 'text',
      type: 'string',
      default: 'device',
    },
    {
      feature: 'player_settings',
      key: 'secondary_preferred_audio_language',
      label: 'Secondary audio language',
      control: 'text',
      type: 'string',
      default: '',
    },
    {
      feature: 'player_settings',
      key: 'stream_auto_play_mode',
      label: 'Stream selection',
      control: 'select',
      type: 'string',
      default: 'MANUAL',
      options: [
        { label: 'Manual', value: 'MANUAL' },
        { label: 'First stream', value: 'FIRST_STREAM' },
        { label: 'Regex match', value: 'REGEX_MATCH' },
      ],
    },
    {
      feature: 'player_settings',
      key: 'stream_auto_play_source',
      label: 'Stream source',
      control: 'select',
      type: 'string',
      default: 'ALL_SOURCES',
      options: [
        { label: 'All sources', value: 'ALL_SOURCES' },
        { label: 'Installed addons only', value: 'INSTALLED_ADDONS_ONLY' },
        { label: 'Enabled plugins only', value: 'ENABLED_PLUGINS_ONLY' },
      ],
    },
    {
      feature: 'player_settings',
      key: 'stream_auto_play_regex',
      label: 'Stream regex',
      description: 'Used when stream selection is Regex match.',
      control: 'text',
      type: 'string',
      default: '',
    },
    { feature: 'player_settings', key: 'stream_auto_play_next_episode_enabled', label: 'Auto-play next episode', control: 'switch', type: 'boolean', default: false },
    { feature: 'player_settings', key: 'stream_auto_play_next_episode_fallback_enabled', label: 'Next episode fallback', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'stream_auto_play_timeout_seconds', label: 'Auto-play countdown', control: 'slider', type: 'int', default: 3, min: 1, max: 30, step: 1, unit: 's' },
    { feature: 'player_settings', key: 'preload_next_episode_sources', label: 'Preload next episode sources', control: 'switch', type: 'boolean', default: false },
    { feature: 'player_settings', key: 'stream_reuse_last_link_enabled', label: 'Reuse the last working link', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'stream_reuse_last_link_cache_hours', label: 'Reused link lifetime', control: 'number', type: 'int', default: 1, min: 1, max: 168, step: 1, unit: 'h' },
    { feature: 'player_settings', key: 'post_play_recommendations_enabled', label: 'Post-play recommendations', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'post_play_movie_threshold_percent', label: 'Movie post-play threshold', control: 'slider', type: 'int', default: 96, min: 50, max: 100, step: 1, unit: '%' },
    { feature: 'player_settings', key: 'still_watching_enabled', label: 'Are you still watching?', control: 'switch', type: 'boolean', default: false },
    { feature: 'player_settings', key: 'still_watching_episode_threshold', label: 'Episodes before the prompt', control: 'number', type: 'int', default: 3, min: 2, max: 10, step: 1 },
    {
      feature: 'player_settings',
      key: 'next_episode_threshold_mode',
      label: 'Next episode trigger',
      control: 'select',
      type: 'string',
      default: 'PERCENTAGE',
      options: [
        { label: 'Percentage watched', value: 'PERCENTAGE' },
        { label: 'Minutes before the end', value: 'MINUTES_BEFORE_END' },
      ],
    },
    { feature: 'player_settings', key: 'next_episode_threshold_percent_v2', label: 'Next episode at', control: 'slider', type: 'float', default: 99, min: 50, max: 100, step: 1, unit: '%' },
    { feature: 'player_settings', key: 'next_episode_threshold_minutes_before_end_v2', label: 'Next episode before the end', control: 'slider', type: 'float', default: 2, min: 0, max: 15, step: 0.5, unit: 'min' },
  ],
}

const SUBTITLES: SettingGroup = {
  id: 'subtitles',
  title: 'Subtitles',
  description: 'Language, styling and HDR handling for subtitles on this profile.',
  fields: [
    { feature: 'player_settings', key: 'subtitle_preferred_language', label: 'Preferred language', control: 'text', type: 'string', default: 'en' },
    { feature: 'player_settings', key: 'subtitle_secondary_language', label: 'Secondary language', control: 'text', type: 'string', default: '' },
    { feature: 'player_settings', key: 'subtitle_use_forced_subtitles', label: 'Use forced subtitles', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'subtitle_show_only_preferred_languages', label: 'Only preferred languages', control: 'switch', type: 'boolean', default: false },
    { feature: 'player_settings', key: 'subtitle_strip_sdh', label: 'Strip SDH', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'subtitle_size', label: 'Text size', control: 'slider', type: 'int', default: 120, min: 50, max: 200, step: 5, unit: '%' },
    { feature: 'player_settings', key: 'subtitle_vertical_offset', label: 'Vertical offset', control: 'slider', type: 'int', default: 5, min: -20, max: 50, step: 1, unit: '%' },
    { feature: 'player_settings', key: 'subtitle_bold', label: 'Bold', control: 'switch', type: 'boolean', default: false },
    { feature: 'player_settings', key: 'subtitle_outline_enabled', label: 'Outline', control: 'switch', type: 'boolean', default: true },
    { feature: 'player_settings', key: 'subtitle_outline_width', label: 'Outline width', control: 'slider', type: 'int', default: 2, min: 1, max: 5, step: 1 },
    { feature: 'player_settings', key: 'subtitle_text_color', label: 'Text colour', control: 'color', type: 'int', default: -1 },
    { feature: 'player_settings', key: 'subtitle_background_color', label: 'Background colour', control: 'color', type: 'int', default: 0 },
    { feature: 'player_settings', key: 'subtitle_outline_color', label: 'Outline colour', control: 'color', type: 'int', default: -16777216 },
    { feature: 'player_settings', key: 'subtitle_hdr_style_enabled', label: 'HDR subtitle style', control: 'switch', type: 'boolean', default: false },
    { feature: 'player_settings', key: 'subtitle_hdr_brightness', label: 'HDR brightness', control: 'slider', type: 'int', default: 40, min: 0, max: 100, step: 1, unit: '%' },
    { feature: 'player_settings', key: 'subtitle_hdr_dim_player_controls', label: 'Dim player controls on HDR', control: 'switch', type: 'boolean', default: false },
    {
      feature: 'player_settings',
      key: 'subtitle_organization_mode',
      label: 'Subtitle organisation',
      control: 'select',
      type: 'string',
      default: 'NONE',
      options: [
        { label: 'None', value: 'NONE' },
        { label: 'By language', value: 'BY_LANGUAGE' },
        { label: 'By addon', value: 'BY_ADDON' },
      ],
    },
  ],
}

const TRAKT: SettingGroup = {
  id: 'trakt',
  title: 'Trakt',
  description: 'Which source the TV trusts for the library and resume points.',
  fields: [
    {
      feature: 'trakt_settings',
      key: 'library_source_mode',
      label: 'Library source',
      control: 'select',
      type: 'string',
      default: 'LOCAL',
      options: [
        { label: 'Device library', value: 'LOCAL' },
        { label: 'Trakt', value: 'TRAKT' },
      ],
    },
    {
      feature: 'trakt_settings',
      key: 'watch_progress_source',
      label: 'Watch progress source',
      control: 'select',
      type: 'string',
      default: 'NUVIO_SYNC',
      options: [
        { label: 'Unitas sync', value: 'NUVIO_SYNC' },
        { label: 'Trakt', value: 'TRAKT' },
      ],
    },
  ],
}

const TV_GROUPS = [EXPERIENCE, HOME_LAYOUT, PLAYBACK, SUBTITLES, TRAKT]

/** Curated controls per platform. Other keys still render generically. */
export function settingsGroups(platform: string): SettingGroup[] {
  return platform === 'tv' ? TV_GROUPS : []
}

function controlForType(type: SettingType): ControlKind {
  if (type === 'boolean') return 'switch'
  if (type === 'string_set') return 'tags'
  if (type === 'int' || type === 'long' || type === 'float' || type === 'double') return 'number'
  return 'text'
}

function normalizeType(type: unknown): SettingType {
  return type === 'boolean' ||
    type === 'int' ||
    type === 'long' ||
    type === 'float' ||
    type === 'double' ||
    type === 'string_set'
    ? type
    : 'string'
}

/**
 * Everything in the blob that the curated schema does not cover (or all of it on
 * desktop/mobile), rendered from the encoded type.
 */
export function genericGroups(settings: SettingsJson | undefined, curated: SettingGroup[]): SettingGroup[] {
  const covered = new Set(
    curated.flatMap((group) => group.fields.map((field) => `${field.feature}.${field.key}`)),
  )
  const groups: SettingGroup[] = []
  for (const [feature, entries] of Object.entries(settings?.features ?? {})) {
    const fields: SettingField[] = []
    for (const [key, encoded] of Object.entries(entries ?? {})) {
      if (covered.has(`${feature}.${key}`)) continue
      if (HIDDEN_KEYS.has(key)) continue
      if (SECRET_KEYS[feature]?.includes(key)) continue
      const type = normalizeType((encoded as EncodedSetting | undefined)?.type)
      fields.push({
        feature,
        key,
        label: humanizeKey(key),
        control: controlForType(type),
        type,
        default: type === 'boolean' ? false : type === 'string_set' ? [] : type === 'string' ? '' : 0,
      })
    }
    if (fields.length) {
      fields.sort((a, b) => a.label.localeCompare(b.label))
      groups.push({
        id: `generic-${feature}`,
        title: humanizeKey(feature.replace(/_settings$/, '')),
        description: 'Other synced settings for this platform.',
        fields,
      })
    }
  }
  return groups.sort((a, b) => a.title.localeCompare(b.title))
}

export function allFields(groups: SettingGroup[]): SettingField[] {
  return groups.flatMap((group) => group.fields)
}
