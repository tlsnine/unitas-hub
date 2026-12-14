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

export type SettingValueKind = 'json_string_set' | 'csv_string_set'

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

export type ControlKind =
  | 'switch'
  | 'slider'
  | 'number'
  | 'select'
  | 'text'
  | 'color'
  | 'tags'
  | 'catalog-keys'
  | 'csv-multiselect'
  | 'json'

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
  valueKind?: SettingValueKind
  visibleWhen?: (settings: SettingsJson | undefined) => boolean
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
  'selected_layout',
  'startup_splash_enabled',
  'hero_catalog_key',
  'glass_sidepanel_enabled',
  'home_catalog_order_keys',
  'disabled_home_catalog_keys',
  'custom_catalog_titles',
  'remembered_library_source_mode',
  'remembered_watch_progress_source',
  'compose_highlighter_enabled',
])

/**
 * Values the TV keeps per device. Some are excluded by the TV sync service and
 * others are hardware-specific even when a legacy blob contains them. The
 * portal must not present these as remotely editable settings.
 */
const DEVICE_ONLY_KEYS = new Set([
  'player_preference',
  'internal_player_engine',
  'auto_switch_internal_player_on_error',
  'use_libass',
  'libass_render_type',
  'decoder_priority',
  'audio_output_channels',
  'maintain_original_audio_on_downmix',
  'downmix_normalization_enabled',
  'force_optical_passthrough',
  'audio_amplification_db',
  'center_mix_level_db',
  'persist_audio_amplification',
  'remember_audio_delay_per_device',
  'experimental_dv5_to_dv81_enabled',
  'experimental_dv7_to_dv81_preserve_mapping_enabled',
  'dv7_libdovi_mode_override',
  'strip_hdr10plus_sei',
  'resolution_matching_enabled',
  'external_player_forward_subtitles',
  'external_player_send_skip_segments',
  'use_parallel_connections',
  'buffer_engine_enabled',
  'parallel_network_enabled',
  'allow_large_target_buffer',
  'buffer_budget_managed',
  'parallel_connection_count',
  'parallel_chunk_size_mb',
  'parallel_chunk_size_kb',
  'enable_http2',
  'last_playback_diagnostics_json',
  'enable_buffer_logs',
  'resize_mode',
  'buffer_for_playback_ms',
  'buffer_for_playback_after_rebuffer_ms',
  'back_buffer_duration_ms',
  'retain_back_buffer_from_keyframe',
  'downmix_enabled',
  'tunneling_enabled',
  'audio_profile',
  'dsp_active_state_json',
  'dsp_custom_presets_json',
  'map_dv7_to_hevc',
  'dv7_handling_mode',
  'mpv_hardware_decode_mode',
  'frame_rate_matching',
  'frame_rate_matching_mode',
  'vod_cache_enabled',
  'vod_cache_size_mode',
  'vod_cache_size_mb',
  'min_buffer_ms',
  'max_buffer_ms',
  'target_buffer_size_mb',
  'nuvio_performance_mode_enabled',
])

function isDeviceOnlyKey(key: string): boolean {
  return DEVICE_ONLY_KEYS.has(key) || key.startsWith('migration_')
}

export function readSetting(
  settings: SettingsJson | undefined,
  feature: string,
  key: string,
): EncodedSetting | undefined {
  const value = settings?.features?.[feature]?.[key]
  return value && typeof value === 'object' ? (value as EncodedSetting) : undefined
}

export function fieldDefaults(field: SettingField): unknown {
  if (field.valueKind) return Array.isArray(field.default) ? field.default : []
  if (field.type === 'boolean') return Boolean(field.default)
  if (field.type === 'string_set') return Array.isArray(field.default) ? field.default : []
  if (field.type === 'int' || field.type === 'float' || field.type === 'long' || field.type === 'double') {
    return typeof field.default === 'number' ? field.default : 0
  }
  return typeof field.default === 'string' ? field.default : ''
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean)
  if (typeof value !== 'string') return []
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

