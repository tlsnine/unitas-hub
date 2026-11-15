import type { ThemeConfig } from 'antd'

/**
 * Accent choices for the portal. Gold is the brand default; the other seven are
 * picked to stay legible on the warm near-black surfaces (`#0b0b0d` / `#151417`)
 * and to remain distinguishable from each other at small sizes (swatch, menu
 * border, link).
 */
export interface AccentChoice {
  key: string
  label: string
  hex: string
}

export const accents: AccentChoice[] = [
  { key: 'gold', label: 'Gold', hex: '#f5b301' },
  { key: 'ember', label: 'Ember', hex: '#f2703a' },
  { key: 'rose', label: 'Rose', hex: '#e85c86' },
  { key: 'violet', label: 'Violet', hex: '#a97bff' },
  { key: 'indigo', label: 'Indigo', hex: '#5b7cfa' },
  { key: 'ice', label: 'Ice', hex: '#4fc3e8' },
  { key: 'teal', label: 'Teal', hex: '#22c1a4' },
  { key: 'moss', label: 'Moss', hex: '#86c232' },
]

export const defaultAccent = accents[0] as AccentChoice

export function accentByKey(key: string | null | undefined): AccentChoice {
  return accents.find((accent) => accent.key === key) ?? defaultAccent
}

function channels(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ]
}

/** `#f5b301` + 0.14 -> `rgba(245, 179, 1, 0.14)`, for tints and rings. */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Linear blend: weight 0 returns `from`, weight 1 returns `to`. */
export function mix(from: string, to: string, weight: number): string {
  const a = channels(from)
  const b = channels(to)
  const blend = a.map((value, index) => Math.round(value + (b[index]! - value) * weight))
  return `#${blend.map((value) => value.toString(16).padStart(2, '0')).join('')}`
}

/**
 * Resting boundary for an interactive control (ADR-0014).
 *
 * `colorBorder` is right for dividers and wrong as the only thing identifying a text
 * input: at #2b2924 it measures 1.26:1 against colorBgContainer, and WCAG 1.4.11 asks
 * 3:1 for the visual information that identifies a component. A near-black surface
 * makes that expensive — reaching 3:1 needs roughly #626262, so this is a Material-style
 * light outline rather than the near-invisible hairline the theme started with. It is
 * one token: if it reads too loud, change it here and every control follows.
 */
export const controlBorder = '#6f6755'

export const baseTokens: ThemeConfig['token'] = {
  colorSuccess: '#2f9e6f',
  colorWarning: '#e2a336',
  colorError: '#d9534f',
  colorBgBase: '#0e0e10',
  colorBgContainer: '#151417',
  colorBgElevated: '#1a1916',
  colorBgLayout: '#0e0e10',
  colorBorder: '#2b2924',
  colorBorderSecondary: '#211f1b',
  colorText: '#faf8f2',
  colorTextSecondary: '#b9b3a6',
  colorTextTertiary: '#8a8578',
  // ADR-0015: antd maps placeholders onto this token, so it must clear 4.5:1 as text.
  // It previously inherited colorTextQuaternary (#6b675e, 3.26:1), a value chosen for
  // disabled state.
  colorTextPlaceholder: '#8a8578',
  colorTextQuaternary: '#6b675e',
  borderRadius: 8,
  borderRadiusLG: 12,
  borderRadiusSM: 6,
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif',
  fontFamilyCode: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
  controlHeight: 36,
}

/** The whole theme for one accent, so a switch is a single re-render. */
export function themeFor(accent: AccentChoice): ThemeConfig {
  return {
    token: {
      ...baseTokens,
      colorPrimary: accent.hex,
      colorInfo: accent.hex,
      colorLink: accent.hex,
      colorLinkHover: mix(accent.hex, '#ffffff', 0.25),
    },
    components: {
      Layout: {
        siderBg: '#0b0b0d',
        headerBg: '#0e0e10',
        bodyBg: '#0e0e10',
      },
      Menu: {
        darkItemBg: '#0b0b0d',
        darkItemSelectedBg: mix(accent.hex, '#0b0b0d', 0.86),
        darkItemSelectedColor: accent.hex,
        darkItemColor: '#b9b3a6',
      },
      // Every input-like control takes the perceivable boundary (ADR-0014). Focus
      // keeps the accent, which already measures 7.39:1 against the surface.
      Input: { colorBorder: controlBorder, hoverBorderColor: accent.hex },
      InputNumber: { colorBorder: controlBorder, hoverBorderColor: accent.hex },
      Select: { colorBorder: controlBorder, hoverBorderColor: accent.hex },
      Table: {
        headerBg: '#151417',
        rowHoverBg: '#1a1916',
        borderColor: '#2b2924',
      },
      Card: {
        colorBgContainer: '#151417',
      },
    },
  }
}
