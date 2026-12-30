import { X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { openProblems, problemReason, stackProblems, summarizeStack, type StackRun } from '../lib/stackRuns'
import type { ToolRuntimeState } from '../types'

const list = new Intl.ListFormat('en', { type: 'conjunction' })

/** What the last start or stop of a collection did, and why any tool is missing. */
export function StackResult({ run, states, onDismiss }: {
  run: StackRun
  states: Record<string, ToolRuntimeState | undefined>
  onDismiss: () => void
}) {
  const { action, result, error } = run
  if (!result && !error) return null
  const open = result ? openProblems(action, result, states) : []
  // Every tool that failed has been started or stopped since.
  if (result && open.length === 0 && stackProblems(result).length > 0) return null
  const failed = open.filter((item) => item.outcome !== 'skipped')
  const waiting = open.filter((item) => item.outcome === 'skipped')
  const attention = Boolean(error) || open.length > 0
  return (
    <div className={`collection-summary${attention ? ' warning-card' : ''}`} role={attention ? 'alert' : 'status'}>
      <div className="stack-result">
        <p>{result ? summarizeStack(action, result) : error}</p>
        {failed.length > 0 && (
          <ul>
            {failed.map((item) => {
              const tool = `/tools/${encodeURIComponent(item.toolId)}`
              return (
                <li key={item.toolId}>
                  <Link to={tool}>{item.name}</Link>
                  <span>{problemReason(item)}</span>
                  {item.outcome === 'blocked'
                    ? <Link to={`${tool}/edit?focus=env`} aria-label={`Add values for ${item.name}`}>Add values</Link>
                    : <Link to={`${tool}/runs`} aria-label={`View output of ${item.name}`}>View output</Link>}
                </li>
              )
            })}
          </ul>
        )}
        {waiting.length > 0 && (
          <p>{list.format(waiting.map((item) => item.name))} did not start because an earlier step did not finish.</p>
        )}
      </div>
      <button className="btn btn-quiet btn-icon btn-sm" aria-label="Dismiss result" onClick={onDismiss}><X size={15} aria-hidden /></button>
    </div>
  )
}
