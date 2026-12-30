/**
 * Companion (2.4) glue for the main process: owns the server's lifetime
 * against the preferences, the certificate, the keep-awake blocker, and the
 * status the Settings pane shows. The server itself (shared/companion-server)
 * knows nothing about Electron.
 */
import { app, BrowserWindow, dialog, powerMonitor, powerSaveBlocker } from 'electron'
import fs from 'node:fs'
import { buildActivityBoard } from '../shared/activity-board'
import type { CapabilityGapStore } from '../shared/capability-gap-store'
import { certificateCoversAddress, ensureCompanionCertificate, replaceCompanionCertificate, type CompanionCertificate } from '../shared/companion-cert'
import type { CompanionDraft, CompanionStatus, CompanionToolIcon, PairedDeviceView } from '../shared/companion-contracts'
import {
  listCompanionInterfaces,
  resolveBindAddress,
  validateCompanionPort,
} from '../shared/companion-net'
import { previewBlocker, toolUrlHost } from '../shared/companion-preview-policy'
import type { PreviewProxy, PreviewTarget } from '../shared/companion-preview'
import type { CompanionHost, CompanionServer } from '../shared/companion-server'
import { CompanionDeviceStore, companionDir } from '../shared/companion-store'
import path from 'node:path'
import type { RegisterOutcome, Tool, ToolRuntimeState, UiPrefs } from '../shared/contracts'
import { toolFailureNotice } from '../shared/desktop-status'
import { launchOriginLabel } from '../shared/types'
import { ensureVapidKeys, parsePushSubscription, sendWebPush, type PushMessage } from '../shared/web-push'
import type { DesignProfileStore } from '../shared/design-profile-store'
import { buildErrorReport, buildReceiptReport } from '../shared/launch-diagnostics'
import type { LibraryStore } from '../shared/library-store'
import type { PrefsStore } from '../shared/prefs-store'
import type { ProcessManager } from '../shared/process-manager'
import type { ReceiptStore } from '../shared/receipt-store'
import { startCollection, stopCollection } from '../shared/collection-launch'
import { acceptToolDraft, publicToolDraft, type ToolDraftStore } from '../shared/tool-draft-store'
import { deriveLibraryHealth } from '../shared/tool-health'
import type { VerificationRunner } from '../shared/verification-runner'

export interface CompanionManagerDeps {
  prefs: PrefsStore
  store: LibraryStore
  processes: ProcessManager
  receipts: ReceiptStore
  verification: VerificationRunner
  capabilityGaps: CapabilityGapStore
  designProfiles: DesignProfileStore
  toolDrafts: ToolDraftStore
  sendToRenderer: (channel: string, ...args: unknown[]) => void
  /** The phone's owner opened this tool (a preview); it is theirs and is not idle-stopped. */
  onUserTouch?: (toolId: string) => void
  dataRoot: string
  /** Built renderer output: `<staticRoot>/companion/index.html`, `<staticRoot>/assets`. */
  staticRoot: string
  iconPngPath: string
}

/** Release the power-save blocker this long after the last phone disconnects. */
const KEEP_AWAKE_GRACE_MS = 60_000

/** What the phone says after Accept; the desktop sheet uses the same words. */
const DRAFT_OUTCOME_COPY: Partial<Record<RegisterOutcome, string>> = {
  saved: 'Saved. Start it from the tool list when you want it running.',
  needs_setup: 'Saved. It still needs setup on the Mac before it can run.',
  saved_needs_review: 'Saved. Review the launch command on the Mac before you run it.',
  saved_launch_failed: 'Saved, but the first launch failed. The draft is cleared.',
  launched: 'Saved and running.',
  invalid_folder: 'That folder is gone. The draft is still here.',
}

export function prefsPatchAffectsCompanion(patch: Partial<UiPrefs>): boolean {
  return (
    patch.companionEnabled !== undefined ||
    patch.companionBindAddress !== undefined ||
    patch.companionPort !== undefined ||
    patch.companionKeepAwake !== undefined
  )
}

