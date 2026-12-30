import { useRef } from 'react'
import type { ToolConflict } from '../lib/toolMerge'

const list = new Intl.ListFormat('en', { type: 'conjunction' })

/** Shown in the tool editor when the tool was saved elsewhere during an edit. */
export function ToolConflictCard({ updated, conflicts, onKeepMine, onUseLatest, onDiscard }: {
  updated: string[]
  conflicts: ToolConflict[]
  onKeepMine: (ids: string[]) => void
  onUseLatest: (id: string) => void
  onDiscard: () => void
}) {
  const card = useRef<HTMLDivElement>(null)
  // The pressed button goes away with its row; keep the keyboard here.
  const settle = (action: () => void) => {
    action()
    card.current?.focus()
  }
  const deciding = conflicts.length > 0
  const merged = updated.length > 0 ? `${deciding ? 'Shelf already added the' : 'Shelf added the'} changes to ${list.format(updated)}.` : ''
  return (
    <div ref={card} tabIndex={-1} className="warning-card edit-conflicts" role={deciding ? 'alert' : 'status'}>
      <div className="edit-conflicts-head">
        <p>
          <strong>This tool changed elsewhere.</strong>{' '}
          {deciding ? 'Choose what to keep, then save.' : `${merged} Your edits are kept.`}
        </p>
        <div className="edit-conflicts-actions">
          {conflicts.length > 1 && (
            <button type="button" className="btn btn-sm" onClick={() => settle(() => onKeepMine(conflicts.map((conflict) => conflict.id)))}>
              Keep all mine
            </button>
          )}
          <button type="button" className="btn btn-quiet btn-sm" onClick={onDiscard}>Discard my edits</button>
        </div>
      </div>
      {deciding && (
        <ul>
          {conflicts.map(({ id, label, mine, latest }) => (
            <li key={id}>
              <strong>{label}</strong>
              <dl>
                <div><dt>Mine</dt><dd>{mine || <em>Empty</em>}</dd></div>
                <div><dt>Latest</dt><dd>{latest || <em>Empty</em>}</dd></div>
              </dl>
              <div className="edit-conflicts-actions">
                <button type="button" className="btn btn-sm" aria-label={`Keep mine: ${label}`} onClick={() => settle(() => onKeepMine([id]))}>Keep mine</button>
                <button type="button" className="btn btn-sm" aria-label={`Use latest: ${label}`} onClick={() => settle(() => onUseLatest(id))}>Use latest</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {deciding && merged && <p className="field-hint">{merged}</p>}
    </div>
  )
}
