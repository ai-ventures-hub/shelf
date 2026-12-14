/**
 * Collection detail reuses LibraryPage filtering, plus membership management
 * and stack actions (start/stop every member).
 */
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Activity, ArrowRight, Bot, Layers, ListOrdered, Palette, Play, SlidersHorizontal, Square, X } from 'lucide-react'
import { LibraryPage } from './LibraryPage'
import { useConfirm } from '../components/feedback/ConfirmDialog'
import { errorText } from '../lib/errorText'
import { useDesignProfiles } from '../hooks/useDesignProfiles'
import { useLibrary } from '../hooks/useLibrary'
import { usePrefs } from '../hooks/usePrefs'
import { CollectionEditor } from '../components/CollectionEditor'
import { OverflowMenu } from '../components/OverflowMenu'
import type { Collection, CollectionActionResult } from '../types'

function summarizeStackResult(
  result: CollectionActionResult,
  action: 'start' | 'stop',
): string {
  const counts = new Map<string, number>()
  for (const r of result.results) {
    counts.set(r.outcome, (counts.get(r.outcome) || 0) + 1)
  }
  const parts: string[] = []
  const add = (outcome: string, label: string) => {
    const n = counts.get(outcome)
    if (n) parts.push(`${n} ${label}`)
  }
  if (action === 'start') {
    add('started', 'started')
    add('already_running', 'already running')
    add('failed', 'failed')
    add('blocked', 'blocked')
    add('skipped', 'skipped')
  } else {
    add('stopped', 'stopped')
    add('skipped_external', 'left running (not started by Shelf)')
    add('not_running', 'not running')
    add('failed', 'failed to stop')
  }
  const blocked = result.results.find((item) => item.outcome === 'blocked' && item.message)
  if (blocked?.message) parts.push(blocked.message)
  return parts.length ? parts.join(' · ') : 'Nothing to do.'
}

export function CollectionPage() {
  const { collectionId } = useParams()
  const { collections, loading, loadFailed, error, refresh } = useLibrary()
  const collection = collections.find(c => c.id === collectionId)
  if (loading && !collection) return <p role="status">Loading collection…</p>
  if (loadFailed) return (
    <div className="warning-card" role="alert">
      {error} <button className="btn btn-sm" onClick={() => void refresh()}>Retry</button>
    </div>
  )
  if (!collection) return (
    <div className="empty-state">
      <div>
        <h2>Collection not found</h2>
        <Link className="btn btn-primary" to="/">Back to library</Link>
      </div>
    </div>
  )
  // Do not carry edits, launch feedback or library filters across collections.
  return <CollectionDetail key={collection.id} collection={collection} />
}

