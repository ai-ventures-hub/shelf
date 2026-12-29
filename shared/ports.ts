/**
 * Port occupancy + free-port helpers shared by MCP register/launch paths.
 * Keeps Shelf from silently claiming busy ports and supports reassignment.
 */
import { execFile } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import { promisify } from 'node:util'
import { invalidateProcessSnapshot, verifyOccupantsOwnedBy } from './process-ownership'

const execFileAsync = promisify(execFile)

export interface FreePortOptions {
  /** Prefer this port when free. */
  preferred?: number
  /** Inclusive search start (default 3000). */
  from?: number
  /** Inclusive search end (default 3999). */
  to?: number
  /** How many free candidates to return (default 5). */
  count?: number
  /** Ports reserved elsewhere (e.g. stopped library tools, Companion) to skip. */
  exclude?: Iterable<number>
}

export interface FreePortResult {
  port: number
  preferred?: number
  preferredFree: boolean
  candidates: number[]
}

/**
 * Returns every LISTEN pid on a TCP port (deduped), or [] when free.
 */
export async function findPortOccupants(port: number): Promise<number[]> {
  try {
    const { stdout } = await execFileAsync('lsof', [
      '-nP',
      `-iTCP:${port}`,
      '-sTCP:LISTEN',
      '-t',
    ])
    const pids = stdout
      .trim()
      .split('\n')
      .map((line) => parseInt(line, 10))
      .filter((pid) => Number.isFinite(pid))
    return Array.from(new Set(pids))
  } catch {
    return []
  }
}

/** Parse lsof field output without depending on table spacing or IPv4 formatting. */
export function parsePortOccupants(output: string): Map<number, number[]> {
  const listeners = new Map<number, number[]>()
  let pid = 0
  for (const line of output.split('\n')) {
    if (/^p\d+$/.test(line)) pid = Number(line.slice(1))
    if (!pid || !line.startsWith('n')) continue
    const match = /:(\d+)$/.exec(line)
    if (!match) continue
    const port = Number(match[1])
    if (port < 1 || port > 65535) continue
    const pids = listeners.get(port) || []
    if (!pids.includes(pid)) pids.push(pid)
    listeners.set(port, pids)
  }
  return listeners
}

/** One listener snapshot per reconciliation; null means inspection failed, not free. */
export async function listPortOccupants(): Promise<Map<number, number[]> | null> {
  try {
    const { stdout } = await execFileAsync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'], { timeout: 5000, maxBuffer: 4 * 1024 * 1024 })
    return parsePortOccupants(stdout)
  } catch (error) {
    const failure = error as { code?: number; stdout?: string; stderr?: string }
    if (failure.code === 1 && !failure.stdout && !failure.stderr) return new Map()
    return null
  }
}

/**
 * Returns the first LISTEN pid on a TCP port, or null when free.
 */
export async function findPortOccupant(port: number): Promise<number | null> {
  return (await findPortOccupants(port))[0] ?? null
}

/** Resolve the OS process group for ownership checks across Shelf processes. */
export async function findProcessGroupId(pid: number): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync('ps', [
      '-o',
      'pgid=',
      '-p',
      String(pid),
    ])
    const pgid = parseInt(stdout.trim(), 10)
    return Number.isFinite(pgid) ? pgid : null
  } catch {
    return null
  }
}

/**
 * Every TCP port with a LISTEN socket, from ONE lsof call — the batch
 * primitive for health checks over a whole library (per-tool lsof calls
 * multiply a ~50ms subprocess by N tools).
 */
export async function listListeningPorts(): Promise<Set<number>> {
  const ports = new Set<number>()
  try {
    const { stdout } = await execFileAsync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'])
    for (const line of stdout.split('\n')) {
      const match = /:(\d+)\s+\(LISTEN\)/.exec(line)
      if (match) ports.add(Number(match[1]))
    }
  } catch {
    // lsof unavailable or zero results (lsof exits 1) — report none rather
    // than guessing; callers treat this as "no conflicts detected".
  }
  return ports
}

/** True when nothing is listening on the port. */
export async function isPortFree(port: number): Promise<boolean> {
  const occupant = await findPortOccupant(port)
  if (occupant) return false
  // Double-check with a short bind attempt in case lsof is unavailable.
  return canBind(port)
}

/**
 * SIGTERM (then SIGKILL) the LISTEN pid on a port — used to stop MCP/orphaned launches
 * that another ProcessManager instance does not own.
 */
