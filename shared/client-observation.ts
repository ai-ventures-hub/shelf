import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { atomicWriteFileSync } from './atomic-file'
import { resolveShelfDataRoot } from './paths'

export type ClientKind = 'claude' | 'claude-code' | 'cursor' | 'codex'
function observationPath(serverPath: string, kind: ClientKind): string {
  let resolved = path.resolve(serverPath)
  try { resolved = fs.realpathSync(resolved) } catch { /* missing bundle has no observation */ }
  return path.join(resolveShelfDataRoot(), 'client-observations', `${kind}-${createHash('sha256').update(resolved).digest('hex')}.json`)
}

/** A client label is self-reported provenance, not authentication. */
export function recordClientObservation(serverPath: string, name?: string): void {
  if (!name) return
  const normalized = name.toLowerCase()
  const kind = /codex/.test(normalized) ? 'codex' : /cursor/.test(normalized) ? 'cursor'
    : /claude.?code/.test(normalized) ? 'claude-code' : /claude/.test(normalized) ? 'claude' : null
  if (!kind) return
  const file = observationPath(serverPath, kind)
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  atomicWriteFileSync(file, JSON.stringify({ lastSeenAt: new Date().toISOString() }))
}

/**
 * Every client that has talked to this data root. The filename prefix is the
 * kind. The hash only distinguishes which MCP bundle they connected through.
 */
export function listClientObservations(): Array<{ kind: ClientKind; lastSeenAt: string }> {
  const dir = path.join(resolveShelfDataRoot(), 'client-observations')
  let names: string[] = []
  try {
    names = fs.readdirSync(dir)
  } catch {
    return []
  }
  // Match the longer prefix first: claude-code-* also starts with claude-.
  const kinds: ClientKind[] = ['claude-code', 'claude', 'cursor', 'codex']
  const latest = new Map<ClientKind, string>()
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    const kind = kinds.find((candidate) => name.startsWith(`${candidate}-`))
    if (!kind) continue
    try {
      const value = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as { lastSeenAt?: unknown }
      if (typeof value.lastSeenAt !== 'string' || !Number.isFinite(Date.parse(value.lastSeenAt))) continue
      const previous = latest.get(kind)
      if (!previous || Date.parse(value.lastSeenAt) > Date.parse(previous)) latest.set(kind, value.lastSeenAt)
    } catch {
      // A damaged observation is not a client.
    }
  }
  return Array.from(latest, ([kind, lastSeenAt]) => ({ kind, lastSeenAt }))
}

export function clientObservation(serverPath: string, kind: ClientKind): { lastSeenAt?: string } {
  try {
    const value = JSON.parse(fs.readFileSync(observationPath(serverPath, kind), 'utf8'))
    return typeof value.lastSeenAt === 'string' && Number.isFinite(Date.parse(value.lastSeenAt)) ? { lastSeenAt: value.lastSeenAt } : {}
  } catch { return {} }
}

/** Validate the configured command without executing arbitrary configuration. */
export function configuredCommandExists(command: unknown): boolean {
  if (typeof command !== 'string' || !command.trim() || command.startsWith('-')) return false
  const candidates = path.isAbsolute(command) ? [command]
    : command.includes('/') ? [] : (process.env.PATH || '').split(path.delimiter).filter(Boolean).map((dir) => path.join(dir, command))
  return candidates.some((file) => {
    try { fs.accessSync(file, fs.constants.X_OK); return fs.statSync(file).isFile() } catch { return false }
  })
}
