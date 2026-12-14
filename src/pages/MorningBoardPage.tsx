import { ChevronRight, FilePlus2, History, Inbox, Lightbulb, Palette, Play, Plug, RefreshCw, ShieldAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { LibrarySearch } from '../components/LibrarySearch'
import { outcomeLabel } from '../components/ReceiptHistory'
import { useLibrary } from '../hooks/useLibrary'
import { launchOriginLabel } from '../lib/launchOrigin'
import { errorText } from '../lib/errorText'
import { subscribeDataRefresh, visibleInterval } from '../lib/refreshTriggers'
import type { MorningEvent, MorningKind } from '../../shared/morning-board'

const KINDS = {
  launch: { label: 'Launch', icon: Play },
  gap: { label: 'Capability gap', icon: Lightbulb },
  design: { label: 'Design', icon: Palette },
  verification: { label: 'Verification', icon: ShieldAlert },
  client: { label: 'Connection', icon: Plug },
  draft: { label: 'Tool draft', icon: FilePlus2 },
} satisfies Record<MorningKind, { label: string; icon: typeof Play }>

function clientName(client: string) {
  if (client === 'shelf') return 'Shelf'
  if (client === 'mcp') return 'MCP agent'
  return launchOriginLabel({ kind: 'mcp', client }) || client
}

function describe(event: MorningEvent) {
  const source = event.client && clientName(event.client)
  const label = KINDS[event.kind].label
  if (event.kind === 'client') return { title: source || event.title, detail: 'Last request to Shelf' }
  if (event.kind === 'draft') return { title: event.title, detail: source ? `Proposed by ${source}` : label }
  if (event.outcome) return { title: event.title, detail: source ? `Launch · ${source}` : label }
  return { title: event.title, detail: `${label} · ${event.detail}` }
}

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const calendar = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

function byDay(events: MorningEvent[], today: Date) {
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const groups = new Map<string, MorningEvent[]>()
  for (const event of events) {
    const time = new Date(event.at)
    const day = time.toDateString()
    const key = day === today.toDateString() ? 'Today' : day === yesterday.toDateString() ? 'Yesterday' : calendar.format(time)
    const group = groups.get(key)
    if (group) group.push(event)
    else groups.set(key, [event])
  }
  return [...groups]
}

function ActivityRow({ event, removed }: { event: MorningEvent; removed: boolean }) {
  const { icon: Icon } = KINDS[event.kind]
  const { title, detail } = describe(event)
  const outcome = event.outcome
  const tone = outcome === 'running' ? 'success' : outcome === 'starting' ? 'warning' :
    outcome === 'stopped' ? 'neutral' : 'danger'
  const date = new Date(event.at)
  const content = (
    <>
      <time dateTime={event.at} title={date.toLocaleString()}>{clock.format(date)}</time>
      <span className="event-icon"><Icon size={17} aria-hidden /></span>
      <span className="event-copy">
        <strong>{title}</strong>
        <span>{detail}{removed && ' · Removed from library'}</span>
      </span>
      {outcome && <span className="status-pill" data-tone={tone}>{outcomeLabel(outcome)}</span>}
      {event.kind === 'draft' && <span className="status-pill" data-tone="warning">Pending approval</span>}
      {event.href && !removed && <ChevronRight size={16} aria-hidden />}
    </>
  )
  return (
    <li data-kind={event.kind} data-outcome={outcome}>
      {event.href && !removed ? <Link className="activity-row" to={event.href}>{content}</Link>
        : <div className="activity-row">{content}</div>}
    </li>
  )
}

/** Stores the board is built from; a change to any of them re-reads it. */
const BOARD_SOURCES = [
  'receipts.json',
  'capability-gaps.json',
  'design-profiles.json',
  'tool-drafts.json',
  'library.json',
] as const

/**
 * One timeline built from receipts, gaps, design drafts, verification,
 * client observations, and tool drafts. It does not write a new store.
 */
export function MorningBoardPage() {
  const [events, setEvents] = useState<MorningEvent[]>([])
  const { tools, loading: readingTools, loadFailed } = useLibrary()
  const [client, setClient] = useState('')
  const [kind, setKind] = useState('')
  const [query, setQuery] = useState('')
  const [today, setToday] = useState(() => new Date())
  useEffect(() => visibleInterval(() => setToday(new Date()), 60_000), [])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)

  const load = useCallback(async () => {
    const ticket = ++generation.current
    setLoading(true)
    try {
      const rows = await window.shelf.getActivityBoard()
      if (ticket !== generation.current) return
      setEvents(rows)
      setError(null)
    } catch (err: unknown) {
      if (ticket === generation.current) setError(errorText(err))
    } finally {
      if (ticket === generation.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    // Bursts (a launch writes a receipt, then its end) collapse into one read.
    let timer: number | undefined
    const soon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void load(), 250)
    }
    const offFiles = subscribeDataRefresh(BOARD_SOURCES, soon, { focus: false })
    const offReceipt = window.shelf?.onReceiptUpdate ? window.shelf.onReceiptUpdate(soon) : () => {}
    const offVerify = window.shelf?.onVerificationUpdate ? window.shelf.onVerificationUpdate(soon) : () => {}
    return () => {
      generation.current++
      window.clearTimeout(timer)
      offFiles()
      offReceipt()
      offVerify()
    }
  }, [load])

  const clients = useMemo(() => {
    const names = new Set(events.flatMap((event) => event.client ? [event.client] : []))
    // Keep the selected option visible if the last matching draft is removed.
    if (client) names.add(client)
    return [...names].sort()
  }, [events, client])
  const term = query.trim().toLowerCase()
  const filtered = !!(term || kind || client)
  const shown = events.filter((event) => {
    if (client && client !== event.client) return false
    if (kind && kind !== event.kind) return false
    if (!term) return true
    const { title, detail } = describe(event)
    return [title, detail, event.detail, KINDS[event.kind].label].join(' ').toLowerCase().includes(term)
  })
  const toolIds = new Set(tools.map((tool) => tool.id))
  function clear() {
    setQuery('')
    setKind('')
    setClient('')
  }

  return (
    <div className="review-page">
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <h1 className="page-title">Activity</h1>
          <p className="page-meta" role="status">
            {loading ? 'Loading activity…' : error ? 'Activity may be out of date.' :
              `${filtered ? shown.length + ' of ' : ''}${events.length} recent ${events.length === 1 ? 'event' : 'events'}`}
          </p>
        </div>
        <div className="review-actions">
          <button className="btn btn-quiet btn-icon" aria-label="Refresh activity" title="Refresh activity"
            disabled={loading} onClick={() => void load()}>
            <RefreshCw size={16} aria-hidden className={loading ? 'update-spinner' : undefined} />
          </button>
          <Link className="btn btn-quiet" to="/needs-you"><Inbox size={16} aria-hidden /> Needs you</Link>
        </div>
      </header>
      {error && (
        <div className="warning-card" role="alert">
          Could not read activity. {error}{' '}
          <button className="btn btn-quiet btn-sm" disabled={loading} onClick={() => void load()}>Try again</button>
        </div>
      )}
      {(events.length > 0 || filtered) && (
        <div className="toolbar" role="search" aria-label="Filter activity">
          <LibrarySearch label="Search activity" value={query} onChange={setQuery} />
          <select className="field-input" aria-label="Event type" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All events</option>
            {Object.entries(KINDS).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
          </select>
          <select className="field-input" aria-label="Source" value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">All sources</option>
            {clients.map((id) => <option key={id} value={id}>{clientName(id)}</option>)}
          </select>
          {filtered && <button className="btn btn-quiet btn-sm" onClick={clear}>Clear filters</button>}
        </div>
      )}
      {!shown.length && !loading && !error && (
        <div className="empty-state">
          <div>
            <History size={32} aria-hidden />
            <h2>{filtered ? 'No matching activity' : 'Nothing recorded yet'}</h2>
            <p>{filtered ? 'Try a different search, event type or source.' : 'Launches, connection activity and tool drafts will appear here.'}</p>
          </div>
        </div>
      )}
      {byDay(shown, today).map(([day, rows]) => (
        <section key={day} aria-label={day}>
          <div className="inbox-section-head"><h2>{day}</h2><span className="nav-count">{rows.length}</span></div>
          <ol className="activity-list panel">
            {rows.map((event) => <ActivityRow key={event.id} event={event}
              removed={!!event.toolId && !readingTools && !loadFailed && !toolIds.has(event.toolId)} />)}
          </ol>
        </section>
      ))}
    </div>
  )
}
