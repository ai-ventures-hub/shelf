import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { atomicWriteFileSync } from './atomic-file'
import type { Tool } from './types'
import type { ApplyUpdateInput } from './tool-share'
import type { ToolManifest } from './tool-manifest'

export interface UpdateJournal {
  id: string
  toolId: string
  projectPath: string
  input: ApplyUpdateInput
  beforeManifest: ToolManifest | null
  phase: 'prepared' | 'files_applied' | 'metadata_saved' | 'setup_failed'
  restoreRef?: string
  appliedFingerprint?: string
  completedSetup: string[]
}
/** Files and library entry are updated; at most setup commands remain. */
export function onlySetupRemains(journal: UpdateJournal): boolean {
  return journal.phase === 'metadata_saved' || journal.phase === 'setup_failed'
}
/** What an unfinished update means for the person looking at it. */
export function describePendingUpdate(journal: UpdateJournal): string {
  const state = {
    prepared: 'The last update was interrupted before it finished. Resume to complete it.',
    files_applied: 'The new files are in place, but this tool’s library entry was not updated. Resume to complete it.',
    metadata_saved: 'The update is installed, but its last steps did not finish.',
    setup_failed: 'The update is installed, but a setup command failed.',
  }[journal.phase]
  return journal.restoreRef ? `${state} Your copy from before the update is saved in git as ${journal.restoreRef}.` : state
}
export function updateJournalPath(root: string, projectPath: string): string {
  return path.join(root, 'updates', `${createHash('sha256').update(path.resolve(projectPath)).digest('hex')}.json`)
}
export function readUpdateJournal(root: string, tool: Pick<Tool, 'projectPath'>): UpdateJournal | undefined {
  if (!tool.projectPath) return undefined
  const file = updateJournalPath(root, tool.projectPath)
  if (!fs.existsSync(file)) return undefined
  const value = JSON.parse(fs.readFileSync(file, 'utf8')) as UpdateJournal
  if (!value.id || path.resolve(value.projectPath) !== path.resolve(tool.projectPath) || !value.input?.expectedTargetRef) {
    throw new Error('The update recovery record is invalid. Keep it for recovery before trying another update.')
  }
  return value
}
export function writeUpdateJournal(root: string, value: UpdateJournal): void {
  const file = updateJournalPath(root, value.projectPath)
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  atomicWriteFileSync(file, JSON.stringify(value, null, 2))
}
export function clearUpdateJournal(root: string, projectPath: string): void {
  fs.rmSync(updateJournalPath(root, projectPath), { force: true })
}