export async function killPortOccupant(
  port: number,
  opts: { graceMs?: number; expectedPgid?: number } = {},
): Promise<{ pid: number | null; freed: boolean; refused?: boolean }> {
  const graceMs = opts.graceMs ?? 4_000
  const pids = await findPortOccupants(port)
  const pid = pids[0]
  if (!pid) return { pid: null, freed: true }

  if (opts.expectedPgid && !(await verifyOccupantsOwnedBy(pids, opts.expectedPgid))) {
    return { pid, freed: false, refused: true }
  }

  signalPid(opts.expectedPgid || pid, 'SIGTERM')
  await sleep(graceMs)

  invalidateProcessSnapshot()
  let still = await findPortOccupants(port)
  if (still.length > 0) {
    if (opts.expectedPgid && !(await verifyOccupantsOwnedBy(still, opts.expectedPgid))) {
      // The Shelf-owned process released the port and another process claimed it.
      return { pid, freed: true }
    }
    signalPid(opts.expectedPgid || still[0], 'SIGKILL')
    await sleep(400)
    invalidateProcessSnapshot()
    still = await findPortOccupants(port)
  }
  return { pid, freed: still.length === 0 }
}

/** Prefer killing the process group when the listen pid is a group leader. */
function signalPid(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal)
  } catch {
    // Not a group leader — fall through to the single pid.
  }
  try {
    process.kill(pid, signal)
  } catch {
    // already exited
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function canBind(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => {
      server.close(() => resolve(true))
    })
    server.listen(port, '127.0.0.1')
  })
}

/**
 * Prefer `preferred` when free; otherwise scan [from, to] for free ports.
 */
export async function findFreePort(
  options: FreePortOptions = {},
): Promise<FreePortResult> {
  const preferred = options.preferred
  const from = options.from ?? 3000
  const to = options.to ?? 3999
  const count = Math.max(1, options.count ?? 5)
  const excluded = new Set<number>(options.exclude ?? [])
  const candidates: number[] = []

  let preferredFree = false
  if (preferred && preferred >= 1 && preferred <= 65535 && !excluded.has(preferred)) {
    preferredFree = await isPortFree(preferred)
    if (preferredFree) candidates.push(preferred)
  }

  for (let port = from; port <= to && candidates.length < count; port++) {
    if (preferred && port === preferred) continue
    if (excluded.has(port)) continue
    if (await isPortFree(port)) candidates.push(port)
  }

  if (candidates.length === 0) {
    throw new Error(`No free TCP ports found in ${from}–${to}.`)
  }

  return {
    port: candidates[0],
    preferred,
    preferredFree,
    candidates,
  }
}

/**
 * Ports that library tools and staged drafts already claim, running or not.
 * `exceptProjectPath` leaves out the entries for one folder, so re-inspecting
 * a registered project does not push it off its own port.
 */
export function claimedPorts(
  entries: Iterable<{ port?: number; projectPath?: string }>,
  exceptProjectPath?: string,
): number[] {
  const except = exceptProjectPath ? path.resolve(exceptProjectPath) : undefined
  const ports = new Set<number>()
  for (const entry of entries) {
    if (typeof entry.port !== 'number') continue
    if (except && entry.projectPath && path.resolve(entry.projectPath) === except) continue
    ports.add(entry.port)
  }
  return [...ports]
}

/** Hosts that always resolve to this Mac, including `name.localhost`. */
function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === '[::1]' ||
    hostname.endsWith('.localhost')
  )
}

/**
 * Rewrite a loopback URL to the given port, keeping its host and path;
 * synthesize one when missing or not local.
 */
export function urlForPort(existingUrl: string | undefined, port: number): string {
  if (!existingUrl?.trim()) return `http://127.0.0.1:${port}/`
  try {
    const parsed = new URL(existingUrl)
    if (isLoopbackHostname(parsed.hostname)) {
      parsed.port = String(port)
      // Keep trailing slash style if the original had a path of "/"
      return parsed.toString()
    }
  } catch {
    // fall through
  }
  return `http://127.0.0.1:${port}/`
}

/**
 * Point agent interfaces at a tool's new port. Only loopback URLs on the old
 * port move; commands and URLs of other services stay as declared.
 */
export function moveAgentAccessPort<T extends { entrypoint: string }>(
  access: readonly T[],
  from: number | undefined,
  to: number | undefined,
): T[] {
  return access.map((item) => {
    if (!from || !to || from === to) return item
    try {
      const parsed = new URL(item.entrypoint.trim())
      const port = Number(parsed.port) || { 'http:': 80, 'https:': 443 }[parsed.protocol]
      if (!/^https?:$/.test(parsed.protocol) || port !== from || !isLoopbackHostname(parsed.hostname)) return item
      return { ...item, entrypoint: urlForPort(item.entrypoint, to) }
    } catch {
      return item // a command, not a URL
    }
  })
}

