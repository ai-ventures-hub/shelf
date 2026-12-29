import type { ChildProcess } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import type { StartOptions } from './contracts'
import { classifyLaunchFailure, remedyFor } from './launch-diagnostics'
import type { LibraryStore } from './library-store'
import {
  findPortOccupants,
  killPortOccupant,
  moveAgentAccessPort,
} from './ports'
import {
  PORT_TIMEOUT_MS,
  runOnce,
  sanitizeEnv,
  spawnLoginShell,
  spawnRelayedShell,
  terminateLeaderlessGroup,
  terminatePidGroup,
  terminateProcess,
  waitForPort,
} from './process-lifecycle'
import { ProcessOperations } from './process-operation'
import { invalidateProcessSnapshot } from './process-ownership'
import { resolvePortConflict } from './process-port-policy'
import { listPortOccupants } from './ports'
import { reconcileExternalTool, type ExternalOwner } from './process-reconcile'
import { ProcessRunOwnership } from './process-run-ownership'
import { ProcessRuntimeSupport } from './process-runtime-support'
import type { ReceiptStore } from './receipt-store'
import { RunLogStore } from './run-log-store'
import type {
  LaunchErrorCode,
  LaunchOrigin,
  LogLine,
  RemedyKind,
  RunReceipt,
  Tool,
  ToolRuntimeState,
} from './types'
import { adoptedRunNote, maskCommandEnvPrefix, toolSecretValues } from './types'
export type { PortConflictPolicy, StartOptions } from './contracts'

/** Default exponential backoff delays for opt-in auto-heal restarts. */
const DEFAULT_AUTO_RESTART_DELAYS_MS = [1_000, 3_000, 8_000]
/** Rolling window over which crash-restart attempts are counted. */
const AUTO_RESTART_WINDOW_MS = 5 * 60_000
/**
 * Deterministic configuration/setup failures that restarting will never fix.
 * Auto-heal skips these so Shelf surfaces the remedy immediately instead of looping.
 */
const NON_TRANSIENT_ERROR_CODES = new Set<LaunchErrorCode>([
  'tool_not_found',
  'folder_missing',
  'no_launch_command',
  'deps_missing',
  'env_missing',
  'runtime_missing',
  'bad_launch_command',
])

interface ManagedProcess {
  child: ChildProcess
  toolId: string
  startedAt: string
  pgid?: number
  /** Open run receipt id while this process is managed. */
  receiptId?: string
}

export interface ProcessManagerOptions {
  /** Called when a tool becomes ready and has a configured URL. */
  onReadyUrl?: (url: string) => void | Promise<void>
  /** Optional IPC-style event sink (Electron renderer). */
  onEvent?: (channel: string, payload: unknown) => void
  /** Durable launch history (shared by Electron + MCP). */
  receipts?: ReceiptStore
  /**
   * Launch provenance when StartOptions.origin is absent. A thunk because the
   * MCP client identity is only known after the initialize handshake.
   */
  defaultOrigin?: () => LaunchOrigin | undefined
  /** Optional override for auto-restart backoff delays (used by smoke tests). */
  autoRestartDelaysMs?: number[]
  /**
   * Someone asked for this tool to run on purpose (app, menu bar, phone, or
   * an agent's explicit launch). Fires even when it is already running, so a
   * run Shelf started on demand is no longer stopped for idleness.
   */
  onUserStart?: (toolId: string) => void
  /**
   * Compiled output-relay script. Set by a host that exits while its tools
   * keep running (the MCP server), so their output still has a reader.
   */
  outputRelayEntry?: string
}

/**
 * Lightweight per-tool process supervisor shared by Electron and MCP.
 * Status is evidence-based: never reports running until spawn succeeds
 * and (when a port is configured) TCP readiness is confirmed.
 *
 * Electron and MCP each own a ProcessManager instance. When one launches a
 * tool, the other adopts it only when the live receipt and process group prove
 * Shelf ownership; unrelated listeners are never stopped.
 */
export class ProcessManager {
  private readonly processes = new Map<string, ManagedProcess>()
  private readonly options: ProcessManagerOptions
  private readonly operations: ProcessOperations
  private readonly ownership: ProcessRunOwnership
  private reconciliation: Promise<void> | null = null
  private readonly runtime: ProcessRuntimeSupport
  /**
   * Coalesces concurrent start() calls per tool. The `processes.has` guard
   * alone is not enough: several awaits (lsof, findFreePort, store.save) sit
   * between it and registration, so two near-simultaneous launches (GUI click
   * + MCP call, or a stack launch) could both spawn without this.
   */
  private readonly inFlightStarts = new Map<string, Promise<ToolRuntimeState>>()
  /**
   * Serializes decisions that read-modify-write library.json during launch
   * (port reassignment, sniffed port/url persistence) so concurrent launches
   * cannot pick the same "free" port or interleave stale tool snapshots.
   */
  private libraryWriteChain: Promise<unknown> = Promise.resolve()
  /** Pending backoff timers for opt-in auto-restart after unexpected crashes. */
  private readonly autoRestartTimers = new Map<string, ReturnType<typeof setTimeout>>()
  /** Timestamps of recent auto-restart attempts per tool within AUTO_RESTART_WINDOW_MS. */
  private readonly autoRestartHistory = new Map<string, number[]>()