export class CompanionManager {
  private server: CompanionServer | null = null
  /** Phase B: one listener per running tool with remotePreview on. */
  private preview: PreviewProxy | null = null
  private previewSync: Promise<void> = Promise.resolve()
  private previewErrors = new Map<string, string>()
  /** Created on first use so a Mac with Companion off never gets a companion/ folder. */
  private deviceStore: CompanionDeviceStore | null = null
  private cert: CompanionCertificate | null = null
  private error: string | null = null
  private blockerId: number | null = null
  private releaseTimer: ReturnType<typeof setTimeout> | null = null
  private clientCount = 0
  private iconFor: (tool: Tool) => CompanionToolIcon | null = () => null
  /** Serializes start/stop so two quick pref flips cannot interleave. */
  private pending: Promise<void> = Promise.resolve()
  /** What the running server was started with, to know when a pref change needs a restart. */
  private running: { address: string; port: number } | null = null
  private networkTimer: ReturnType<typeof setInterval> | null = null
  private lastInterfaces = ''

  constructor(private readonly deps: CompanionManagerDeps) {}

  private get devices(): CompanionDeviceStore {
    if (!this.deviceStore) this.deviceStore = new CompanionDeviceStore(this.deps.dataRoot)
    return this.deviceStore
  }

  /** Paired devices without creating the store: none until a file exists. */
  private listDevices(): PairedDeviceView[] {
    if (this.deviceStore) return this.deviceStore.list()
    if (!fs.existsSync(path.join(companionDir(this.deps.dataRoot), 'devices.json'))) return []
    return this.devices.list()
  }

  /** Bring the server in line with prefs.json. Safe to call on every prefs change. */
  applyPrefs(): Promise<void> {
    this.pending = this.pending.then(() => this.reconcile()).catch((err) => {
      this.error = err instanceof Error ? err.message : String(err)
      this.publish()
    })
    return this.pending
  }

  private async reconcile(): Promise<void> {
    const prefs = this.deps.prefs.get()
    // Registrations already waiting at launch are not news.
    if (!this.knownDraftIds) {
      try { this.knownDraftIds = new Set(this.deps.toolDrafts.list().map((draft) => draft.id)) } catch { /* next change seeds it */ }
    }
    if (!prefs.companionKeepAwake) this.releaseBlocker()
    // Turned on while a phone is already connected.
    else if (this.clientCount > 0) this.onClientsChanged(this.clientCount)
    if (!prefs.companionEnabled) {
      await this.stopServer()
      this.error = null
      this.publish()
      return
    }
    const interfaces = listCompanionInterfaces()
    const bind = resolveBindAddress(prefs.companionBindAddress, interfaces)
    const port = validateCompanionPort(prefs.companionPort)
    if (!bind.ok) {
      await this.stopServer()
      this.error = bind.reason
      this.publish()
      return
    }
    if (port === null) {
      await this.stopServer()
      this.error = 'Choose a port between 1024 and 65535.'
      this.publish()
      return
    }
    if (this.running && this.running.address === bind.address && this.running.port === port) {
      this.error = null
      this.publish()
      return
    }
    await this.stopServer()
    try {
      this.cert = this.cert || ensureCompanionCertificate(this.deps.dataRoot, interfaces.map((item) => item.address))
      // The server (ws) and proxy modules load only when Companion is on.
      const { CompanionServer } = await import('../shared/companion-server')
      const { PreviewProxy } = await import('../shared/companion-preview')
      const { companionToolIcon } = await import('./companion-icons')
      this.iconFor = (tool) => companionToolIcon(tool, this.deps.store.getIconsDir())
      const server = new CompanionServer({
        host: this.host(),
        devices: this.devices,
        tls: { key: this.cert.key, cert: this.cert.cert, fingerprint: this.cert.fingerprint },
        staticRoot: this.deps.staticRoot,
        iconPngPath: this.deps.iconPngPath,
        onClientsChanged: (count) => this.onClientsChanged(count),
        onDevicesChanged: () => this.publish(),
        onDeviceRevoked: (id) => this.preview?.revokeDevice(id),
        log: (message) => console.log(`[shelf] ${message}`),
      })
      await server.listen(bind.address, port)
      this.server = server
      this.running = { address: bind.address, port }
      this.error = null
      this.preview = new PreviewProxy({
        bindAddress: bind.address,
        tls: { key: this.cert.key, cert: this.cert.cert },
        // Previews live right above the Companion port (wrapping safely if
        // Companion itself is at 65535) and never collide with a tool's own port.
        basePort: port < 65535 ? port + 1 : 48621,
        reservedPorts: () => {
          const ports = [port]
          for (const tool of this.deps.store.list()) {
            if (tool.port) ports.push(tool.port)
          }
          return ports
        },
        log: (message) => console.log(`[shelf] ${message}`),
      })
      this.syncPreviews()
    } catch (err) {
      this.server = null
      this.running = null
      const detail = err instanceof Error ? err.message : String(err)
      this.error = /EADDRINUSE/.test(detail)
        ? `Port ${port} is already in use on ${bind.address}. Choose another port.`
        : detail
    }
    this.publish()
  }

