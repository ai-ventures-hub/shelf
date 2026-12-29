/** Normalize user hex input to #rrggbb when valid; otherwise null. */
export function normalizeHex(input: string): string | null {
  const raw = input.trim()
  const match = raw.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
  if (!match) return null
  let hex = match[1]
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((c) => c + c)
      .join('')
  }
  return `#${hex.toLowerCase()}`
}

export function isHexColor(input: string): boolean {
  return normalizeHex(input) != null
}

/**
 * The value a finished edit stands for, or null to keep the previous one.
 * Unfinished hex is dropped. Hex with alpha, rgb() and the like pass through:
 * design tokens hold them.
 */
export function colorFromDraft(draft: string): string | null {
  const text = draft.trim()
  const hex = normalizeHex(text)
  if (hex) return hex
  if (/^#(?:[0-9a-f]{4}|[0-9a-f]{8})$/i.test(text)) return text
  return text.startsWith('#') || /^[0-9a-f]{1,8}$/i.test(text) ? null : text
}