  constructor(
    private readonly store: LibraryStore,
    options: ProcessManagerOptions = {},
  ) {
    this.options = options
    this.operations = new ProcessOperations(store.getRoot())
    this.runtime = new ProcessRuntimeSupport(options.onEvent, options.receipts, (id) => toolSecretValues(this.store.get(id)), new RunLogStore(store.getRoot()))
    this.ownership = new ProcessRunOwnership(options.receipts, this.runtime)
  }

  /**
   * Cached snapshot (sync). Prefer getState/getStates when status must reflect
   * MCP/orphaned listeners that this instance did not spawn.
   */
  peekState(toolId: string): ToolRuntimeState {
    return this.runtime.peekState(toolId)
  }

  /** Probe port occupancy for tools this manager does not own, then return states. */
  async getStates(): Promise<ToolRuntimeState[]> {
    await this.reconcileExternals()
    return this.peekStates()
  }

  /** Tools this manager spawned that are running or starting right now. */
  localActiveToolIds(): string[] {
    return [...new Set([...this.processes.keys(), ...this.inFlightStarts.keys()])].filter((id) => {
      const status = this.runtime.peekState(id).status
      return status === 'running' || status === 'starting'
    })
  }

  /** Current evidence without another OS probe, for event-driven tray refreshes. */
  /** True while this manager holds a child for the tool, whatever its status. */
  hasLiveProcess(toolId: string): boolean {
    return this.processes.has(toolId)
  }

  peekStates(): ToolRuntimeState[] {
    const seen = new Set<string>()
    const out: ToolRuntimeState[] = []
    for (const tool of this.store.list()) {
      seen.add(tool.id)
      out.push(this.runtime.peekState(tool.id))
    }
    for (const state of this.runtime.listKnownStates()) {
      if (!seen.has(state.toolId)) out.push(state)
    }
    return out
  }

  async getState(toolId: string): Promise<ToolRuntimeState> {
    await this.reconcileTool(toolId)
    return this.runtime.peekState(toolId)
  }

  getLogs(toolId: string, runId?: string): LogLine[] {
    return this.runtime.getLogs(toolId, runId)
  }

  /** Append to a tool's log buffer (e.g. streamed bootstrap/install output). */
  appendLog(toolId: string, stream: LogLine['stream'], text: string): void {
    this.runtime.appendLog(toolId, stream, text)
  }

  async start(
    toolId: string,
    options: StartOptions = {},
  ): Promise<ToolRuntimeState> {
    // A direct start supersedes any queued auto-restart timer.
    this.cancelAutoRestart(toolId, false)
    this.noteUserStart(toolId, options)
    const inFlight = this.inFlightStarts.get(toolId)
    if (inFlight) return inFlight
    const generation = this.operations.generation(toolId)
    const cancelled = () => this.operations.generation(toolId) !== generation
    const run = this.operations.run(toolId, async () => {
      if (cancelled()) return this.runtime.setState(toolId, { toolId, status: 'stopped', message: 'Launch cancelled.' })
      return this.startInternal(toolId, options, cancelled)
    }).finally(() => {
      this.inFlightStarts.delete(toolId)
    })
    // Registered synchronously (before any await in startInternal can yield),
    // so a second caller in the same tick already coalesces onto this run.
    this.inFlightStarts.set(toolId, run)
    return run
  }