export function readValue(settings: SettingsJson | undefined, field: SettingField): unknown {
  const encoded = readSetting(settings, field.feature, field.key)
  if (!encoded) return fieldDefaults(field)
  if (field.valueKind === 'json_string_set') {
    if (Array.isArray(encoded.value)) return stringList(encoded.value)
    try {
      const parsed = JSON.parse(String(encoded.value ?? '[]')) as unknown
      return stringList(parsed)
    } catch {
      return []
    }
  }
  if (field.valueKind === 'csv_string_set') return stringList(encoded.value)
  if (field.type === 'string_set') {
    return Array.isArray(encoded.value) ? (encoded.value as string[]) : []
  }
  return encoded.value
}

export function encodeSetting(
  type: SettingType,
  value: unknown,
  valueKind?: SettingValueKind,
): EncodedSetting {
  if (valueKind === 'json_string_set') {
    return {
      type: 'string',
      value: JSON.stringify(Array.isArray(value) ? [...new Set(value.map(String))] : []),
    }
  }
  if (valueKind === 'csv_string_set') {
    return {
      type: 'string',
      value: Array.isArray(value) ? [...new Set(value.map(String))].join(',') : '',
    }
  }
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
  feature[field.key] = encodeSetting(field.type, value, field.valueKind)
  return next
}

export function resetField(settings: SettingsJson | undefined, field: SettingField): SettingsJson {
  return patchSetting(settings, field, fieldDefaults(field))
}

export function resetFields(settings: SettingsJson | undefined, fields: SettingField[]): SettingsJson {
  return fields.reduce((next, field) => resetField(next, field), structuredClone(settings ?? {}))
}

export function isFieldVisible(
  field: SettingField,
  settings: SettingsJson | undefined,
): boolean {
  return field.visibleWhen ? field.visibleWhen(settings) : true
}

export function readStringSetting(
  settings: SettingsJson | undefined,
  feature: string,
  key: string,
): string {
  const value = readSetting(settings, feature, key)?.value
  return typeof value === 'string' ? value : ''
}

export function readBooleanSetting(
  settings: SettingsJson | undefined,
  feature: string,
  key: string,
  fallback: boolean,
): boolean {
  const value = readSetting(settings, feature, key)?.value
  return typeof value === 'boolean' ? value : fallback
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
  id: 'home-layout',
  title: 'Home layout',
  description:
    'Structure and hero presentation. The Modern/Grid/Classic layout style itself is device-local and set on the TV.',
  fields: [
    {
      feature: 'layout_settings',
      key: 'modern_landscape_posters_enabled',
      label: 'Landscape posters in Modern',
      description: 'Use wide artwork for the Modern home layout.',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'modern_hero_full_screen_backdrop',
      label: 'Full-screen hero backdrop',
      description: 'Let the Modern hero artwork use the full screen.',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'classic_focus_gradient_enabled',
      label: 'Classic focus gradient',
      description: 'Show the focus gradient in the Classic layout.',
      control: 'switch',
      type: 'boolean',
      default: false,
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
      key: 'hero_catalog_keys',
      label: 'Hero catalogs',
      description: 'Catalogs that can feed the hero in Grid and Classic layouts.',
      control: 'catalog-keys',
      type: 'string',
      valueKind: 'json_string_set',
      default: [],
    },
  ],
}

