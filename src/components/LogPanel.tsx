import { ArrowDown } from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { LogLine } from '../types'

/** Rows rendered at once; earlier output stays in memory behind a button. */
const RENDER_STEP = 500
/** Distance from the bottom that still counts as "at the bottom". */
const BOTTOM_SLACK = 24
type StreamFilter = 'all' | LogLine['stream']

// Lines without an id (rare system notes) get a stable per-object key, so a
// buffer that trims its head never shifts every row's key.
const fallbackKeys = new WeakMap<LogLine, string>()
let fallbackSeq = 0
function keyFor(line: LogLine): string {
  if (line.id) return line.id
  let key = fallbackKeys.get(line)
  if (!key) {
    key = `line-${++fallbackSeq}`
    fallbackKeys.set(line, key)
  }
  return key
}

/** The run the newest line belongs to, where lines say so. */
function runOf(lines: LogLine[]): string | undefined {
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].runId) return lines[i].runId
  return undefined
}

/** Output that arrived after `held` was taken, as far as the buffer still has it. */
function linesSince(held: LogLine[], lines: LogLine[]): { fresh: LogLine[]; more: boolean } {
  const last = keyFor(held[held.length - 1])
  for (let i = lines.length - 1; i >= 0; i--) if (keyFor(lines[i]) === last) return { fresh: lines.slice(i + 1), more: false }
  // The buffer has since dropped everything held, and maybe newer lines too.
  return { fresh: lines, more: true }
}

const logTime = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

const LogRow = memo(function LogRow({ line, timestamps }: { line: LogLine; timestamps?: boolean }) {
  const time = timestamps ? Date.parse(line.at) : NaN
  return (
    <p className="log-line" data-stream={line.stream}>
      {Number.isFinite(time) && (
        <time dateTime={line.at} title={new Date(time).toLocaleString()}>{logTime.format(time)}</time>
      )}
      <span>{line.text}</span>
    </p>
  )
})

