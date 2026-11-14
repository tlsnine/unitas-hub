/**
 * Context-safe UUID v4 generator.
 *
 * crypto.randomUUID() is restricted to Secure Contexts (HTTPS and localhost).
 * When Unitas Hub runs on a home LAN over plain HTTP (e.g. http://192.168.0.x:8089),
 * modern browsers do not expose crypto.randomUUID (it is undefined).
 *
 * This helper safely falls back to crypto.getRandomValues if available (which is
 * available in non-secure contexts), or Math.random().
 */
export function safeRandomUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    // Per RFC 4122 section 4.4: set bits 4-7 of time_hi_and_version to 0100 (v4)
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
    // Set bits 6-7 of clock_seq_hi_and_reserved to 10
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80

    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}
