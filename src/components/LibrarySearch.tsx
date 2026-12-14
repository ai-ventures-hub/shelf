import { Search } from 'lucide-react'
import { useEffect, useRef } from 'react'

/** One search field per page, wired to Shelf's Find menu item. */
export function LibrarySearch({ label, title, value, onChange }: {
  label: string
  title?: string
  value: string
  onChange: (value: string) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => window.shelf?.onFocusSearch(() => {
    ref.current?.focus()
    ref.current?.select()
  }), [])

  return (
    <div className="library-search">
      <Search size={16} aria-hidden />
      <input ref={ref} type="search" className="search-input" aria-keyshortcuts="Meta+F"
        aria-label={label} title={title} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />
      {!value && <kbd aria-hidden>⌘F</kbd>}
    </div>
  )
}