const HOME_CONTENT: SettingGroup = {
  id: 'home-content',
  title: 'Home content',
  description: 'What appears on the home screen, search, and sidebar.',
  fields: [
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
      key: 'modern_sidebar_blur_enabled',
      label: 'Blur behind the sidebar',
      control: 'switch',
      type: 'boolean',
      default: false,
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'modern_sidebar_enabled', false),
    },
    {
      feature: 'layout_settings',
      key: 'discover_location',
      label: 'Discover location',
      description: 'Where the Discover surface appears, if anywhere.',
      control: 'select',
      type: 'string',
      default: 'IN_SEARCH',
      options: [
        { label: 'Off', value: 'OFF' },
        { label: 'In search', value: 'IN_SEARCH' },
        { label: 'In sidebar', value: 'IN_SIDEBAR' },
      ],
    },
    {
      feature: 'layout_settings',
      key: 'poster_labels_enabled',
      label: 'Poster labels',
      description: 'Applies to Grid and Classic layouts.',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'catalog_addon_name_enabled',
      label: 'Show addon name on catalogs',
      description: 'Applies to Grid and Classic layouts.',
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
      key: 'hide_unreleased_content',
      label: 'Hide unreleased content',
      description: 'Also mirrored to the shared home catalog layout.',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'home_imdb_ratings_visibility',
      label: 'Home IMDb ratings',
      control: 'select',
      type: 'string',
      default: 'SHOW_ALL',
      options: [
        { label: 'Show ratings', value: 'SHOW_ALL' },
        { label: 'Hide ratings', value: 'HIDE_ALL' },
      ],
    },
    {
      feature: 'layout_settings',
      key: 'follow_addons_order',
      label: 'Follow addon order',
      description: 'Group and order collections around their addon blocks in the catalog editor.',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'memory_only_vertical_scroll',
      label: 'Memory-only vertical scroll',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'smooth_bring_into_view_enabled',
      label: 'Smooth bring-into-view',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'fast_horizontal_navigation_enabled',
      label: 'Fast horizontal navigation',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
  ],
}

const DETAIL_PAGE: SettingGroup = {
  id: 'detail-page',
  title: 'Detail page',
  description: 'Detail and episode presentation, trailers, and ratings.',
  fields: [
    {
      feature: 'layout_settings',
      key: 'episode_options_overlay_style',
      label: 'Episode options overlay',
      control: 'select',
      type: 'string',
      default: 'BLUR',
      options: [
        { label: 'Blur', value: 'BLUR' },
        { label: 'Artwork', value: 'ARTWORK' },
        { label: 'None', value: 'NONE' },
      ],
    },
    {
      feature: 'layout_settings',
      key: 'blur_unwatched_episodes',
      label: 'Blur unwatched episodes',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'detail_imdb_ratings_visibility',
      label: 'Episode ratings',
      control: 'select',
      type: 'string',
      default: 'SHOW_ALL',
      options: [
        { label: 'Show all', value: 'SHOW_ALL' },
        { label: 'Hide unwatched episodes', value: 'HIDE_UNWATCHED_EPISODES' },
        { label: 'Hide episode ratings', value: 'HIDE_EPISODES' },
        { label: 'Hide all ratings', value: 'HIDE_ALL' },
      ],
    },
    {
      feature: 'trailer_settings',
      key: 'trailer_enabled',
      label: 'Autoplay trailers',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'trailer_settings',
      key: 'trailer_delay_seconds',
      label: 'Trailer autoplay delay',
      control: 'slider',
      type: 'int',
      default: 7,
      min: 3,
      max: 15,
      step: 1,
      unit: 's',
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'trailer_settings', 'trailer_enabled', true),
    },
    {
      feature: 'layout_settings',
      key: 'detail_page_trailer_button_enabled',
      label: 'Show trailer button',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'prefer_external_meta_addon_detail',
      label: 'Prefer external meta add-on',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'show_full_release_date',
      label: 'Show full release date',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
  ],
}

const STREAMS: SettingGroup = {
  id: 'streams',
  title: 'Streams',
  description: 'Stream result badges and source-panel display.',
  fields: [
    {
      feature: 'stream_badge_settings',
      key: 'show_file_size_badges',
      label: 'Size badges',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'stream_badge_settings',
      key: 'show_addon_logo',
      label: 'Addon logo and name',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'stream_badge_settings',
      key: 'stream_badge_placement',
      label: 'Badge position',
      control: 'select',
      type: 'string',
      default: 'BOTTOM',
      options: [
        { label: 'Top', value: 'TOP' },
        { label: 'Bottom', value: 'BOTTOM' },
      ],
    },
    {
      feature: 'stream_badge_settings',
      key: 'stream_badge_rules',
      label: 'Fusion badge rules',
      description: 'Advanced JSON imported from Fusion badge sources.',
      control: 'json',
      type: 'string',
      default: '',
    },
  ],
}

