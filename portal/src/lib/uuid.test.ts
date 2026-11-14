import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { safeRandomUUID } from '@/lib/uuid'

describe('safeRandomUUID', () => {
  const originalCrypto = globalThis.crypto

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    Object.defineProperty(globalThis, 'crypto', {
      value: originalCrypto,
      writable: true,
      configurable: true,
    })
  })

  it('generates a valid UUID v4 using native crypto.randomUUID when available', () => {
    const id = safeRandomUUID()
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  })

  it('falls back to crypto.getRandomValues when crypto.randomUUID is not a function (HTTP LAN insecure context)', () => {
    // Simulate non-secure context where crypto.randomUUID is undefined
    const mockCrypto = {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 17 + 5) & 0xff
        return arr
      },
    }
    Object.defineProperty(globalThis, 'crypto', {
      value: mockCrypto,
      writable: true,
      configurable: true,
    })

    const id = safeRandomUUID()
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  })

  it('falls back to Math.random when crypto is undefined', () => {
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      writable: true,
      configurable: true,
    })

    const id = safeRandomUUID()
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  })
})
