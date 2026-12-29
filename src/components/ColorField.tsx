import { useState } from 'react'
import { colorFromDraft, normalizeHex } from '../lib/color'

/**
 * Swatch + hex text field matching the Lucide icon color controls.
 */
export function ColorField({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (hex: string) => void
}) {
  // Only hex-like values get the '#' treatment — agent/JSON-authored tokens
  // may hold rgb()/color-mix() strings, which must display verbatim.
  const hexLike = !value || /^#?[0-9a-fA-F]{3,8}$/.test(value)
  const display = !hexLike || value?.startsWith('#') ? value || '' : value ? `#${value}` : ''
  // What is being typed, until it is finished. Writing each keystroke back
  // through the value rewrote `#1e9` to `#11ee99` on the way to `#1e90ff`.
  const [draft, setDraft] = useState<string | null>(null)
  // A change that did not come from this field (an undo, a removed override)
  // replaces whatever was being typed.
  const [seen, setSeen] = useState(value)
  const [sent, setSent] = useState<string | null>(null)
  if (value !== seen) {
    setSeen(value)
    if (value !== sent) setDraft(null)
  }
  const send = (next: string) => {
    setSent(next)
    onChange(next)
  }
  const preview = normalizeHex(draft ?? display) || normalizeHex(display) || '#000000'

  const commit = () => {
    if (draft === null) return
    const next = colorFromDraft(draft)
    if (next !== null && next !== value) send(next)
    setDraft(null)
  }

  return (
    <label className="field color-field" htmlFor={id}>
      <span className="field-label">{label}</span>
      <div className="color-field-control">
        <input
          type="color"
          className="color-field-swatch"
          value={preview}
          aria-label={`${label} swatch`}
          onChange={(e) => {
            setDraft(null)
            send(e.target.value)
          }}
        />
        <input
          id={id}
          className="field-input color-field-hex"
          value={draft ?? display}
          spellCheck={false}
          placeholder="#ffffff"
          onChange={(e) => {
            const next = e.target.value
            setDraft(next)
            // Six digits are complete; three may be the start of six.
            const normalized = normalizeHex(next)
            if (normalized && next.trim().replace('#', '').length === 6) send(normalized)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            // Enter can submit the form without leaving the field.
            if (e.key === 'Enter') commit()
          }}
        />
      </div>
    </label>
  )
}