export function LogPanel({
  lines,
  timestamps = false,
  historical = false,
  emptyMessage = 'No output is available for this run. Shelf retains logs for the five most recent runs; older tools may have no recorded output.',
}: {
  lines: LogLine[]
  timestamps?: boolean
  historical?: boolean
  emptyMessage?: string
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [follow, setFollow] = useState(true)
  const [stream, setStream] = useState<StreamFilter>('all')
  const [query, setQuery] = useState('')
  const atBottom = useRef(true)
  const [renderCount, setRenderCount] = useState(RENDER_STEP)
  /** Output as it was when the reader paused. New lines wait behind a button. */
  const [heldLines, setHeld] = useState<LogLine[] | null>(null)
  const jump = useRef(false)
  /** Panel height before earlier rows are added above the reader. */
  const heightBefore = useRef<number | null>(null)

  // Held output ends with its run: a new run or another selection replaces it.
  const heldRun = heldLines ? runOf(heldLines) : undefined
  const currentRun = heldLines ? runOf(lines) : undefined
  const ended = Boolean(heldLines) && (historical || lines.length === 0 || Boolean(heldRun && currentRun && heldRun !== currentRun))
  const held = ended ? null : heldLines
  const visible = held ?? lines

  const stderrCount = useMemo(
    () => lines.reduce((count, line) => count + (line.stream === 'stderr' ? 1 : 0), 0),
    [lines],
  )
  const needle = query.trim().toLowerCase()
  const [filtered, waiting, more] = useMemo(() => {
    const matching = (all: LogLine[]) => stream === 'all' && !needle ? all : all.filter((line) => {
      if (stream !== 'all' && line.stream !== stream) return false
      if (needle && !line.text.toLowerCase().includes(needle)) return false
      return true
    })
    const since = held ? linesSince(held, lines) : { fresh: [], more: false }
    return [matching(visible), matching(since.fresh).length, since.more] as const
  }, [visible, held, lines, stream, needle])

  const hidden = Math.max(0, filtered.length - renderCount)
  const shown = hidden > 0 ? filtered.slice(hidden) : filtered
  const filtering = stream !== 'all' || Boolean(needle)

  // Follow only while the reader is already at the bottom; scrolling up to
  // read earlier output pauses it until they return.
  const rows = filtered.length
  const lastRow = rows ? keyFor(filtered[rows - 1]) : ''
  useLayoutEffect(() => {
    const el = panel.current
    if (el && (jump.current || (follow && atBottom.current))) el.scrollTop = el.scrollHeight
    jump.current = false
  }, [rows, lastRow, follow])

  // Earlier rows are added above; keep the row being read where it is.
  useLayoutEffect(() => {
    const el = panel.current
    if (el && heightBefore.current !== null) el.scrollTop += el.scrollHeight - heightBefore.current
    heightBefore.current = null
  }, [renderCount])

  useEffect(() => {
    if (!ended) return
    atBottom.current = true
    setHeld(null)
    if (follow && panel.current) panel.current.scrollTop = panel.current.scrollHeight
  }, [ended, follow])

  // With following off from the start, hold before rows begin to drop off.
  const full = !historical && !follow && !held && lines.length >= RENDER_STEP
  useEffect(() => {
    if (full) setHeld(lines)
  }, [full, lines])

  function showNew() {
    atBottom.current = true
    jump.current = true
    setHeld(follow ? null : lines)
    panel.current?.focus({ preventScroll: true })
  }

  // A new run (buffer emptied) starts from the default window again.
  useEffect(() => {
    if (lines.length === 0) setRenderCount(RENDER_STEP)
  }, [lines.length])

  return (
    <>
      <div className="log-toolbar">
        <div className="log-streams" role="group" aria-label="Filter log stream">
          {(['all', 'stderr', 'stdout', 'system'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              className={`log-stream-chip${stream === kind ? ' is-active' : ''}`}
              aria-pressed={stream === kind}
              onClick={() => setStream(kind)}
            >
              {kind === 'all'
                ? 'All'
                : kind === 'stderr'
                  ? `stderr${stderrCount > 0 ? ` (${stderrCount})` : ''}`
                  : kind}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="field-input log-filter-input"
          placeholder="Filter output…"
          aria-label="Filter output"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {!historical && <label className="log-follow">
          <input
            type="checkbox"
            checked={follow}
            onChange={(event) => {
              setFollow(event.target.checked)
              if (event.target.checked) atBottom.current = true
              setHeld(event.target.checked || lines.length === 0 ? null : lines)
            }}
          />{' '}
          Follow new output
        </label>}
      </div>
      <div className="log-frame"><div
        ref={panel}
        className="log-panel"
        role="log"
        aria-label="Run output"
        aria-live="off"
        tabIndex={0}
        onScroll={(event) => {
          const el = event.currentTarget
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_SLACK
          if (historical || !follow) return
          if (atBottom.current) setHeld(null)
          else if (!held && lines.length > 0) setHeld(lines)
        }}
      >
        {lines.length === 0 ? (
          <p className="log-line" data-stream="system">
            {emptyMessage}
          </p>
        ) : filtered.length === 0 ? (
          <p className="log-line" data-stream="system">
            No matching output lines.
          </p>
        ) : (
          <>
            {hidden > 0 ? (
              <button
                type="button"
                className="btn btn-quiet btn-sm log-earlier"
                onClick={() => {
                  heightBefore.current = panel.current?.scrollHeight ?? null
                  setRenderCount((count) => count + RENDER_STEP)
                }}
              >
                Show earlier output ({hidden} {hidden === 1 ? 'line' : 'lines'})
              </button>
            ) : null}
            {shown.map((line) => (
              <LogRow key={keyFor(line)} line={line} timestamps={timestamps} />
            ))}
          </>
        )}
      </div>
        {waiting > 0 && (
          <button type="button" className="btn btn-sm log-new" onClick={showNew}>
            <ArrowDown size={13} aria-hidden />{waiting.toLocaleString()}{more ? '+' : ''} new {waiting === 1 && !more ? 'line' : 'lines'}
          </button>
        )}
      </div>
      {filtering && visible.length > 0 ? (
        <p className="log-match-summary">
          Showing {filtered.length} of {visible.length} {visible.length === 1 ? 'line' : 'lines'}
        </p>
      ) : null}
    </>
  )
}

/** Last few lines of live or failed output, for the Overview. */
export function LogTail({ lines, count = 8 }: { lines: LogLine[]; count?: number }) {
  const panel = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  useLayoutEffect(() => {
    const el = panel.current
    if (el && follow.current) el.scrollTop = el.scrollHeight
  }, [lines])
  const tail = lines.slice(-count)
  if (tail.length === 0) return null
  return (
    <div ref={panel} className="log-panel log-tail" role="log" aria-labelledby="recent-output-title"
      aria-live="off" tabIndex={0}
      onScroll={({ currentTarget: el }) => {
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_SLACK
      }}
    >
      {tail.map((line) => (
        <LogRow key={keyFor(line)} line={line} timestamps />
      ))}
    </div>
  )
}
