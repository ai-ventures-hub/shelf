/**
 * Low-level spawn / wait / kill helpers used by ProcessManager.
 * Kept separate so the supervisor class stays under the soft-launch size bar.
 */
import { spawn, type ChildProcess, execFile } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import type { Readable } from 'node:stream'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const PORT_TIMEOUT_MS = 60_000
export const PORT_POLL_MS = 400
export const STOP_KILL_GRACE_MS = 4_000

export interface TerminableProcess {
  child: ChildProcess
  pgid?: number
}

export function spawnLoginShell(
  command: string,
  opts: { cwd?: string; env?: Record<string, string> },
): ChildProcess {
  return spawn('/bin/zsh', ['-lc', command], {
    cwd: opts.cwd,
    env: launchEnv(opts.env),
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

/**
 * This process's environment for a program that is not Shelf's own. When Shelf
 * runs on its built-in Node, ELECTRON_RUN_AS_NODE is set for Shelf alone; an
 * Electron app that inherits it starts as plain Node without a window.
 */
export function inheritedEnv(): NodeJS.ProcessEnv {
  const { ELECTRON_RUN_AS_NODE: _own, ...env } = process.env
  return env
}

function launchEnv(env?: Record<string, string>): NodeJS.ProcessEnv {
  return { ...inheritedEnv(), ...env, FORCE_COLOR: '0', NO_COLOR: '1' }
}

export interface RelayedChild {
  child: ChildProcess
  stdout: Readable | null
  stderr: Readable | null
  /**
   * Resolves when all output has arrived, or after a second. The tool's exit
   * can be seen before its last lines have come through the relay.
   */
  drained: () => Promise<void>
}

/**
 * Launch a tool whose output keeps being read after this process exits; see
 * output-relay.ts. The tool is still this process's own child. Falls back to
 * plain pipes when the relay cannot start.
 */
export function spawnRelayedShell(
  command: string,
  opts: { cwd?: string; env?: Record<string, string> },
  relay: { entry: string; root: string; toolId: string; runId: string },
): RelayedChild {
  const direct = (): RelayedChild => {
    const child = spawnLoginShell(command, opts)
    return { child, stdout: child.stdout, stderr: child.stderr, drained: async () => {} }
  }
  if (!fs.existsSync(relay.entry)) return direct()
  const reader = spawn(
    process.execPath,
    [relay.entry, relay.root, relay.toolId, relay.runId, String(process.pid)],
    {
      detached: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'],
    },
  )
  reader.on('error', () => { /* pid is unset below */ })
  if (!reader.pid) return direct()
  const [toolOut, toolErr] = [reader.stdio[3] as net.Socket, reader.stdio[4] as net.Socket]
  let child: ChildProcess
  try {
    child = spawn('/bin/zsh', ['-lc', command], {
      cwd: opts.cwd,
      env: launchEnv(opts.env),
      detached: true,
      stdio: ['ignore', toolOut, toolErr],
    })
  } finally {
    // The tool has its own copies. Holding these would hide its end of output.
    toolOut.destroy()
    toolErr.destroy()
  }
  const closed = new Promise<void>((resolve) => reader.once('close', () => resolve()))
  return {
    child,
    stdout: reader.stdout,
    stderr: reader.stderr,
    drained: () => Promise.race([closed, sleep(1_000)]),
  }
}

export async function runOnce(
  command: string,
  cwd?: string,
  env?: Record<string, string>,
): Promise<void> {
  await execFileAsync('/bin/zsh', ['-lc', command], {
    cwd,
    env: { ...inheritedEnv(), ...sanitizeEnv(env) },
    timeout: 30_000,
  })
}

export async function terminateProcess(managed: TerminableProcess): Promise<void> {
  const { child, pgid } = managed
  // A shell can exit before its descendants. Keep supervising its group.
  if (pgid) return terminateTargets([-pgid])
  if (child.pid && child.exitCode === null && child.signalCode === null) {
    await terminateTargets([child.pid])
  }
}

/** Stop an adopted process and any descendants still in its process group. */
export async function terminatePidGroup(pid: number): Promise<void> {
  if (!Number.isSafeInteger(pid) || pid <= 1) throw new Error('Invalid owned process id.')
  await terminateTargets([-pid, pid])
}

/**
 * Stop what is left of a process group whose leader has already exited.
 * Group only: the leader's pid is free for the OS to hand to someone else.
 */
export async function terminateLeaderlessGroup(pgid: number): Promise<void> {
  if (!Number.isSafeInteger(pgid) || pgid <= 1) throw new Error('Invalid owned process group.')
  await terminateTargets([-pgid])
}

async function terminateTargets(targets: number[]): Promise<void> {
  // Darwin can return EPERM for a group whose last member is exiting. Only
  // accept that as gone when a fresh process table proves no live member;
  // a genuine permission refusal must keep ownership available for retry.
  const groupHasExited = async (target: number, err: unknown): Promise<boolean> => {
    if (target >= -1 || (err as NodeJS.ErrnoException).code !== 'EPERM') return false
    try {
      const { stdout } = await execFileAsync('ps', ['-axo', 'pgid=,stat='], { timeout: 2_000 })
      const rows = stdout.trim().split('\n').map((line) => line.trim().match(/^(\d+)\s+(\S+)$/))
      if (rows.some((row) => !row)) return false
      // Zombies (Z) and members flagged "trying to exit" (E, see ps(1)) are
      // not live. Counting E as live reported update-time stops of exiting
      // groups as "Stop failed: kill EPERM".
      return !rows.some((row) => Number(row![1]) === -target && !row![2].startsWith('Z') && !row![2].includes('E'))
    } catch { return false }
  }
  const exists = async (target: number) => {
    try { process.kill(target, 0); return true }
    catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ESRCH') return false
      if (await groupHasExited(target, err)) return false
      throw err
    }
  }
  const alive = async () => {
    for (const target of targets) if (await exists(target)) return true
    return false
  }
  const signal = async (value: NodeJS.Signals) => {
    for (const target of targets) {
      try { process.kill(target, value) }
      catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ESRCH' && !await groupHasExited(target, err)) throw err
      }
    }
  }
  const wait = async (ms: number) => {
    const deadline = Date.now() + ms
    while (await alive() && Date.now() < deadline) await sleep(100)
  }
  if (!await alive()) return
  await signal('SIGTERM')
  await wait(STOP_KILL_GRACE_MS)
  if (!await alive()) return
  await signal('SIGKILL')
  await wait(1_000)
  if (await alive()) throw new Error('The owned process group did not stop. Retry Stop or inspect the remaining processes.')
}

/**
 * Poll until something accepts TCP on the port. Probes BOTH loopback stacks
 * each tick: frameworks that bind `localhost` (Vite 6 default) often listen
 * on ::1 only on macOS, where an IPv4-only probe never connects and the
 * launch sat in Starting for the full timeout despite the app serving.
 * On machines without IPv6 the ::1 attempt fails instantly and the IPv4
 * probe carries the tick alone.
 */
export function waitForPort(
  port: number,
  timeoutMs: number,
  stillRunning: () => boolean,
): Promise<boolean> {
  const started = Date.now()
  const hosts = ['127.0.0.1', '::1']
  return new Promise((resolve) => {
    const tick = () => {
      if (!stillRunning()) {
        resolve(false)
        return
      }
      let pendingProbes = hosts.length
      let settled = false
      const sockets: net.Socket[] = []
      const probeDone = (connected: boolean) => {
        if (settled) return
        if (connected) {
          settled = true
          for (const socket of sockets) socket.destroy()
          resolve(true)
          return
        }
        pendingProbes -= 1
        if (pendingProbes > 0) return // the other stack may still connect
        if (Date.now() - started >= timeoutMs) {
          settled = true
          resolve(false)
          return
        }
        setTimeout(tick, PORT_POLL_MS)
      }
      for (const host of hosts) {
        const socket = net.connect({ host, port }, () => {
          socket.end()
          probeDone(true)
        })
        socket.on('error', () => {
          socket.destroy()
          probeDone(false)
        })
        sockets.push(socket)
      }
    }
    tick()
  })
}

export function sanitizeEnv(
  env?: Record<string, string>,
): Record<string, string> | undefined {
  if (!env) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(env)) {
    if (!k.trim()) continue
    out[k] = v
  }
  return out
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
