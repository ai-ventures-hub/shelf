import { CheckCircle2, Circle, CircleDashed, CircleMinus, Clipboard, FolderPlus, Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LibrarySearch } from '../components/LibrarySearch'
import { OverflowMenu } from '../components/OverflowMenu'
import { useConfirm } from '../components/feedback/ConfirmDialog'
import { notify } from '../components/feedback/Toasts'
import { useCapabilityGaps } from '../hooks/useCapabilityGaps'
import { useLibrary } from '../hooks/useLibrary'
import { errorText } from '../lib/errorText'
import { gapStarterPath } from '../lib/gapLinks'
import { formatRelativeTime } from '../lib/relativeTime'
import type { CapabilityGap, CapabilityGapStatus } from '../types'

const statuses = {
  open: { label: 'Open', action: 'Reopen', icon: Circle },
  planned: { label: 'Planned', action: 'Move to planned', icon: CircleDashed },
  resolved: { label: 'Resolved', action: 'Mark resolved', icon: CheckCircle2 },
  dismissed: { label: 'Dismissed', action: 'Dismiss', icon: CircleMinus },
}
const filters = Object.keys(statuses) as CapabilityGapStatus[]
const limit = 200

function requests(gap: CapabilityGap) {
  return `${gap.occurrenceCount} ${gap.occurrenceCount === 1 ? 'request' : 'requests'}`
}

export function CapabilityGapsPage() {
  const [params, setParams] = useSearchParams()
  const selected = params.get('gap')
  const filter = filters.find(status => status === params.get('status')) ??
    (params.get('status') === 'all' || selected ? 'all' : 'open')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('requests')

  return (
    <div className="review-page">
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <h1 className="page-title">Capability gaps</h1>
          <p className="page-meta">Review unmet requests from agents and searches that found no tools.</p>
        </div>
      </header>
      <div className="gap-controls">
        <div className="section-switch" role="group" aria-label="Filter capability gaps">
          {[...filters, 'all' as const].map(status => (
            <button key={status} aria-pressed={filter === status}
              onClick={() => setParams({ status }, { replace: true })}>
              {status === 'all' ? 'All' : statuses[status].label}
            </button>
          ))}
        </div>
        <div className="toolbar">
          <LibrarySearch label="Search requests or capabilities" value={query} onChange={setQuery} />
          <select className="field-input" aria-label="Sort gaps" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="requests">Most requested</option>
            <option value="recent">Most recent</option>
          </select>
        </div>
      </div>
      <GapBrowser key={filter} filter={filter} selected={selected} query={query} sort={sort}
        clear={() => setQuery('')} select={gap => setParams({ status: filter, gap }, { replace: true })} />
    </div>
  )
}

