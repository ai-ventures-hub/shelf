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

/**
 * Whether a CSS color reads as dark, or null when the notation is not one we
 * can judge (named colors, var(), color-mix()). Alpha is ignored.
 */
export function isDarkColor(value: string): boolean | null {
  const text = value.trim().toLowerCase()
  const short = /^#([0-9a-f]{3})[0-9a-f]?$/.exec(text)
  const hex = short ? short[1].replace(/./g, '$&$&') : /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(text)?.[1]
  const fromRgb = (r: number, g: number, b: number) => (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5
  if (hex) return fromRgb(...([0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]))

  const call = /^(rgb|hsl|lab|lch|oklab|oklch)a?\(([^()]*)\)$/.exec(text)
  if (!call) return null
  const parts = call[2].split(/[\s,/]+/).filter(Boolean)
  const numbers = parts.slice(0, 3).map(parseFloat)
  if (numbers.length < 3 || numbers.some(Number.isNaN)) return null
  const [a, b, c] = numbers
  switch (call[1]) {
    case 'rgb': {
      const channel = (n: number, i: number) => (parts[i].endsWith('%') ? n * 2.55 : n)
      return fromRgb(channel(a, 0), channel(b, 1), channel(c, 2))
    }
    case 'hsl':
      return c < 50
    case 'lab':
    case 'lch':
      return a < 50
    default:
      return (parts[0].endsWith('%') ? a / 100 : a) < 0.6
  }
}
