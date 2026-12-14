import { gapStarterPath } from '../lib/gapLinks'
import { AlertCircle, CheckCircle2, FileCheck2, History, Lightbulb, Play, ScrollText } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DraftReviewList } from '../components/DraftReviewList'
import { ToolIcon } from '../components/ToolIcon'
import { notify } from '../components/feedback/Toasts'
import { useCapabilityGaps } from '../hooks/useCapabilityGaps'
import { useLibrary } from '../hooks/useLibrary'
import { useToolDrafts } from '../hooks/useToolDrafts'
import { useUiMode } from '../hooks/useUiMode'
import { errorText } from '../lib/errorText'
import { friendlyLaunchError } from '../lib/launchErrorCopy'
import { formatRelativeTime } from '../lib/relativeTime'

export function NeedsYouPage() {
  const library = useLibrary()
  const { drafts, loading: draftsLoading, error: draftError, refresh: refreshDrafts } = useToolDrafts()
  const { isDeveloper } = useUiMode()
  const requests = useCapabilityGaps({ status: 'open', limit: 200, enabled: isDeveloper, withSuggestions: false })
  const [launching, setLaunching] = useState<string | null>(null)
  const failed = library.tools.filter((tool) => library.states[tool.id]?.status === 'error')
  const gaps = isDeveloper ? requests.gaps : []
  const count = failed.length + drafts.length + gaps.length
  const loading = library.loading || draftsLoading || (isDeveloper && requests.loading)
  const errors = [
    { label: 'tools', error: library.loadFailed && (library.error || 'Library unavailable.'), retry: library.refresh },
    { label: 'drafts', error: draftError, retry: refreshDrafts },
    { label: 'capability gaps', error: isDeveloper && requests.error, retry: requests.refresh },
  ].filter((source) => source.error)

  async function retryTool(toolId: string, reassignPort: boolean) {
    setLaunching(toolId)
    try {
      await library.startTool(toolId, reassignPort ? { onPortConflict: 'reassign' } : undefined)
    } catch (err) {
      notify(errorText(err), { tone: 'error' })
    } finally {
      setLaunching(null)
    }
  }

  return (
    <div className="review-page">
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <h1 className="page-title">Needs you</h1>
          <p className="page-meta" role="status">
            {loading ? 'Checking for updates…' : errors.length ? 'Some items may be out of date.' :
              count ? `${count} ${count === 1 ? 'item needs' : 'items need'} your attention` : 'You’re up to date.'}
          </p>
        </div>
        <Link className="btn btn-quiet" to="/activity"><History size={16} aria-hidden /> View activity</Link>
      </header>

      {errors.map(({ label, error, retry }) => (
        <div className="warning-card" role="alert" key={label}>
          Could not load {label}. {error} <button className="btn btn-sm" onClick={() => void retry()}>Retry</button>
        </div>
      ))}
      {!count && !loading && !errors.length && (
        <div className="empty-state">
          <div>
            <CheckCircle2 size={36} aria-hidden />
            <h2>All clear</h2>
            <p>There are no errors or pending decisions to review.</p>
            <Link className="btn btn-primary" to="/">Back to library</Link>
          </div>
        </div>
      )}

      {failed.length > 0 && (
        <section aria-labelledby="inbox-errors-title">
          <div className="inbox-section-head">
            <h2 id="inbox-errors-title"><AlertCircle size={17} aria-hidden /> Tool errors</h2>
            <span className="nav-count">{failed.length}</span>
          </div>
          <div className="panel">
            {failed.map((tool) => {
              const state = library.states[tool.id]
              const path = `/tools/${encodeURIComponent(tool.id)}`
              const conflict = state.code === 'port_in_use'
              const port = state.port ?? tool.port
              const message = conflict && port ? `Port ${port} is busy. Launching on a free port saves the new port for this tool.`
                : state.code ? friendlyLaunchError(state.code) : state.message || 'Stopped with an error.'
              return (
                <article className="inbox-row" key={tool.id}>
                  <ToolIcon name={tool.name} iconLucide={tool.iconLucide} iconPath={tool.iconPath}
                    iconColor={tool.iconColor} iconBackground={tool.iconBackground} />
                  <div>
                    <h3>
                      <Link to={path}>{tool.name}</Link>
                      {state.startedAt && <time dateTime={state.startedAt} title={new Date(state.startedAt).toLocaleString()}>
                        Started {formatRelativeTime(state.startedAt)}
                      </time>}
                    </h3>
                    <p>{message}</p>
                    {state.detail && state.detail !== message && (
                      <details><summary>Technical details</summary><code>{state.detail}</code></details>
                    )}
                  </div>
                  <div className="review-actions">
                    <Link className="btn btn-quiet btn-sm" to={`${path}/runs`}><ScrollText size={14} aria-hidden /> View logs</Link>
                    {state.remedy === 'edit_env' && <Link className="btn btn-quiet btn-sm" to={`${path}/edit?focus=env`}>Edit variables</Link>}
                    {(state.remedy === 'repick_folder' || state.remedy === 'edit_command') &&
                      <Link className="btn btn-quiet btn-sm" to={`${path}/edit`}>Edit tool</Link>}
                    <button className="btn btn-primary btn-sm" disabled={launching !== null || library.loadFailed}
                      onClick={() => void retryTool(tool.id, conflict)}>
                      <Play size={14} aria-hidden />{launching === tool.id ? 'Launching…' : conflict ? 'Launch on a free port' : 'Retry launch'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {drafts.length > 0 && (
        <section aria-labelledby="inbox-drafts-title">
          <div className="inbox-section-head">
            <h2 id="inbox-drafts-title"><FileCheck2 size={17} aria-hidden /> Pending approval</h2>
            <span className="nav-count">{drafts.length}</span>
          </div>
          <DraftReviewList drafts={drafts} disabled={!!draftError} />
        </section>
      )}

      {gaps.length > 0 && (
        <section aria-labelledby="inbox-gaps-title">
          <div className="inbox-section-head">
            <h2 id="inbox-gaps-title"><Lightbulb size={17} aria-hidden /> Open capability gaps</h2>
            <span className="nav-count">{gaps.length}</span>
            <Link className="detail-link" to="/gaps">View all gaps</Link>
          </div>
          <div className="panel">
            {gaps.slice(0, 8).map((gap) => (
              <article key={gap.id} className="inbox-row">
                <div>
                  <h3>{gap.task || gap.capabilities.join(', ')}</h3>
                  <p>{gap.reason} Requested {gap.occurrenceCount}× · {formatRelativeTime(gap.lastRequestedAt)}</p>
                </div>
                <Link className="btn btn-quiet btn-sm" to={gapStarterPath(gap)}>Build tool</Link>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
