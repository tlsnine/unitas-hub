import { describe, expect, it } from 'vitest'
import { accentByKey, accents, defaultAccent, mix, themeFor, withAlpha } from '@/theme/tokens'

describe('accent palette', () => {
  it('offers the brand gold plus seven more choices', () => {
    expect(accents).toHaveLength(8)
    expect(defaultAccent.key).toBe('gold')
    expect(new Set(accents.map((accent) => accent.key)).size).toBe(8)
  })

  it('uses valid, distinct six-digit hex colours', () => {
    for (const accent of accents) {
      expect(accent.hex).toMatch(/^#[0-9a-f]{6}$/)
    }
    expect(new Set(accents.map((accent) => accent.hex)).size).toBe(8)
  })

  it('falls back to gold for an unknown or missing key', () => {
    expect(accentByKey('violet').key).toBe('violet')
    expect(accentByKey('nope').key).toBe('gold')
    expect(accentByKey(null).key).toBe('gold')
  })
})

describe('colour helpers', () => {
  it('turns a hex into an rgba tint', () => {
    expect(withAlpha('#f5b301', 0.14)).toBe('rgba(245, 179, 1, 0.14)')
    expect(withAlpha('#000000', 0.5)).toBe('rgba(0, 0, 0, 0.5)')
  })

  it('blends towards another colour and stays a valid hex', () => {
    expect(mix('#ffffff', '#000000', 0)).toBe('#ffffff')
    expect(mix('#ffffff', '#000000', 1)).toBe('#000000')
    expect(mix('#f5b301', '#000000', 1)).toBe('#000000')
    expect(mix('#3b2c05', '#000000', 0.5)).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe('theme for an accent', () => {
  it('drives the primary, link and selected-menu colours from the choice', () => {
    const violet = accents.find((accent) => accent.key === 'violet')!
    const theme = themeFor(violet)
    expect(theme.token?.colorPrimary).toBe(violet.hex)
    expect(theme.token?.colorLink).toBe(violet.hex)
    expect(theme.components?.Menu?.darkItemSelectedColor).toBe(violet.hex)
    expect(theme.components?.Menu?.darkItemSelectedBg).not.toBe(violet.hex)
  })

  it('keeps the non-accent tokens stable across choices', () => {
    const gold = themeFor(accents[0]!)
    const teal = themeFor(accents.find((accent) => accent.key === 'teal')!)
    expect(teal.token?.colorBgBase).toBe(gold.token?.colorBgBase)
    expect(teal.token?.colorText).toBe(gold.token?.colorText)
    expect(teal.components?.Layout?.siderBg).toBe(gold.components?.Layout?.siderBg)
  })
})