  private async stopServer(): Promise<void> {
    const server = this.server
    this.server = null
    this.running = null
    const preview = this.preview
    this.preview = null
    this.previewErrors.clear()
    if (preview) await preview.releaseAll()
    if (server) await server.close()
    this.onClientsChanged(0)
  }

  // ---- preview proxy (Phase B) ----------------------------------------------

  /**
   * Bring the preview listeners in line with the library and the process
   * table: one per tool that is running, has remotePreview on, and serves on
   * loopback. Called on every process transition and library change; the
   * work is serialized so a quick stop/start cannot interleave.
   */
  syncPreviews(): void {
    this.previewSync = this.previewSync.then(() => this.reconcilePreviews()).catch((err) => {
      console.error('[shelf] preview sync failed:', err)
    })
  }

  private async reconcilePreviews(): Promise<void> {
    const proxy = this.preview
    if (!proxy) return
    const states = new Map(this.deps.processes.peekStates().map((state) => [state.toolId, state]))
    const wanted = new Map<string, PreviewTarget>()
    for (const tool of this.deps.store.list()) {
      if (!tool.remotePreview || previewBlocker(tool)) continue
      const state = states.get(tool.id)
      if (state?.status !== 'running') continue
      const port = state.port ?? tool.port
      if (!port) continue
      const backend = (toolUrlHost(tool.url) && tool.url?.toLowerCase().startsWith('https:')) ? 'https' : 'http'
      wanted.set(tool.id, { toolId: tool.id, port, backend })
    }
    for (const toolId of proxy.activeToolIds()) {
      if (!wanted.has(toolId)) {
        await proxy.release(toolId)
        this.previewErrors.delete(toolId)
      }
    }
    for (const target of wanted.values()) {
      try {
        await proxy.ensure(target)
        this.previewErrors.delete(target.toolId)
      } catch (err) {
        this.previewErrors.set(target.toolId, err instanceof Error ? err.message : String(err))
      }
    }
  }

  /**
   * Interfaces come and go after launch: Tailscale connects a little after
   * login, Wi-Fi hands out a new address, the Mac wakes on another network.
   * Without this, Companion stayed off (or bound to a dead address) until a
   * Companion setting was touched.
   */
  watchNetwork(): void {
    if (this.networkTimer) return
    const seen = () => listCompanionInterfaces().map((item) => item.address).sort().join(',')
    const check = (force = false) => {
      if (!this.deps.prefs.get().companionEnabled) return
      const now = seen()
      if (!force && now === this.lastInterfaces) return
      this.lastInterfaces = now
      void this.applyPrefs()
    }
    this.lastInterfaces = seen()
    this.networkTimer = setInterval(() => check(), 20_000)
    this.networkTimer.unref?.()
    powerMonitor.on('resume', () => check(true))
  }

  async shutdown(): Promise<void> {
    if (this.networkTimer) clearInterval(this.networkTimer)
    this.networkTimer = null
    await this.stopServer()
    this.releaseBlocker()
  }

  status(): CompanionStatus {
    const prefs = this.deps.prefs.get()
    const interfaces = listCompanionInterfaces()
    const listening = this.server?.listening || null
    const bind = resolveBindAddress(prefs.companionBindAddress, interfaces)
    return {
      enabled: prefs.companionEnabled,
      running: Boolean(listening),
      url: listening?.url || null,
      bindAddress: listening?.address || null,
      port: prefs.companionPort,
      interfaces,
      tailscaleDetected: interfaces.some((item) => item.tailscale),
      certFingerprint: this.cert?.fingerprintDisplay || null,
      certificateWarning: this.cert && bind.ok && !certificateCoversAddress(this.cert.cert, bind.address)
        ? `The saved certificate does not cover ${bind.address}. Replace it and trust the new certificate on your phone.`
        : null,
      keepAwakeActive: this.blockerId !== null,
      connectedClients: this.clientCount,
      error: this.error,
      devices: this.listDevices(),
      pairing: this.server?.pairingState() || null,
    }
  }