function CollectionDetail({ collection }: { collection: Collection }) {
  const navigate = useNavigate()
  const { tools, states, refresh, deleteCollection } = useLibrary()
  const { prefs } = usePrefs()
  const { profiles } = useDesignProfiles()
  const confirm = useConfirm()
  const [editing, setEditing] = useState(false)
  const [stackBusy, setStackBusy] = useState<'start' | 'stop' | null>(null)
  const [summary, setSummary] = useState<{ text: string; failed: boolean } | null>(null)
  const byId = new Map(tools.map(tool => [tool.id, tool]))
  const members = collection.toolIds.flatMap(id => byId.get(id) ?? [])
  const running = members.filter(tool => states[tool.id]?.status === 'running').length
  const starting = members.filter(tool => states[tool.id]?.status === 'starting').length
  const profile = profiles.find(item => item.id === collection.designProfileId)
  const ordered = collection.stack?.ordered

  async function runStackAction(action: 'start' | 'stop') {
    setStackBusy(action)
    setSummary(null)
    try {
      const result =
        action === 'start'
          ? await window.shelf.startCollection(
              collection.id,
              // Same policy as single launches: simple mode heals busy ports.
              prefs.uiMode === 'simple' ? { onPortConflict: 'reassign' } : undefined,
            )
          : await window.shelf.stopCollection(collection.id)
      setSummary({
        text: summarizeStackResult(result, action),
        failed: result.results.some(item => item.outcome === 'failed' || item.outcome === 'blocked'),
      })
    } catch (err) {
      setSummary({ text: errorText(err), failed: true })
    } finally {
      setStackBusy(null)
      void refresh()
    }
  }

  async function remove() {
    if (!await confirm({
      title: `Delete collection “${collection.name}”?`,
      message: 'Tools stay in your library. The launch order and collection settings will be removed.',
      confirmLabel: 'Delete collection',
      cancelLabel: 'Keep collection',
      danger: true,
    })) return
    try {
      await deleteCollection(collection.id)
      navigate('/')
    } catch (err) {
      setSummary({ text: errorText(err), failed: true })
    }
  }

  return (
    <>
      <header className="page-header page-header-compact collection-header">
        <div className="page-header-copy">
          <h1 className="page-title">{collection.name}</h1>
          {collection.description && <p className="page-meta">{collection.description}</p>}
          <div className="collection-meta">
            <span><Layers size={15} aria-hidden />{members.length} {members.length === 1 ? 'tool' : 'tools'}</span>
            {!!members.length && <span className={running ? 'is-running' : undefined}>
              <Activity size={15} aria-hidden />{running} running{starting ? ` · ${starting} starting` : ''}
            </span>}
            {collection.designProfileId && (profile ?
              <Link to={`/design/${encodeURIComponent(profile.id)}`}><Palette size={15} aria-hidden />{profile.name}</Link> :
              <span>Missing design profile</span>)}
            {collection.origin === 'agent' && <span><Bot size={15} aria-hidden />From agent</span>}
          </div>
        </div>
        <div className="collection-actions">
          <button className="btn btn-quiet" disabled={!!stackBusy} onClick={() => setEditing(true)}>
            <SlidersHorizontal size={15} aria-hidden />Edit collection
          </button>
          {running + starting > 0 && (
            <button className="btn btn-quiet" disabled={!!stackBusy} onClick={() => void runStackAction('stop')}>
              <Square size={13} aria-hidden />{stackBusy === 'stop' ? 'Stopping…' : 'Stop stack'}
            </button>
          )}
          {members.length > running + starting && (
            <button className="btn btn-primary" disabled={!!stackBusy} onClick={() => void runStackAction('start')}>
              <Play size={15} aria-hidden />{stackBusy === 'start' ? 'Starting…' : ordered ? 'Start in order' : 'Start stack'}
            </button>
          )}
          <OverflowMenu label="Collection actions" size="md" items={[
            { id: 'add', label: 'Add tool to library', onSelect: () => navigate('/tools/new') },
            { id: 'delete', label: 'Delete collection', disabled: !!stackBusy, danger: true, onSelect: () => void remove() },
          ]} />
        </div>
      </header>
      {ordered && !!members.length && (
        <div className="launch-sequence">
          <ListOrdered size={16} aria-hidden /> Launch order
          {members.map((tool, index) => (
            <span key={tool.id}>
              {!!index && <ArrowRight size={14} aria-hidden />}
              <Link to={`/tools/${encodeURIComponent(tool.id)}`}>{tool.name}</Link>
            </span>
          ))}
        </div>
      )}
      {summary && (
        <div className={`collection-summary${summary.failed ? ' warning-card' : ''}`} role={summary.failed ? 'alert' : 'status'}>
          {summary.text}
          <button className="btn btn-quiet btn-icon btn-sm" aria-label="Dismiss result" onClick={() => setSummary(null)}><X size={15} aria-hidden /></button>
        </div>
      )}
      {editing && <CollectionEditor collection={collection} onClose={() => setEditing(false)} onSaved={() => {
        setEditing(false)
        setSummary(null)
      }} />}
      {members.length ? <LibraryPage mode="collection" /> : (
        <div className="empty-state">
          <div>
            <Layers size={32} aria-hidden />
            <h2>No tools in this collection</h2>
            <p>Group tools you use together and launch them in one step.</p>
            {tools.length ? <button className="btn btn-primary" onClick={() => setEditing(true)}>Choose tools</button>
              : <Link className="btn btn-primary" to="/tools/new">Add a tool to your library</Link>}
          </div>
        </div>
      )}
    </>
  )
}