const CONTINUE_WATCHING: SettingGroup = {
  id: 'continue-watching',
  title: 'Continue watching',
  description: 'The Continue Watching row and its card style.',
  fields: [
    {
      feature: 'layout_settings',
      key: 'continue_watching_enabled',
      label: 'Show Continue Watching',
      control: 'switch',
      type: 'boolean',
      default: true,
    },
    {
      feature: 'layout_settings',
      key: 'continue_watching_card_style',
      label: 'Card style',
      control: 'select',
      type: 'string',
      default: 'CARD',
      options: [
        { label: 'Card', value: 'CARD' },
        { label: 'Wide', value: 'WIDE' },
        { label: 'Poster', value: 'POSTER' },
      ],
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'continue_watching_enabled', true),
    },
    {
      feature: 'layout_settings',
      key: 'use_episode_thumbnails_in_cw',
      label: 'Use episode thumbnails',
      control: 'switch',
      type: 'boolean',
      default: true,
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'continue_watching_enabled', true) &&
        readStringSetting(settings, 'layout_settings', 'continue_watching_card_style') !== 'POSTER',
    },
    {
      feature: 'layout_settings',
      key: 'blur_continue_watching_next_up',
      label: 'Blur next-up artwork',
      control: 'switch',
      type: 'boolean',
      default: false,
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'continue_watching_enabled', true) &&
        readStringSetting(settings, 'layout_settings', 'continue_watching_card_style') !== 'POSTER' &&
        readBooleanSetting(settings, 'layout_settings', 'use_episode_thumbnails_in_cw', true),
    },
    {
      feature: 'layout_settings',
      key: 'next_up_from_furthest_episode',
      label: 'Next up from furthest episode',
      control: 'switch',
      type: 'boolean',
      default: true,
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'continue_watching_enabled', true),
    },
    {
      feature: 'layout_settings',
      key: 'show_unaired_next_up',
      label: 'Show unaired next up',
      control: 'switch',
      type: 'boolean',
      default: true,
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'continue_watching_enabled', true),
    },
    {
      feature: 'layout_settings',
      key: 'continue_watching_sort_mode',
      label: 'Sort order',
      control: 'select',
      type: 'string',
      default: 'DEFAULT',
      options: [
        { label: 'Default', value: 'DEFAULT' },
        { label: 'Streaming style', value: 'STREAMING_STYLE' },
        { label: 'Separate upcoming row', value: 'SPLIT_UPCOMING' },
      ],
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'continue_watching_enabled', true),
    },
  ],
}

const FOCUSED_POSTER: SettingGroup = {
  id: 'focused-poster',
  title: 'Focused poster',
  description: 'Expansion and trailer behaviour for focused cards.',
  fields: [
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
      max: 10,
      step: 1,
      unit: 's',
      visibleWhen: (settings) =>
        readBooleanSetting(
          settings,
          'layout_settings',
          'focused_poster_backdrop_expand_enabled',
          true,
        ),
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
      visibleWhen: (settings) =>
        readBooleanSetting(
          settings,
          'layout_settings',
          'focused_poster_backdrop_trailer_enabled',
          false,
        ),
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
      visibleWhen: (settings) =>
        readBooleanSetting(
          settings,
          'layout_settings',
          'focused_poster_backdrop_trailer_enabled',
          false,
        ),
    },
  ],
}

