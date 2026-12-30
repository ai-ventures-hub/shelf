/**
 * Start/stop progress and the last result of each collection, kept outside the
 * page so that leaving a collection does not lose which tools failed. Lasts
 * until the window closes, the result is dismissed, or the next run.
 */
import { useSyncExternalStore } from 'react'
import { notify } from '../components/feedback/Toasts'
import { errorText } from './errorText'
import type { CollectionActionResult, CollectionToolResult, ToolRuntimeState } from '../types'

export type StackAction = 'start' | 'stop'

export interface StackRun {
  action: StackAction
  busy: boolean
  result?: CollectionActionResult
  /** The whole action failed, so there is no result per tool. */
  error?: string
}

const COUNTED: Record<StackAction, Array<[CollectionToolResult['outcome'], string]>> = {
  start: [
    ['started', 'started'],
    ['already_running', 'already running'],
    ['failed', 'failed'],
    ['blocked', 'blocked'],
    ['skipped', 'not started'],
  ],
  stop: [
    ['stopped', 'stopped'],
    ['skipped_external', 'left running (not started by Shelf)'],
    ['not_running', 'not running'],
    ['failed', 'failed to stop'],
  ],
}

export function summarizeStack(action: StackAction, result: CollectionActionResult): string {
  const parts = COUNTED[action].flatMap(([outcome, label]) => {
    const count = result.results.filter((item) => item.outcome === outcome).length
    return count ? [`${count} ${label}`] : []
  })
  return parts.join(' · ') || 'Nothing to do.'
}

/** Members that did not get where the action was taking them. */
export function stackProblems(result: CollectionActionResult): CollectionToolResult[] {
  return result.results.filter((item) => ['failed', 'blocked', 'skipped'].includes(item.outcome))
}

/** Problems that still stand: a tool started or stopped since then is settled. */
export function openProblems(
  action: StackAction,
  result: CollectionActionResult,
  states: Record<string, ToolRuntimeState | undefined>,
): CollectionToolResult[] {
  const goal = action === 'start' ? 'running' : 'stopped'
  return stackProblems(result).filter((item) => states[item.toolId]?.status !== goal)
}

/** Why one member failed or was blocked, for the user. */
export function problemReason(item: CollectionToolResult): string {
  const text = item.message || item.state?.message || 'No reason was reported.'
  return text.replace(/^Missing env: /, 'Needs a value for ')
}

let runs: Record<string, StackRun | undefined> = {}
const listeners = new Set<() => void>()

function publish(id: string, run: StackRun | undefined) {
  runs = { ...runs, [id]: run }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useStackRun(id: string): StackRun | undefined {
  return useSyncExternalStore(subscribe, () => runs[id])
}

export function dismissStackRun(id: string) {
  if (runs[id] && !runs[id].busy) publish(id, undefined)
}

/** Leaving the page: a result with nothing to act on has been read. */
export function leaveStackRun(id: string) {
  const run = runs[id]
  if (run?.result && stackProblems(run.result).length === 0) dismissStackRun(id)
}

const onScreen = (id: string) => window.location.hash.split('?')[0] === `#/collections/${encodeURIComponent(id)}`

export async function runStack(
  collection: { id: string; name: string },
  action: StackAction,
  work: () => Promise<CollectionActionResult>,
): Promise<void> {
  const { id, name } = collection
  if (runs[id]?.busy) return
  publish(id, { action, busy: true })
  try {
    const result = await work()
    publish(id, { action, busy: false, result })
    if (onScreen(id)) return
    const failed = result.results.filter((item) => item.outcome === 'failed' || item.outcome === 'blocked')
    notify(
      `${name}: ${summarizeStack(action, result)}.${failed.length ? ` Open the collection to see why ${failed.map((item) => item.name).join(', ')} did not ${action}.` : ''}`,
      { tone: failed.length ? 'error' : 'success' },
    )
  } catch (err) {
    const error = errorText(err)
    publish(id, { action, busy: false, error })
    if (!onScreen(id)) notify(`${name}: ${error}`, { tone: 'error' })
  }
}
