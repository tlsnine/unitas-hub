import { describe, expect, it } from 'vitest'
import {
  allFields,
  changedFields,
  colorToHex,
  encodeSetting,
  genericGroups,
  hexToColor,
  patchSetting,
  readSetting,
  readValue,
  settingsGroups,
  type SettingField,
  type SettingsJson,
} from '@/lib/settingsSchema'

function field(overrides: Partial<SettingField> = {}): SettingField {
  return {
    feature: 'player_settings',
    key: 'skip_intro_enabled',
    label: 'Skip intro',
    control: 'switch',
    type: 'boolean',
    default: true,
    ...overrides,
  }
}

const base: SettingsJson = {
  version: 1,
  features: {
    player_settings: {
      skip_intro_enabled: { type: 'boolean', value: false },
      subtitle_size: { type: 'int', value: 140 },
    },
    trakt_settings: {
      library_source_mode: { type: 'string', value: 'TRAKT' },
    },
  },
}

describe('settings helpers', () => {
  it('reads a stored value and falls back to the schema default', () => {
    expect(readValue(base, field())).toBe(false)
    expect(readValue(base, field({ key: 'still_watching_enabled' }))).toBe(true)
    expect(readSetting(base, 'player_settings', 'skip_intro_enabled')?.type).toBe('boolean')
  })

  it('patches one value without touching anything else', () => {
    const next = patchSetting(base, field(), true)

    expect(readValue(next, field())).toBe(true)
    expect(next.features?.player_settings?.subtitle_size).toEqual({ type: 'int', value: 140 })
    expect(next.features?.trakt_settings?.library_source_mode).toEqual({
      type: 'string',
      value: 'TRAKT',
    })
    expect(base.features?.player_settings?.skip_intro_enabled).toEqual({
      type: 'boolean',
      value: false,
    })
  })

  it('keeps unknown top-level keys and features', () => {
    const withExtra: SettingsJson = {
      ...base,
      future: { keep: true },
      features: { ...base.features, made_up_settings: { a: { type: 'int', value: 1 } } },
    }

    const next = patchSetting(withExtra, field(), true)

    expect(next.future).toEqual({ keep: true })
    expect(next.features?.made_up_settings).toEqual({ a: { type: 'int', value: 1 } })
  })

  it('creates a versioned blob when none exists', () => {
    const next = patchSetting(undefined, field(), true)

    expect(next.version).toBe(1)
    expect(next.features?.player_settings?.skip_intro_enabled).toEqual({
      type: 'boolean',
      value: true,
    })
  })

  it('counts only changed fields', () => {
    const fields = [field(), field({ key: 'subtitle_size', type: 'int', default: 120 })]
    expect(changedFields(base, base, fields)).toHaveLength(0)

    const draft = patchSetting(base, field(), true)
    expect(changedFields(base, draft, fields)).toEqual([field()])
  })

  it('encodes string sets as a sorted array', () => {
    expect(encodeSetting('string_set', ['outro', 'intro'])).toEqual({
      type: 'string_set',
      value: ['intro', 'outro'],
    })
  })

  it('round-trips Android ARGB colours', () => {
    expect(colorToHex(-1)).toBe('#ffffff')
    expect(colorToHex(0)).toBe('#00000000')
    expect(hexToColor('#ffffff')).toBe(-1)
    expect(hexToColor('#00000000')).toBe(0)
    expect(hexToColor('#ff0000')).toBe(-65536)
  })

  it('keeps the curated TV fields out of the generic groups and hides secrets', () => {
    const curated = settingsGroups('tv')
    const settings: SettingsJson = {
      version: 1,
      features: {
        player_settings: {
          skip_intro_enabled: { type: 'boolean', value: true },
          some_new_player_flag: { type: 'boolean', value: true },
        },
        debrid_settings: {
          torbox_api_key: { type: 'string', value: 'secret' },
          preferred_resolver: { type: 'string', value: 'torbox' },
        },
        layout_settings: { has_chosen_layout: { type: 'boolean', value: true } },
      },
    }

    const groups = genericGroups(settings, curated)
    const keys = allFields(groups).map((entry) => `${entry.feature}.${entry.key}`)

    expect(keys).toContain('player_settings.some_new_player_flag')
    expect(keys).toContain('debrid_settings.preferred_resolver')
    expect(keys).not.toContain('player_settings.skip_intro_enabled')
    expect(keys).not.toContain('debrid_settings.torbox_api_key')
    expect(keys).not.toContain('layout_settings.has_chosen_layout')
  })

  it('exposes the same curated fields for every profile loaded on TV', () => {
    const goals = settingsGroups('tv').map((group) => group.id)
    expect(goals).toEqual(['experience', 'layout', 'playback', 'subtitles', 'trakt'])
    expect(settingsGroups('desktop')).toHaveLength(0)
  })
})