const POSTER_CARD: SettingGroup = {
  id: 'poster-card',
  title: 'Poster card',
  description: 'Card dimensions, depth effect, clearlogo, and custom posters.',
  fields: [
    {
      feature: 'layout_settings',
      key: 'poster_card_width_dp',
      label: 'Card width',
      control: 'select',
      type: 'int',
      default: 126,
      options: [
        { label: 'Compact (104)', value: '104' },
        { label: 'Dense (112)', value: '112' },
        { label: 'Standard (120)', value: '120' },
        { label: 'Balanced (126)', value: '126' },
        { label: 'Comfort (134)', value: '134' },
        { label: 'Large (140)', value: '140' },
      ],
    },
    {
      feature: 'layout_settings',
      key: 'poster_card_corner_radius_dp',
      label: 'Corner radius',
      control: 'select',
      type: 'int',
      default: 12,
      options: [
        { label: 'Sharp (0)', value: '0' },
        { label: 'Subtle (4)', value: '4' },
        { label: 'Classic (8)', value: '8' },
        { label: 'Rounded (12)', value: '12' },
        { label: 'Pill (16)', value: '16' },
      ],
    },
    {
      feature: 'layout_settings',
      key: 'always_show_landscape_clearlogo',
      label: 'Always show landscape clearlogo',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'custom_poster_url_pattern',
      label: 'Custom poster URL pattern',
      description: 'Leave empty to disable. Tokens are provided by the custom poster service.',
      control: 'text',
      type: 'string',
      default: '',
    },
    {
      feature: 'layout_settings',
      key: 'custom_poster_enabled_screens',
      label: 'Apply custom posters to',
      description: 'Clearing every screen means all screens, matching the TV default.',
      control: 'csv-multiselect',
      type: 'string',
      valueKind: 'csv_string_set',
      default: ['home', 'continue_watching', 'collections', 'library', 'search', 'details'],
      options: [
        { label: 'Home', value: 'home' },
        { label: 'Continue Watching', value: 'continue_watching' },
        { label: 'Collections', value: 'collections' },
        { label: 'Library', value: 'library' },
        { label: 'Search', value: 'search' },
        { label: 'Details', value: 'details' },
      ],
      visibleWhen: (settings) =>
        readStringSetting(settings, 'layout_settings', 'custom_poster_url_pattern').trim() !== '',
    },
    {
      feature: 'layout_settings',
      key: 'card_depth_enabled',
      label: 'Card depth effect',
      control: 'switch',
      type: 'boolean',
      default: false,
    },
    {
      feature: 'layout_settings',
      key: 'card_depth_edge_strength',
      label: 'Edge glow',
      control: 'slider',
      type: 'int',
      default: 28,
      min: 0,
      max: 100,
      step: 1,
      unit: '%',
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'card_depth_enabled', false),
    },
    {
      feature: 'layout_settings',
      key: 'card_depth_sheen_strength',
      label: 'Top sheen',
      control: 'slider',
      type: 'int',
      default: 10,
      min: 0,
      max: 100,
      step: 1,
      unit: '%',
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'card_depth_enabled', false),
    },
    {
      feature: 'layout_settings',
      key: 'card_depth_edge_coverage',
      label: 'Edge coverage',
      control: 'slider',
      type: 'int',
      default: 0,
      min: 0,
      max: 100,
      step: 1,
      unit: '%',
      visibleWhen: (settings) =>
        readBooleanSetting(settings, 'layout_settings', 'card_depth_enabled', false),
    },
    ...(
      [
        ['card_depth_posters_enabled', 'Depth on posters', true],
        ['card_depth_continue_watching_enabled', 'Depth on Continue Watching', true],
        ['card_depth_episode_cards_enabled', 'Depth on episode cards', true],
        ['card_depth_cast_enabled', 'Depth on cast', true],
        ['card_depth_trailers_enabled', 'Depth on trailers', true],
      ] as const
    ).map(
      ([key, label, defaultValue]): SettingField => ({
        feature: 'layout_settings',
        key,
        label,
        control: 'switch',
        type: 'boolean',
        default: defaultValue,
        visibleWhen: (settings) =>
          readBooleanSetting(settings, 'layout_settings', 'card_depth_enabled', false),
      }),
    ),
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

const TV_GROUPS = [
  EXPERIENCE,
  HOME_LAYOUT,
  HOME_CONTENT,
  DETAIL_PAGE,
  STREAMS,
  CONTINUE_WATCHING,
  FOCUSED_POSTER,
  POSTER_CARD,
  PLAYBACK,
  SUBTITLES,
  TRAKT,
]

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
      if (isDeviceOnlyKey(key)) continue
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