const ENV_PREFIX_RE = /^(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s+)+/
const PACKAGE_RUN_RE = /\b(npm|pnpm|yarn|bun)\s+run\b/
/** next/vite/flask as the binary itself, not a folder such as next-app. */
const PORT_FLAG_BINARY_RE = /(?:^|[\s/])(?:next|vite|flask)(?=\s|$)/

/** Commands whose port Shelf can set with a `--port` flag. */
export function takesPortFlag(command: string): boolean {
  return PACKAGE_RUN_RE.test(command) || PORT_FLAG_BINARY_RE.test(command)
}

/** Drop PORT=n from the leading env assignments, wherever it sits among them. */
function stripPortEnv(command: string): string {
  return command.replace(ENV_PREFIX_RE, (prefix) => prefix.replace(/(^|\s)PORT=\d+\s+/g, '$1'))
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Move a launch command onto a port: PORT= in front, and the port the command
 * already names rewritten where it stands. Flags are never removed, so a
 * command Shelf does not recognize keeps its shape (docker -p 8080:80,
 * uvicorn --port, ssh -p). `previousPort` is the port the tool had; with it,
 * only that number is rewritten. A flag is appended only when the command
 * names no port and is a package script or next/vite/flask.
 * Idempotent for the commands it pins.
 */
export function withForcedPort(launchCommand: string, port: number, previousPort?: number): string {
  const next = String(port)
  let cmd = stripPortEnv(launchCommand.trim())
  let named = false
  const put = (lead: string) => {
    named = true
    return `${lead}${next}`
  }

  // pnpm forwards a literal `--` to the script, which hides the flag from it.
  if (/\bpnpm\s+run\b/.test(cmd)) cmd = cmd.replace(/\s--\s+(?=--port(?:=|\s))/, ' ')

  cmd = cmd.replace(/(\s--port(?:=|\s+))\d+(?![\d:.])/g, (_whole, lead: string) => put(lead))
  cmd = cmd.replace(/(\s-p(?:=|\s+))(\d+)(?![\d:.])/g, (whole, lead: string, value: string) =>
    previousPort !== undefined && Number(value) !== previousPort ? whole : put(lead))

  if (previousPort !== undefined && previousPort !== port) {
    // The same number elsewhere: `http.server 8000`, `localhost:8000`,
    // `--server.port 8501`, the host side of `-p 8080:80` or `-L 8000:db:5432`.
    const previous = escapeRegExp(String(previousPort))
    cmd = cmd.replace(new RegExp(`(^|[\\s:=])${previous}(?=$|[\\s/:])`, 'g'), (_whole, lead: string) => put(lead))
  }

  if (!named) {
    const manager = PACKAGE_RUN_RE.exec(cmd)?.[1]
    // Only npm needs `--` to pass a flag through to the script.
    if (manager === 'npm') cmd = /\s--(\s|$)/.test(cmd) ? `${cmd} --port ${next}` : `${cmd} -- --port ${next}`
    else if (manager || PORT_FLAG_BINARY_RE.test(cmd)) cmd = `${cmd} --port ${next}`
  }

  return `PORT=${next} ${cmd}`
}

const ANNOUNCED_URL_PATTERNS = [
  /Local:\s*(https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])[:\d]*)/i,
  /(?:listening on|ready on|started server on)\s+(https?:\/\/(?:localhost|127\.0\.0\.1)[:\d/]*)/i,
]
/** Any loopback URL with a port: may be the tool's own or one it only talks to. */
const MENTIONED_URL_PATTERN = /(https?:\/\/(?:localhost|127\.0\.0\.1):\d+\/?)/i

function firstUrl(text: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match?.[1]) return match[1].replace(/\/$/, '') + '/'
  }
  return null
}

/** A URL the output presents as the tool's own ("Local:", "listening on"). */
export function sniffAnnouncedUrlFromText(text: string): string | null {
  return firstUrl(text, ANNOUNCED_URL_PATTERNS)
}

/**
 * Pull a local http URL out of framework ready logs (Next/Vite/etc).
 */
export function sniffLocalUrlFromText(text: string): string | null {
  return firstUrl(text, [...ANNOUNCED_URL_PATTERNS, MENTIONED_URL_PATTERN])
}