  beginPairing(): CompanionStatus {
    if (!this.server) throw new Error(this.error || 'Turn Companion on before pairing a device.')
    this.server.beginPairing()
    this.publish()
    return this.status()
  }

  cancelPairing(): CompanionStatus {
    this.server?.cancelPairing()
    this.publish()
    return this.status()
  }

  revokeDevice(id: string): CompanionStatus {
    if (this.server) this.server.revokeDevice(id)
    else this.devices.revoke(id)
    this.publish()
    return this.status()
  }

  renameDevice(id: string, name: string): CompanionStatus {
    this.devices.rename(id, name)
    this.publish()
    return this.status()
  }

  /** Explicit replacement after an address change; phones must trust the new pair. */
  replaceCertificate(): Promise<CompanionStatus> {
    const operation = this.pending.then(async () => {
      const interfaces = listCompanionInterfaces()
      const bind = resolveBindAddress(this.deps.prefs.get().companionBindAddress, interfaces)
      if (!bind.ok) throw new Error(bind.reason)
      const cert = replaceCompanionCertificate(this.deps.dataRoot, interfaces.map((item) => item.address))
      await this.stopServer()
      this.cert = cert
      await this.reconcile()
      return this.status()
    })
    this.pending = operation.then(() => undefined, () => undefined)
    return operation
  }

  /** Save the certificate so the phone can install and trust it. */
  async exportCertificate(window: BrowserWindow | null): Promise<{ saved: boolean; path?: string }> {
    const cert = this.cert || ensureCompanionCertificate(
      this.deps.dataRoot,
      listCompanionInterfaces().map((item) => item.address),
    )
    this.cert = cert
    const options: Electron.SaveDialogOptions = {
      title: 'Save the Companion certificate',
      defaultPath: 'Shelf Companion.crt',
      filters: [{ name: 'Certificate', extensions: ['crt', 'pem'] }],
    }
    const result = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return { saved: false }
    fs.writeFileSync(result.filePath, cert.cert, 'utf8')
    return { saved: true, path: result.filePath }
  }

  broadcast(channel: string, payload: unknown): void {
    if (channel === 'process:update') this.noteToolState(payload as ToolRuntimeState)
    this.server?.broadcast(channel, payload)
    // A tool starting or stopping is exactly when a preview listener comes or goes.
    if (channel === 'process:update' && this.preview) this.syncPreviews()
  }

  notifyLibraryChanged(): void {
    this.server?.notifyLibraryChanged()
    if (this.preview) this.syncPreviews()
  }

  notifyDraftsChanged(): void {
    this.server?.notifyDraftsChanged()
    this.noteDrafts()
  }

  // ---- phone alerts (2.6) -------------------------------------------------

  /** Draft ids already seen, so only a newly staged registration alerts. */
  private knownDraftIds: Set<string> | null = null
  private lastToolStatus = new Map<string, ToolRuntimeState['status']>()
  private lastAlertAt = new Map<string, number>()

  private alertsOn(): boolean {
    const prefs = this.deps.prefs.get()
    return prefs.companionEnabled && prefs.companionNotifications
  }

  /**
   * Send one alert to every phone that turned notifications on. This is the
   * one place Shelf reaches the phone's push service; it does nothing while
   * the setting is off. At most one alert per subject a minute.
   */
  private async alertPhones(message: PushMessage, urgent = false): Promise<void> {
    if (!this.alertsOn()) return
    const subject = message.tag || message.title
    const now = Date.now()
    for (const [key, at] of this.lastAlertAt) if (now - at >= 60_000) this.lastAlertAt.delete(key)
    if (this.lastAlertAt.has(subject)) return
    // An agent chooses how many folders it stages and what they are called;
    // it does not get to choose how often the phone buzzes.
    if (this.lastAlertAt.size >= 4) return
    this.lastAlertAt.set(subject, now)
    try {
      if (!fs.existsSync(path.join(companionDir(this.deps.dataRoot), 'devices.json'))) return
      const targets = this.devices.pushTargets()
      if (targets.length === 0) return
      const keys = ensureVapidKeys(companionDir(this.deps.dataRoot))
      await Promise.all(targets.map(async (target) => {
        if ((await sendWebPush(target.push, message, keys, { urgent })) !== 'gone') return
        // The phone unsubscribed or was reset; stop sending to it.
        this.devices.setPush(target.id, null)
        this.publish()
      }))
    } catch (err) {
      console.warn('Companion: could not send a phone alert:', err instanceof Error ? err.message : err)
    }
  }