function GapBrowser({ filter, selected, query, sort, clear, select }: {
  filter: CapabilityGapStatus | 'all'
  selected: string | null
  query: string
  sort: string
  clear: () => void
  select: (id: string) => void
}) {
  // Filter before the store applies its row limit, so older open gaps stay visible.
  const api = useCapabilityGaps({ status: filter === 'all' ? undefined : filter, limit })
  const { gaps, suggestions, loading, error, refresh } = api
  const { tools } = useLibrary()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const term = query.trim().toLowerCase()
  const matches = new Set(suggestions.map(s => s.gapId))
  const visible = gaps.filter(gap => [gap.task, gap.reason, gap.client, ...gap.capabilities]
    .some(value => value?.toLowerCase().includes(term)))
  if (sort === 'requests') visible.sort((a, b) => b.occurrenceCount - a.occurrenceCount)
  const gap = visible.find(g => g.id === selected) ?? visible[0]

  async function run(action: () => Promise<void>, message: string) {
    if (busy) return
    setBusy(true)
    try {
      await action()
      notify(message, { tone: 'success' })
    } catch (err) {
      notify(errorText(err), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (await confirm({
      title: 'Delete this capability gap?',
      message: `“${gap.task}” and its request history will be removed. An agent can record it again.`,
      confirmLabel: 'Delete gap',
      cancelLabel: 'Keep gap',
      danger: true,
    })) await run(() => api.remove(gap.id), 'Gap deleted.')
  }

  if (loading) return <p role="status">Loading requests…</p>
  if (error) return <div className="warning-card" role="alert">
    {error} <button className="btn btn-sm" onClick={() => void refresh()}>Retry</button>
  </div>
  if (!gap) return (
    <div className="empty-state">
      <div>
        <h2>{term ? 'No matching requests' : `No ${filter === 'all' ? '' : filter + ' '}capability gaps`}</h2>
        {term ? <button className="btn btn-quiet" onClick={clear}>Clear search</button> :
          <p>When a connected agent records a missing capability, it appears under Open.</p>}
      </div>
    </div>
  )

  const related = tools.filter(tool => gap.relatedToolIds.includes(tool.id))
  const proposed = suggestions.filter(s => s.gapId === gap.id)
  const capabilities = new URLSearchParams({ capabilities: gap.capabilities.join('\n') })
  const { label, icon: StatusIcon } = statuses[gap.status]
  return (
    <div>
      {selected && !gaps.some(item => item.id === selected) && filter === 'all' && (
        <p className="warning-card" role="status">The linked gap is no longer in this list. Showing the first matching gap instead.</p>
      )}
      {gaps.length === limit && <p className="field-hint">Showing the {limit} most recent gaps in this view.</p>}
      <div className="gap-browser">
        <section className="panel" aria-label="Requests">
          <div className="gap-list-count" role="status">{visible.length} {visible.length === 1 ? 'gap' : 'gaps'}</div>
          <div className="gap-options">
            {visible.map(item => {
              const { label, icon: Icon } = statuses[item.status]
              return (
                <button key={item.id} aria-pressed={gap.id === item.id} aria-controls="gap-details"
                  onClick={() => select(item.id)}>
                  <Icon className="gap-symbol" data-status={item.status} size={16} aria-label={label} />
                  <span>
                    <strong>{item.task}</strong>
                    <small>{requests(item)} · {formatRelativeTime(item.lastRequestedAt)}</small>
                    {matches.has(item.id) && <small className="gap-match"><Sparkles size={13} aria-hidden />Possible match</small>}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
        <article className="panel gap-detail" id="gap-details" key={gap.id} aria-labelledby="gap-heading">
          <div className="gap-detail-head">
            <span className="gap-symbol" data-status={gap.status}><StatusIcon size={16} aria-hidden />{label}</span>
            <OverflowMenu label="Update status" triggerLabel="Update status" items={[
              ...filters.filter(next => next !== gap.status).map(next => ({
                id: next, label: statuses[next].action, disabled: busy,
                onSelect: () => void run(() => api.updateStatus(gap.id, next), `Gap ${next === 'open' ? 'reopened' : next}.`),
              })),
              { id: 'delete', label: 'Delete gap', disabled: busy, danger: true, onSelect: () => void remove() },
            ]} />
          </div>
          <div>
            <h2 id="gap-heading" aria-live="polite">{gap.task}</h2>
            <p className="gap-reason">{gap.reason}</p>
            <div className="capability-chips">
              {gap.capabilities.map(cap => <span className="tag-chip" key={cap}>{cap}</span>)}
            </div>
          </div>
          <dl className="gap-meta">
            <div><dt>Requested</dt><dd>{requests(gap)}</dd></div>
            <div><dt>Last request</dt><dd title={new Date(gap.lastRequestedAt).toLocaleString()}>{formatRelativeTime(gap.lastRequestedAt)}</dd></div>
            <div><dt>Source</dt><dd>{gap.client || (gap.source === 'search' ? 'Search' : 'Agent')}{gap.client && gap.source === 'search' ? ' · search' : ''}</dd></div>
            {gap.suggestedAccess && <div><dt>Suggested access</dt><dd>{gap.suggestedAccess}</dd></div>}
          </dl>
          {!!related.length && <div className="gap-related">Related tools
            {related.map(tool => <Link key={tool.id} to={`/tools/${encodeURIComponent(tool.id)}`}>{tool.name}</Link>)}
          </div>}
          {!!gap.examples.length && <details className="gap-examples">
            <summary>Request examples ({gap.examples.length})</summary>
            <ul>{gap.examples.map((example, i) => (
              <li key={i}>{example.task} <span>· {new Date(example.at).toLocaleDateString()}</span></li>
            ))}</ul>
          </details>}
          {proposed.map(s => (
            <div className="gap-suggestion" key={s.toolId}>
              <p><Sparkles size={15} className="gap-suggestion-icon" aria-hidden /> <Link to={`/tools/${encodeURIComponent(s.toolId)}`}>{s.toolName}</Link> matches {s.matched.length} of {s.total} requested {s.total === 1 ? 'capability' : 'capabilities'} ({s.matched.join(', ')}).</p>
              <div className="gap-suggestion-actions">
                <button className="btn btn-primary btn-sm" disabled={busy}
                  onClick={() => void run(() => api.resolveWithTool(gap.id, s.toolId), `Resolved with ${s.toolName}.`)}>Resolve with this tool</button>
                <button className="btn btn-quiet btn-sm" disabled={busy}
                  onClick={() => void run(() => api.dismissSuggestion(gap.id, s.toolId), 'Suggestion dismissed.')}>Not a match</button>
              </div>
            </div>
          ))}
          <div className="gap-actions">
            <Link className={`btn btn-sm ${proposed.length ? 'btn-quiet' : 'btn-primary'}`} to={gapStarterPath(gap)}>
              <Plus size={15} aria-hidden />Start a new tool
            </Link>
            <Link className="btn btn-quiet btn-sm" to={`/tools/new?${capabilities}`}><FolderPlus size={15} aria-hidden />Add existing project</Link>
            <button className="btn btn-quiet btn-sm" disabled={busy}
              onClick={() => void run(async () => navigator.clipboard.writeText(await api.getBrief(gap.id)), 'Build brief copied.')}>
              <Clipboard size={14} aria-hidden />Copy brief
            </button>
          </div>
        </article>
      </div>
    </div>
  )
}