  private async startInternal(
    toolId: string,
    options: StartOptions,
    cancelled: () => boolean = () => false,
  ): Promise<ToolRuntimeState> {
    const origin = options.origin ?? this.options.defaultOrigin?.()
    let tool = this.store.get(toolId)
    if (!tool) {
      this.runtime.emitFailedReceipt({
        toolId,
        toolName: toolId,
        launchCommand: '',
        message: 'Tool not found in library.',
        startedBy: origin,
      })
      return this.runtime.setState(toolId, {
        toolId,
        status: 'error',
        message: 'Tool not found in library.',
        code: 'tool_not_found',
      })
    }

    if (this.processes.has(toolId)) {
      return this.runtime.peekState(toolId)
    }

    if (!tool.launchCommand?.trim()) {
      this.runtime.emitFailedReceipt({
        toolId,
        toolName: tool.name,
        launchCommand: '',
        port: tool.port,
        url: tool.url,
        message: 'Launch command is empty.',
        startedBy: origin,
      })
      return this.runtime.setState(toolId, {
        toolId,
        status: 'error',
        message: 'Launch command is empty.',
        code: 'no_launch_command',
        remedy: remedyFor('no_launch_command'),
      })
    }

    const onPortConflict = options.onPortConflict || 'fail'
    let reassignedFrom: number | undefined

    if (!tool.port) {
      // Portless tool already launched by another Shelf process (MCP/GUI):
      // adopt via its live receipt instead of spawning a duplicate.
      const external = this.ownership.findActiveReceipt(toolId)
      if (external?.pid) {
        this.runtime.appendLog(
          toolId,
          'system',
          `Adopted Shelf process for this tool (pid ${external.pid}, launched by another Shelf process).`,
        )
        return this.runtime.setState(toolId, {
          toolId,
          status: 'running',
          pid: external.pid,
          message: `Running · pid ${external.pid} ${adoptedRunNote(external.startedBy)}`,
          port: external.port,
          origin: 'external',
          startedBy: external.startedBy,
        })
      }
    }

    if (tool.port) {
      // Serialized with other launches: the "which port is free" decision and
      // the persisted rewrite must be atomic per manager, or two concurrent
      // stack launches can both claim the same free port.
      const resolution = await this.enqueueLibraryWrite(() =>
        resolvePortConflict({ store: this.store, runtime: this.runtime, trustedExternalOwner: (id, port, occupants) => this.ownership.trustedExternalOwner(id, port, occupants) }, tool as Tool, onPortConflict, origin),
      )
      if (resolution.state) return resolution.state
      tool = resolution.tool
      reassignedFrom = resolution.reassignedFrom
    }

    if (cancelled()) return this.runtime.setState(toolId, { toolId, status: 'stopped', message: 'Launch cancelled.' })
    this.runtime.clearLogs(toolId)
    const startedAt = new Date().toISOString()
    this.runtime.setState(toolId, {
      toolId,
      status: 'starting',
      startedAt,
      message: tool.port
        ? reassignedFrom
          ? `Port ${reassignedFrom} busy → waiting on ${tool.port}`
          : `Waiting for localhost:${tool.port}`
        : 'Process starting…',
      port: tool.port,
      origin: 'local',
      startedBy: origin,
    })

    this.runtime.appendLog(toolId, 'system', `Launch: ${maskCommandEnvPrefix(tool.launchCommand)}`)
    if (reassignedFrom && tool.port) {
      this.runtime.appendLog(
        toolId,
        'system',
        `Port ${reassignedFrom} was busy; reassigned to ${tool.port} and updated library entry.`,
      )
    }
    if (tool.projectPath) {
      this.runtime.appendLog(toolId, 'system', `cwd: ${tool.projectPath}`)
    }

    try {
      const spawnOptions = {
        cwd: tool.projectPath || undefined,
        env: sanitizeEnv({
          ...(tool.env || {}),
          ...(tool.port ? { PORT: String(tool.port) } : {}),
        }),
      }
      const relayEntry = this.options.outputRelayEntry
      const runId = this.runtime.runId(toolId)
      const relayed = relayEntry && runId
        ? spawnRelayedShell(tool.launchCommand, spawnOptions, { entry: relayEntry, root: this.store.getRoot(), toolId, runId })
        : undefined
      const child = relayed?.child ?? spawnLoginShell(tool.launchCommand, spawnOptions)
      const { stdout, stderr } = relayed ?? child

      const managed: ManagedProcess = {
        child,
        toolId,
        startedAt,
        pgid: typeof child.pid === 'number' ? child.pid : undefined,
      }
      // Track immediately so any later persistence/readiness failure can cleanly
      // terminate the child instead of leaving an unowned background process.
      this.processes.set(toolId, managed)

      const receipt = this.runtime.beginReceipt({
        toolId,
        toolName: tool.name,
        launchCommand: maskCommandEnvPrefix(tool.launchCommand),
        port: tool.port,
        url: tool.url,
        pid: child.pid,
        startedAt,
        message: tool.port
          ? `Waiting for localhost:${tool.port}`
          : 'Process starting…',
        startedBy: origin,
      })
      managed.receiptId = receipt?.id

      const stdoutDecoder = new StringDecoder('utf8')
      const stderrDecoder = new StringDecoder('utf8')
      stdout?.on('data', (buf: Buffer) => {
        this.runtime.appendLog(toolId, 'stdout', stdoutDecoder.write(buf))
      })
      stderr?.on('data', (buf: Buffer) => {
        this.runtime.appendLog(toolId, 'stderr', stderrDecoder.write(buf))
      })

      child.on('error', (err) => {
        const open = this.processes.get(toolId)
        this.processes.delete(toolId)
        this.runtime.endReceipt(open?.receiptId, {
          outcome: 'error',
          message: err.message,
        })
        const { code, detail } = classifyLaunchFailure(this.runtime.getLogs(toolId))
        this.runtime.setState(toolId, {
          toolId,
          status: 'error',
          startedAt,
          message: err.message,
          code,
          remedy: remedyFor(code),
          detail,
        })
      })

      const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
        // A stop and a new launch can both finish while the relay drains.
        const open = this.processes.get(toolId)
        if (open && open !== managed) return
        // Flush any multi-byte UTF-8 sequence and partial log line before classifying the exit.
        const tailOut = stdoutDecoder.end()
        if (tailOut) this.runtime.appendLog(toolId, 'stdout', tailOut)
        const tailErr = stderrDecoder.end()
        if (tailErr) this.runtime.appendLog(toolId, 'stderr', tailErr)
        this.runtime.flushLogs(toolId)
        const current = this.runtime.peekState(toolId)
        // Stop still owns the group after its shell exits; retain it for retry
        // until group termination has actually succeeded.
        if (current.status === 'stopping') return
        const wasManaged = this.processes.delete(toolId)
        if (!wasManaged || current.status === 'stopped') return
        // The app and the MCP server each run a manager. When the other one
        // stops this tool it says so on the shared receipt first; without
        // that, a wrapper exiting 143 read as a crash and could auto-restart.
        const stoppedElsewhere = this.runtime.receiptStopRequested(open?.receiptId)
        const exitedBeforeReady = !stoppedElsewhere && current.status === 'starting' && Boolean(tool.port)
        const cleanExit =
          stoppedElsewhere ||
          (!exitedBeforeReady && (code === 0 || signal === 'SIGTERM' || signal === 'SIGINT'))
        // A crashed launcher can leave children holding the port in a group
        // Shelf no longer tracks, which then refuses both Stop and Start.
        // Exit 0 is left alone: that is a script that meant to detach.
        if (!cleanExit && code !== 0 && typeof child.pid === 'number') {
          void terminateLeaderlessGroup(child.pid).catch(() => { /* reported on the next start as a busy port */ })
        }
        const message = stoppedElsewhere
          ? 'Stopped from another Shelf process.'
          : exitedBeforeReady
          ? `Process exited before port ${tool.port} became ready.`
          : cleanExit
            ? `Process exited${signal ? ` (${signal})` : ' cleanly'}.`
            : `Process exited with code ${code}${signal ? ` (${signal})` : ''}.`
        this.runtime.endReceipt(open?.receiptId, {
          outcome: cleanExit ? 'stopped' : 'error',
          exitCode: code,
          message,
          pid: child.pid,
        })
        const classification = cleanExit
          ? undefined
          : classifyLaunchFailure(this.runtime.getLogs(toolId))
        const failureCode = classification?.code
        // Opt-in auto-heal: retry unexpected transient crashes with exponential backoff.
        if (!cleanExit && this.scheduleAutoRestart(toolId, failureCode, origin)) {
          return
        }
        const exhausted = !cleanExit && this.isAutoRestartExhausted(toolId)
        this.runtime.setState(toolId, {
          toolId,
          status: cleanExit ? 'stopped' : 'error',
          startedAt,
          exitCode: code,
          message: exhausted
            ? `${message} Auto-restart gave up after ${this.autoRestartDelays().length} attempts.`
            : message,
          code: failureCode,
          remedy: failureCode ? remedyFor(failureCode) : undefined,
          detail: classification?.detail,
        })
      }
      child.on('exit', (code, signal) => {
        if (relayed) void relayed.drained().then(() => onExit(code, signal))
        else onExit(code, signal)
      })

      this.store.touchLastLaunched(toolId)

      if (tool.port) {
        const listening = await waitForPort(tool.port, PORT_TIMEOUT_MS, () =>
          this.processes.has(toolId) && !cancelled(),
        )
        if (cancelled()) return this.stopInternal(toolId, 'Launch cancelled.')
        if (!this.processes.has(toolId)) {
          return this.runtime.peekState(toolId)
        }
        const ready = listening && await this.ownership.ownsListener(tool.port, child.pid)
        if (!ready) {
          // Framework may have hopped ports; sniff logs before giving up.
          const sniffed = this.runtime.sniffReadyUrl(toolId)
          if (sniffed && await this.ownership.ownsListener(sniffed.port, child.pid)) {
            const updated = await this.enqueueLibraryWrite(() =>
              this.store.patch(toolId, {
                url: sniffed.url,
                port: sniffed.port,
                agentAccess: moveAgentAccessPort(this.store.get(toolId)?.agentAccess ?? [], tool!.port, sniffed.port),
              }),
            )
            this.runtime.appendLog(
              toolId,
              'system',
              `Detected listening URL ${sniffed.url} (port ${sniffed.port}); updated library entry.`,
            )
            if (cancelled()) return this.stopInternal(toolId, 'Launch cancelled.')
            this.runtime.markReceiptRunning(managed.receiptId, {
              pid: child.pid,
              port: sniffed.port,
              url: sniffed.url,
              message: `Running · port ${sniffed.port} (from logs)`,
            })
            this.runtime.setState(toolId, {
              toolId,
              status: 'running',
              pid: child.pid,
              startedAt,
              message: `Running · port ${sniffed.port} (from logs)`,
              port: sniffed.port,
              origin: 'local',
              startedBy: origin,
            })
            if (updated.url && options.openUrlWhenReady !== false) await this.openReadyUrl(toolId, updated.url)
            return this.runtime.peekState(toolId)
          }
          // Classify the captured output first — a dead install or crash is
          // more actionable than a generic timeout.
          const { code: timeoutCode } = classifyLaunchFailure(
            this.runtime.getLogs(toolId),
            'port_timeout',
          )
          await this.stopInternal(toolId, 'Port readiness timed out after 60s.', {
            code: timeoutCode,
            remedy: remedyFor(timeoutCode),
          })
          return this.runtime.peekState(toolId)
        }
        if (cancelled()) return this.stopInternal(toolId, 'Launch cancelled.')
        const runningMessage = reassignedFrom
          ? `Running · port ${tool.port} (reassigned from ${reassignedFrom})`
          : `Running · port ${tool.port}`
        this.runtime.markReceiptRunning(managed.receiptId, {
          pid: child.pid,
          port: tool.port,
          url: tool.url,
          message: runningMessage,
        })
        this.runtime.setState(toolId, {
          toolId,
          status: 'running',
          pid: child.pid,
          startedAt,
          message: runningMessage,
          port: tool.port,
          origin: 'local',
          startedBy: origin,
        })
        if (tool.url && options.openUrlWhenReady !== false) await this.openReadyUrl(toolId, tool.url)
      } else {
        // No configured port: still try to learn URL from framework ready logs.
        const candidate = await this.runtime.waitForSniffedUrl(toolId, 8_000, () => this.processes.has(toolId) && !cancelled())
        if (cancelled()) return this.stopInternal(toolId, 'Launch cancelled.')
        // The URL may be printed just before the bind, so give the listener a
        // moment. A URL the tool announces as its own ("Local:", "listening
        // on") with nothing behind it is a failed start. A URL it merely
        // mentions (a database, another service) is not this tool's concern.
        let sniffed: typeof candidate = null
        for (let attempt = 0; candidate && !sniffed && attempt < 6; attempt++) {
          if (!this.processes.has(toolId) || cancelled()) break
          if (await this.ownership.ownsListener(candidate.port, child.pid)) sniffed = candidate
          else await new Promise((resolve) => setTimeout(resolve, 500))
        }
        if (candidate?.announced && !sniffed && this.processes.has(toolId) && !cancelled()) {
          await this.stopInternal(toolId, 'The advertised service URL has no verified listener.', { code: 'port_timeout', remedy: 'copy_ai_report' })
          return this.runtime.setState(toolId, { toolId, status: 'error', code: 'port_timeout', message: 'The process printed a URL, but Shelf could not verify its service.', remedy: 'copy_ai_report' })
        }
        if (candidate && !sniffed && this.processes.has(toolId)) {
          this.runtime.appendLog(toolId, 'system', `Saw ${candidate.url} in the output, but this tool is not listening there; no URL saved.`)
        }
        if (cancelled()) return this.stopInternal(toolId, 'Launch cancelled.')
        if (!this.processes.has(toolId)) {
          return this.runtime.peekState(toolId)
        }
        if (sniffed) {
          await this.enqueueLibraryWrite(() =>
            this.store.patch(toolId, {
              url: sniffed.url,
              port: sniffed.port,
            }),
          )
          this.runtime.appendLog(
            toolId,
            'system',
            `Detected listening URL ${sniffed.url}; updated library entry.`,
          )
        }
        if (cancelled()) return this.stopInternal(toolId, 'Launch cancelled.')
        const runningMessage = sniffed
          ? `Running · port ${sniffed.port}`
          : child.pid
            ? `Running · pid ${child.pid}`
            : 'Running'
        this.runtime.markReceiptRunning(managed.receiptId, {
          pid: child.pid,
          port: sniffed?.port || tool.port,
          url: sniffed?.url || tool.url,
          message: runningMessage,
        })
        this.runtime.setState(toolId, {
          toolId,
          status: 'running',
          pid: child.pid,
          startedAt,
          message: runningMessage,
          port: sniffed?.port || tool.port,
          origin: 'local',
          startedBy: origin,
        })
        const readyUrl = sniffed?.url || tool.url
        if (readyUrl && options.openUrlWhenReady !== false) await this.openReadyUrl(toolId, readyUrl)
      }

      return this.runtime.peekState(toolId)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const open = this.processes.get(toolId)
      this.processes.delete(toolId)
      if (open) {
        try {
          await terminateProcess(open)
        } catch {
          // Preserve the original launch error below.
        }
      }
      if (open?.receiptId) {
        this.runtime.endReceipt(open.receiptId, { outcome: 'failed', message })
      } else {
        this.runtime.emitFailedReceipt({
          toolId,
          toolName: tool.name,
          launchCommand: maskCommandEnvPrefix(tool.launchCommand),
          port: tool.port,
          url: tool.url,
          startedAt,
          message,
          startedBy: origin,
        })
      }
      const { code, detail } = classifyLaunchFailure(this.runtime.getLogs(toolId))
      return this.runtime.setState(toolId, {
        toolId,
        status: 'error',
        startedAt,
        message,
        code,
        remedy: remedyFor(code),
        detail,
      })
    }
  }

  async stop(
    toolId: string,
    reason?: string,
    failure?: { code?: LaunchErrorCode; remedy?: RemedyKind },
  ): Promise<ToolRuntimeState> {
    this.cancelAutoRestart(toolId, true)
    this.operations.cancelStarts(toolId)
    return this.operations.run(toolId, () => this.stopInternal(toolId, reason, failure))
  }

  private async stopInternal(
    toolId: string,
    reason?: string,
    failure?: { code?: LaunchErrorCode; remedy?: RemedyKind },
  ): Promise<ToolRuntimeState> {
    const tool = this.store.get(toolId)
    const managed = this.processes.get(toolId)
    let receiptId = managed?.receiptId

    // External launch (MCP / other Shelf process): no ChildProcess here.
    let externalOwner: ExternalOwner | null = null
    let externalReceipt: RunReceipt | undefined
    let untrustedOccupant: number | null = null
    if (!managed && tool?.port) {
      const occupants = await findPortOccupants(tool.port)
      if (occupants.length > 0) {
        externalOwner = await this.ownership.trustedExternalOwner(toolId, tool.port, occupants)
        if (externalOwner) {
          receiptId = externalOwner.receiptId
        } else {
          untrustedOccupant = occupants[0]
        }
      }
    } else if (!managed && tool && !tool.port) {
      // Portless external: the live receipt is both the proof and the target.
      externalReceipt = this.ownership.findActiveReceipt(toolId)
      if (externalReceipt?.pid) receiptId = externalReceipt.id
      else externalReceipt = undefined
    }

    if (!managed && !tool?.stopCommand && untrustedOccupant && tool?.port) {
      return this.runtime.setState(toolId, {
        toolId,
        status: 'error',
        message: `Refusing to stop process ${untrustedOccupant} on port ${tool.port} because Shelf did not launch it.`,
        code: 'stop_refused_not_owner',
      })
    }

    if (!managed && !tool?.stopCommand && !externalOwner && !externalReceipt) {
      return this.runtime.setState(toolId, {
        toolId,
        status: 'stopped',
        message: reason || 'Already stopped.',
      })
    }

    this.runtime.setState(toolId, {
      toolId,
      status: 'stopping',
      message: reason || 'Stopping…',
      pid: managed?.child.pid || externalOwner?.ownerPid || externalReceipt?.pid || undefined,
    })

    // A failing custom stop command must never abort the kill below — it is
    // a graceful-shutdown courtesy, not the mechanism of record. (This
    // previously threw past terminateProcess and left a live child behind.)
    let stopCommandError: string | null = null
    if (tool?.stopCommand?.trim()) {
      this.runtime.appendLog(toolId, 'system', `Stop command: ${maskCommandEnvPrefix(tool.stopCommand)}`)
      try {
        await runOnce(tool.stopCommand, tool.projectPath, tool.env)
      } catch (err) {
        stopCommandError = err instanceof Error ? err.message : String(err)
        this.runtime.appendLog(
          toolId,
          'system',
          `Stop command failed (continuing to terminate): ${stopCommandError}`,
        )
      }
    }

    try {
      // stopCommand was the ONLY lever for this tool and it failed — there is
      // nothing to terminate, so report the failure instead of claiming
      // stopped. The dedicated code lets delete flows distinguish "stop
      // command errored while nothing was observably running" (safe to
      // remove) from a live process that could not be killed.
      if (stopCommandError && !managed && !externalOwner && !externalReceipt) {
        this.runtime.endReceipt(receiptId, {
          outcome: 'error',
          message: `Stop failed: ${stopCommandError}`,
        })
        return this.runtime.setState(toolId, {
          toolId,
          status: 'error',
          message: `Stop failed: ${stopCommandError}`,
          code: 'stop_command_failed',
        })
      }

      // Tell the owning manager first, so it records a stop, not a crash.
      if (!managed && (externalOwner || externalReceipt)) this.runtime.requestReceiptStop(receiptId)
      if (managed) {
        await terminateProcess(managed)
        this.processes.delete(toolId)
      } else if (externalOwner && tool?.port) {
        this.runtime.appendLog(
          toolId,
          'system',
          `Stopping external process on port ${tool.port} (owner pid ${externalOwner.ownerPid})…`,
        )
        const result = await killPortOccupant(tool.port, {
          expectedPgid: externalOwner.ownerPid,
        })
        if (result.refused) {
          throw new Error('Port ownership changed; Shelf left the new process running.')
        }
        if (!result.freed) {
          throw new Error(
            `Port ${tool.port} still in use after stop (pid ${result.pid ?? externalOwner.ownerPid}).`,
          )
        }
      } else if (externalReceipt?.pid) {
        this.runtime.appendLog(
          toolId,
          'system',
          `Stopping external process (pid ${externalReceipt.pid}, launched by another Shelf process)…`,
        )
        await terminatePidGroup(externalReceipt.pid)
      }

      const externalPid = externalOwner?.ownerPid || externalReceipt?.pid
      const message = reason || (externalPid ? 'Stopped (external)' : 'Stopped')
      // Timeouts / forced stops count as failed runs; intentional stops as stopped.
      const outcome =
        reason && /timed out|failed/i.test(reason) ? 'failed' : 'stopped'
      // For external stops, receiptId is the OTHER manager's receipt — the
      // store is shared, so finalizing here keeps launch history truthful
      // instead of leaving an open receipt for closeOrphans to mark interrupted.
      this.runtime.endReceipt(receiptId, {
        outcome,
        message,
        pid: managed?.child.pid || externalPid || undefined,
        port: tool?.port,
        url: tool?.url,
      })
      this.runtime.appendLog(toolId, 'system', message)
      return this.runtime.setState(toolId, {
        toolId,
        status: 'stopped',
        message,
        code: failure?.code,
        remedy: failure?.remedy,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.runtime.appendLog(toolId, 'system', `Stop failed: ${message}`)
      // Keep ownership open when termination failed, so a retry can still stop it.
      this.runtime.markReceiptRunning(receiptId, { message: `Stop failed: ${message}` })
      return this.runtime.setState(toolId, {
        toolId,
        status: 'error',
        message: `Stop failed: ${message}`,
        pid: managed?.child.pid || externalOwner?.ownerPid || externalReceipt?.pid || undefined,
      })
    }
  }

  private noteUserStart(toolId: string, options: StartOptions): void {
    const kind = (options.origin ?? this.options.defaultOrigin?.())?.kind
    // Everything but Shelf's own on-demand start is someone asking for the
    // tool on purpose, an agent calling shelf_launch_tool included.
    if (kind === 'gateway') return
    try { this.options.onUserStart?.(toolId) } catch { /* advisory */ }
  }

  async restart(toolId: string, options: StartOptions = {}): Promise<ToolRuntimeState> {
    this.cancelAutoRestart(toolId, true)
    this.noteUserStart(toolId, options)
    this.operations.cancelStarts(toolId)
    return this.operations.run(toolId, async () => {
      const stopped = await this.stopInternal(toolId)
      if (stopped.status !== 'stopped') return stopped
      const generation = this.operations.generation(toolId)
      return this.startInternal(toolId, options, () => this.operations.generation(toolId) !== generation)
    })
  }

  /**
   * Drop runtime state + logs for a tool whose record was deleted — without
   * this, listKnownStates() re-emits the ghost entry for the process
   * lifetime. Refuses while a child is still supervised.
   */
  forget(toolId: string): void {
    if (this.processes.has(toolId)) return
    this.cancelAutoRestart(toolId, true)
    this.runtime.forget(toolId)
  }

  /**
   * scope 'local' stops only processes THIS manager spawned — quitting the
   * GUI must not kill tools an agent's MCP server launched (and vice versa).
   * scope 'all' additionally stops adopted externals (smokes/cleanup).
   */
  async stopAll(
    reason = 'Shelf is quitting.',
    opts: { scope?: 'local' | 'all' } = {},
  ): Promise<void> {
    // Cancel all queued auto-restart timers before stopping active processes.
    for (const toolId of [...this.autoRestartTimers.keys()]) {
      this.cancelAutoRestart(toolId, true)
    }
    const scope = opts.scope || 'all'
    if (scope === 'local') {
      await Promise.all([...new Set([...this.processes.keys(), ...this.inFlightStarts.keys()])].map((id) => this.stop(id, reason)))
      return
    }
    await this.reconcileExternals()
    const ids = new Set<string>([
      ...this.processes.keys(),
      ...this.inFlightStarts.keys(),
      ...this.store
        .list()
        .filter((t) => this.runtime.peekState(t.id).status === 'running')
        .map((t) => t.id),
    ])
    await Promise.all([...ids].map((id) => this.stop(id, reason)))
  }

  /** Mark tools running when their configured port is occupied by another manager. */
  async reconcileExternals(): Promise<void> {
    if (!this.reconciliation) {
      this.reconciliation = Promise.resolve()
        .then(async () => {
          const tools = this.store.list()
          const liveIds = new Set(tools.map((t) => t.id))
          // Drop stale external states for tools deleted in another host (e.g. MCP
          // shelf_remove_tool) so ghost "Running" counts cannot linger.
          for (const known of this.runtime.listKnownStates()) {
            if (!liveIds.has(known.toolId) && !this.processes.has(known.toolId) && !this.inFlightStarts.has(known.toolId)) {
              this.runtime.forget(known.toolId)
            }
          }
          // Invalidate ps once per reconciliation pass instead of N times inside Promise.all.
          invalidateProcessSnapshot()
          const snapshotTakenAt = Date.now()
          const snapshot = tools.some((tool) => tool.port) ? await listPortOccupants() : null
          await Promise.all(tools.map((tool) => this.reconcileTool(tool.id, snapshot, snapshotTakenAt)))
        })
        .then(() => undefined)
        .finally(() => { this.reconciliation = null })
    }
    return this.reconciliation
  }

  private async reconcileTool(
    toolId: string,
    snapshot?: Map<number, number[]> | null,
    snapshotTakenAt?: number,
  ): Promise<void> {
    const managed = this.processes.get(toolId)
    const state = this.runtime.peekState(toolId)
    if (state.status === 'stopping') return
    if (managed) {
      const port = state.port
      if (!port || (state.status !== 'running' && !(state.status === 'error' && state.code === 'port_timeout'))) return
      // A tool that started after lsof began may not appear in this snapshot;
      // defer to a fresh probe or the next tick instead of falsely flagging an error.
      const startedMs = state.startedAt ? Date.parse(state.startedAt) : NaN
      if (snapshot && snapshotTakenAt && Number.isFinite(startedMs) && startedMs >= snapshotTakenAt - 1000) {
        return
      }
      const healthy = await this.ownership.ownsListener(
        port,
        managed.child.pid,
        snapshot ? snapshot.get(port) || [] : undefined,
        !snapshot,
      )
      if (this.processes.get(toolId) !== managed || this.runtime.peekState(toolId) !== state) return
      if (!healthy && state.status === 'running') {
        this.runtime.setState(toolId, { ...state, status: 'error', code: 'port_timeout', remedy: 'copy_ai_report', message: `Process is alive, but its service on port ${port} is unavailable.` })
      } else if (healthy && state.status === 'error') {
        this.runtime.setState(toolId, { ...state, status: 'running', code: undefined, remedy: undefined, message: `Running · port ${port}` })
      }
      return
    }
    const port = this.store.get(toolId)?.port
    await reconcileExternalTool(toolId, {
      occupants: snapshot && port ? snapshot.get(port) || [] : undefined,
      store: this.store,
      runtime: this.runtime,
      isLocallyManaged: (id) => this.processes.has(id),
      trustedExternalOwner: (id, port, occupants) =>
        this.ownership.trustedExternalOwner(id, port, occupants),
      findActiveReceipt: (id) => this.ownership.findActiveReceipt(id),
    })
  }

  /** Backoff schedule for opt-in auto-heal restarts. */
  private autoRestartDelays(): number[] {
    return this.options.autoRestartDelaysMs?.length
      ? this.options.autoRestartDelaysMs
      : DEFAULT_AUTO_RESTART_DELAYS_MS
  }

  /** Cancel any queued auto-restart timer for a tool, optionally resetting its crash budget. */
  private cancelAutoRestart(toolId: string, resetHistory: boolean): void {
    const timer = this.autoRestartTimers.get(toolId)
    if (timer) {
      clearTimeout(timer)
      this.autoRestartTimers.delete(toolId)
    }
    if (resetHistory) {
      this.autoRestartHistory.delete(toolId)
    }
  }

  /** True when the tool is opted into auto-restart and has exhausted its rolling crash budget. */
  private isAutoRestartExhausted(toolId: string): boolean {
    const latest = this.store.get(toolId)
    if (!latest?.autoRestart) return false
    const now = Date.now()
    const recent = (this.autoRestartHistory.get(toolId) || []).filter(
      (at) => now - at < AUTO_RESTART_WINDOW_MS,
    )
    return recent.length >= this.autoRestartDelays().length
  }

  /**
   * Schedule an exponential-backoff restart for an unexpectedly crashed process
   * when the tool has opted into `autoRestart` and the failure looks transient.
   */
  private scheduleAutoRestart(
    toolId: string,
    failureCode: LaunchErrorCode | undefined,
    origin: LaunchOrigin | undefined,
  ): boolean {
    const latest = this.store.get(toolId)
    if (!latest?.autoRestart) return false
    if (failureCode && NON_TRANSIENT_ERROR_CODES.has(failureCode)) return false
    const delays = this.autoRestartDelays()
    const now = Date.now()
    const recent = (this.autoRestartHistory.get(toolId) || []).filter(
      (at) => now - at < AUTO_RESTART_WINDOW_MS,
    )
    if (recent.length >= delays.length) {
      this.autoRestartHistory.set(toolId, recent)
      return false
    }
    recent.push(now)
    this.autoRestartHistory.set(toolId, recent)
    const attempt = recent.length
    const delayMs = delays[attempt - 1]
    const delayLabel = delayMs >= 1000 ? `${Math.round(delayMs / 1000)}s` : `${delayMs}ms`
    this.runtime.appendLog(
      toolId,
      'system',
      `Process crashed unexpectedly. Auto-restarting (${attempt}/${delays.length}) in ${delayLabel}…`,
    )
    this.runtime.setState(toolId, {
      toolId,
      status: 'starting',
      message: `Auto-restarting (${attempt}/${delays.length})…`,
      autoRestartAttempts: attempt,
    })
    this.cancelAutoRestart(toolId, false)
    const timer = setTimeout(() => {
      this.autoRestartTimers.delete(toolId)
      void (async () => {
        // Wait for any exiting start() operation (e.g. waitForPort/waitForSniffedUrl
        // poll interval) to settle so inFlightStarts does not coalesce and swallow
        // this retry.
        const prev = this.inFlightStarts.get(toolId)
        if (prev) await prev.catch(() => undefined)
        // Abort if the user manually stopped/restarted (which clears history) or
        // another process is already running or autoRestart was turned off.
        if (!this.autoRestartHistory.has(toolId)) return
        if (this.processes.has(toolId)) return
        const currentTool = this.store.get(toolId)
        if (!currentTool?.autoRestart) return
        // Suppress browser auto-open on background crash recovery.
        await this.start(toolId, { openUrlWhenReady: false, origin })
      })()
    }, delayMs)
    this.autoRestartTimers.set(toolId, timer)
    return true
  }

  /** Run fn after every previously queued library-mutating launch step. */
  private enqueueLibraryWrite<T>(fn: () => Promise<T> | T): Promise<T> {
    const run = this.libraryWriteChain.then(fn, fn)
    this.libraryWriteChain = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async openReadyUrl(toolId: string, url: string): Promise<void> {
    if (!this.options.onReadyUrl) return
    try {
      await this.options.onReadyUrl(url)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.runtime.appendLog(toolId, 'system', `Tool is running, but its URL could not be opened: ${message}`)
    }
  }
}