  private noteDrafts(): void {
    let drafts: { id: string; name: string; client?: string }[]
    try {
      drafts = this.deps.toolDrafts.list().map((draft) => publicToolDraft(draft))
    } catch {
      return
    }
    const known = this.knownDraftIds
    this.knownDraftIds = new Set(drafts.map((draft) => draft.id))
    if (!known) return
    for (const draft of drafts.filter((item) => !known.has(item.id)).slice(0, 3)) {
      void this.alertPhones({
        title: `${launchOriginLabel({ kind: 'mcp', client: draft.client }) || 'An agent'} wants to add ${draft.name}`,
        body: 'Open Shelf to review it. Nothing runs until you accept.',
        url: '/',
        tag: `draft:${draft.id}`,
      })
    }
  }

  private noteToolState(state: ToolRuntimeState): void {
    if (!state?.toolId) return
    const previous = this.lastToolStatus.get(state.toolId)
    this.lastToolStatus.set(state.toolId, state.status)
    const tool = this.deps.store.get(state.toolId)
    if (!tool) return
    // A start the user is watching fail in Shelf's own window is not news.
    const notice = toolFailureNotice(previous, state, tool.name, Boolean(BrowserWindow.getFocusedWindow()))
    if (!notice) return
    void this.alertPhones(
      { title: notice.title, body: notice.body, url: `/#/tools/${encodeURIComponent(state.toolId)}`, tag: `tool:${state.toolId}` },
      true,
    )
  }

  private publish(): void {
    this.deps.sendToRenderer('companion:status', this.status())
  }

  // ---- keep awake -------------------------------------------------------

  private onClientsChanged(count: number): void {
    this.clientCount = count
    const wanted = this.deps.prefs.get().companionKeepAwake
    if (count > 0 && wanted) {
      if (this.releaseTimer) clearTimeout(this.releaseTimer)
      this.releaseTimer = null
      if (this.blockerId === null) this.blockerId = powerSaveBlocker.start('prevent-app-suspension')
    } else if (count === 0 && this.blockerId !== null && !this.releaseTimer) {
      this.releaseTimer = setTimeout(() => {
        this.releaseTimer = null
        if (this.clientCount === 0) this.releaseBlocker()
        this.publish()
      }, KEEP_AWAKE_GRACE_MS)
      this.releaseTimer.unref?.()
    }
    this.publish()
  }

  private releaseBlocker(): void {
    if (this.releaseTimer) clearTimeout(this.releaseTimer)
    this.releaseTimer = null
    if (this.blockerId !== null && powerSaveBlocker.isStarted(this.blockerId)) powerSaveBlocker.stop(this.blockerId)
    this.blockerId = null
  }

  // ---- what the server may do -------------------------------------------

