import { Activity, ArrowRight, Bot, Terminal, User } from 'lucide-react'
import { Link } from 'react-router-dom'
import { launchOriginLabel } from '../lib/launchOrigin'
import { formatRelativeTime } from '../lib/relativeTime'
import type { LogLine, Tool, ToolRuntimeState } from '../types'
import { LogTail } from './LogPanel'

export function ToolRuntimePanel({
  tool, state, showTail, logs, logError, reloadLogs,
}: {
  tool: Tool
  state?: ToolRuntimeState
  showTail: boolean
  logs: LogLine[]
  logError: string | null
  reloadLogs: () => void
}) {
  const status = state?.status ?? 'stopped'
  const origin = launchOriginLabel(state?.startedBy, { externalUnknown: state?.origin === 'external' })
  const OriginIcon = state?.startedBy?.kind === 'mcp' || state?.startedBy?.kind === 'gateway' ? Bot : User
  const message = state?.message
  const started = state?.startedAt || (status === 'stopped' ? tool.lastLaunchedAt : undefined)
  const port = state?.port ?? tool.port
  // Keep diagnostic messages even when the tool has no receipt. A coded failure
  // already shows the message and remedy in the alert above the panel.
  const showMessage = message && message !== 'Not started' && !state?.code
  return (
    <section className="panel" aria-labelledby="runtime-title">
      <div className="panel-header">
        <h2 className="panel-title" id="runtime-title"><Activity size={16} aria-hidden /> Runtime</h2>
        <Link className="detail-link" to={`/tools/${encodeURIComponent(tool.id)}/runs`}>
          {showTail ? 'View all output' : 'View runs and output'} <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      <div className="panel-body">
        <dl className="runtime-facts">
          {origin && <div>
            <dt>Started by</dt>
            <dd><OriginIcon size={15} aria-hidden /> {origin}</dd>
          </div>}
          <div>
            <dt>{status === 'stopped' ? 'Last launch' : 'Started'}</dt>
            <dd>{started
              ? <time dateTime={started} title={new Date(started).toLocaleString()}>{formatRelativeTime(started)}</time>
              : 'Not recorded'}</dd>
          </div>
          {port != null && <div>
            <dt>{state?.port != null ? 'Port' : 'Configured port'}</dt>
            <dd>{port}</dd>
          </div>}
          {state?.pid != null && <div><dt>Process ID</dt><dd>{state.pid}</dd></div>}
          {state?.exitCode != null && <div><dt>Exit code</dt><dd>{state.exitCode}</dd></div>}
        </dl>
        {showMessage && <p className="runtime-message">{message}</p>}
      </div>
      {showTail && (
        <div className="runtime-output">
          <h3 id="recent-output-title"><Terminal size={15} aria-hidden />
            {status === 'error' ? 'Last output' : 'Recent output'}
          </h3>
          {logError && <p role="alert">{logError} <button type="button" className="btn btn-quiet btn-sm" onClick={reloadLogs}>Retry</button></p>}
          {logs.length > 0
            ? <LogTail lines={logs} />
            : !logError && <p className="muted">No output available yet.</p>}
        </div>
      )}
    </section>
  )
}