  private host(): CompanionHost {
    const { store, processes, receipts, verification, capabilityGaps, designProfiles, toolDrafts, prefs } = this.deps
    const listDrafts = (): CompanionDraft[] =>
      toolDrafts.list().map((draft) => {
        const view = publicToolDraft(draft)
        return {
          id: view.id,
          name: view.name,
          projectPath: view.projectPath,
          launchCommand: view.launchCommand,
          port: view.port,
          envKeys: view.envKeys,
          client: view.client,
          description: view.description,
          capabilities: view.capabilities,
          remotePreview: view.remotePreview,
          updatedAt: view.updatedAt,
        }
      })
    const originFor = (device: PairedDeviceView) => ({
      origin: { kind: 'companion' as const, client: device.name },
      // The phone is elsewhere; opening the tool's URL on the Mac would surprise nobody usefully.
      openUrlWhenReady: false,
    })
    return {
      appVersion: app.getVersion(),
      listTools: () => store.list(),
      listCollections: () => store.listCollections(),
      getStates: () => processes.getStates(),
      peekStates: () => processes.peekStates(),
      health: async () => deriveLibraryHealth(store.list(), processes.peekStates()),
      board: () => buildActivityBoard({ store, verification, receipts, capabilityGaps, designProfiles, toolDrafts }),
      start: (toolId, device) => processes.start(toolId, originFor(device)),
      stop: (toolId) => processes.stop(toolId),
      restart: (toolId, device) => processes.restart(toolId, originFor(device)),
      logs: (toolId, runId) => processes.getLogs(toolId, runId),
      errorReport: async (toolId, runId) => {
        const tool = store.get(toolId)
        if (!tool) return null
        if (runId) {
          const receipt = receipts.get(runId)
          if (!receipt || receipt.toolId !== toolId) throw new Error('This run is no longer available for the selected tool.')
          return buildReceiptReport(tool, receipt, processes.getLogs(toolId, runId))
        }
        const state = await processes.getState(toolId)
        return buildErrorReport(tool, state, processes.getLogs(toolId))
      },
      receipts: (toolId) => receipts.list({ toolId, limit: 50 }),
      startCollection: (collectionId, device) => startCollection(collectionId, { store, processes }, originFor(device)),
      stopCollection: (collectionId) => stopCollection(collectionId, { store, processes }),
      keepAwakeActive: () => this.blockerId !== null,
      toolIcon: (tool) => this.iconFor(tool),
      previewReady: (toolId) => Boolean(this.preview?.listening(toolId)),
      previewGrant: async (toolId, device) => {
        const tool = store.get(toolId)
        if (!tool) throw new Error('That tool is no longer in the library.')
        if (!tool.remotePreview) throw new Error('Remote preview is off for this tool. Turn it on in the tool editor on your Mac (Advanced).')
        try { this.deps.onUserTouch?.(toolId) } catch { /* advisory */ }
        const blocker = previewBlocker(tool)
        if (blocker) throw new Error(blocker)
        const state = processes.peekState(toolId)
        if (state.status !== 'running') throw new Error('Start the tool first; preview follows once it is running.')
        if (!this.preview) throw new Error('Companion is not running.')
        if (!this.preview.listening(toolId)) {
          // The listener may still be coming up after the start; give it one sync.
          this.syncPreviews()
          await this.previewSync
        }
        const failure = this.previewErrors.get(toolId)
        if (failure) throw new Error(failure)
        if (!this.devices.list().some((item) => item.id === device.id)) throw new Error('This device is no longer paired.')
        return this.preview.issueTicket(toolId, device.id)
      },
      listDrafts,
      acceptDraft: async (id, updatedAt, device) => {
        // The same path as the desktop sheet: save as shown, never launch.
        const uiPrefs = prefs.get()
        const result = await acceptToolDraft(id, toolDrafts, { store, processes }, {
          expectedUpdatedAt: updatedAt,
          toolDefaults: {
            iconLucide: uiPrefs.defaultIconLucide,
            iconColor: uiPrefs.defaultIconColor,
            iconBackground: uiPrefs.defaultIconBackground,
          },
        })
        this.deps.sendToRenderer('data:external-change', 'tool-drafts.json')
        this.deps.sendToRenderer('data:external-change', 'library.json')
        this.notifyLibraryChanged()
        this.notifyDraftsChanged()
        console.log(`Companion: ${device.name} accepted draft ${id} (${result.outcome})`)
        return { outcome: result.outcome, message: DRAFT_OUTCOME_COPY[result.outcome] || `Saved (${result.outcome}).` }
      },
      rejectDraft: (id, updatedAt, device) => {
        toolDrafts.delete(id, updatedAt)
        this.deps.sendToRenderer('data:external-change', 'tool-drafts.json')
        this.notifyDraftsChanged()
        console.log(`Companion: ${device.name} rejected draft ${id}`)
        return { outcome: 'rejected', message: 'Rejected. Nothing was saved.' }
      },
      pushInfo: (device) => {
        const enabled = prefs.get().companionNotifications
        return {
          enabled,
          key: enabled ? ensureVapidKeys(companionDir(this.deps.dataRoot)).publicKey : null,
          subscribed: this.devices.pushTargets().some((target) => target.id === device.id),
        }
      },
      pushSubscribe: (device, subscription) => {
        if (!prefs.get().companionNotifications) {
          throw new Error('Phone notifications are off. Turn them on in Settings → Companion on the Mac.')
        }
        this.devices.setPush(device.id, parsePushSubscription(subscription))
        this.publish()
      },
      pushUnsubscribe: (device) => {
        this.devices.setPush(device.id, null)
        this.publish()
      },
    }
  }
}
