/**
 * The playable demo's stand-in for the desktop bridge (shared/desktop-api.ts).
 *
 * shelfmcp.com embeds the real renderer in an iframe; this file gives it a
 * `window.shelf` that lives entirely in the page. Nothing here touches a
 * disk, a process, or a network: tools "start" on a timer, logs are canned,
 * and every write lands in memory and is gone on reload.
 *
 * The demo data is invented. Never copy a real library in here.
 *
 * One scripted beat: Portfolio Site fails its first launch with a port
 * conflict, so a visitor sees the diagnosis and "Launch on a free port".
 */
import type { ShelfApi } from '../shared/desktop-api'
import type {
  CapabilityGap,
  Collection,
  LogLine,
  StartOptions,
  Tool,
  ToolDraft,
  ToolRuntimeState,
  UiPrefs,
} from '../shared/contracts'
import { version } from '../package.json'
import { DEFAULT_UI_PREFS } from '../shared/types'

const NOW = new Date().toISOString()
const ROOT = '/Users/you/Shelf Tools'
const SERVER_PATH = '/Applications/Shelf.app/Contents/Resources/mcp/server.js'

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

function tool(
  i: number,
  name: string,
  iconLucide: string,
  iconBackground: string,
  description: string,
  port: number,
  favorite: boolean,
  capabilities: string[] = [],
): Tool {
  return {
    id: `demo-${i}`,
    name,
    launchCommand: 'npm run dev',
    description,
    projectPath: `${ROOT}/${slug(name)}`,
    tags: [],
    capabilities,
    agentAccess: [],
    favorite,
    port,
    url: `http://127.0.0.1:${port}`,
    iconLucide,
    iconColor: '#ffffff',
    iconBackground,
    createdAt: NOW,
    updatedAt: NOW,
  }
}

let tools: Tool[] = [
  tool(0, 'Audio Transcriber', 'AudioLines', '#3b82f6', 'Upload audio and transcribe it locally into clean, agent-readable text.', 4101, false, ['transcribe audio']),
  tool(1, 'Brand Kit', 'Palette', '#a34bfa', 'Colors, type and logo rules for every tool you build, in one place.', 4102, true),
  tool(2, 'Doc Converter', 'FileText', '#30b8d4', 'Convert Word, PDF and Markdown files in batches, right on your Mac.', 4103, true, ['convert documents']),
  tool(3, 'Image Prepper', 'Image', '#f59e0b', 'Resize and compress photos for the web. Keeps the originals untouched.', 4104, false, ['batch-optimize images']),
  tool(4, 'Invoice Builder', 'Receipt', '#ec4899', 'Turn a timesheet into a clean PDF invoice you can send.', 4105, false),
  tool(5, 'Portfolio Site', 'PanelsTopLeft', '#f97316', 'Local preview of the portfolio site with live reload.', 4106, true),
  tool(6, 'Render Queue', 'Clapperboard', '#6366f1', 'Queue video renders and watch each one finish.', 4107, false),
  tool(7, 'Task Board', 'ListChecks', '#f43f5e', 'A simple board for the week: what is next, doing and done.', 4108, true),
]

let collections: Collection[] = [
  { id: 'demo-clients', name: 'Client Sites', toolIds: ['demo-4', 'demo-5'], createdAt: NOW, updatedAt: NOW } as Collection,
  { id: 'demo-media', name: 'Media Studio', toolIds: ['demo-0', 'demo-6'], createdAt: NOW, updatedAt: NOW } as Collection,
]

let drafts: ToolDraft[] = [
  {
    id: 'draft-receipts',
    projectPath: `${ROOT}/receipt-scanner`,
    name: 'Receipt Scanner',
    launchCommand: 'npm run dev',
    port: 4109,
    url: 'http://127.0.0.1:4109',
    envKeys: ['OCR_API_KEY'],
    client: 'Claude Code',
    description: 'Read totals and dates from photographed receipts.',
    capabilities: ['extract receipt data'],
    createdAt: NOW,
    updatedAt: NOW,
  },
]

let gaps: CapabilityGap[] = [
  {
    id: 'gap-pdf',
    capabilities: ['fill pdf forms'],
    task: 'Fill PDF forms',
    reason: 'No tool in the library declares this capability.',
    relatedToolIds: [],
    status: 'open',
    occurrenceCount: 3,
    examples: [{ task: 'Fill in the W-9 for the new client', at: NOW }],
    createdAt: NOW,
    updatedAt: NOW,
    lastRequestedAt: NOW,
  },
]

let prefs: UiPrefs = {
  ...DEFAULT_UI_PREFS,
  appearance: 'dark',
  uiMode: 'simple',
  globalShortcutEnabled: false,
  onboardingCompletedVersion: version,
}

/** The scripted failure: this tool's port is "taken" until a free-port launch. */
const CONFLICT_TOOL = 'demo-5'
let conflictHealed = false

const states = new Map<string, ToolRuntimeState>()
const logs = new Map<string, LogLine[]>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

const runtimeListeners = new Set<(state: ToolRuntimeState) => void>()
const logListeners = new Set<(line: LogLine) => void>()
const dataListeners = new Set<(filename: string) => void>()

function subscribe<T>(set: Set<T>, cb: T): () => void {
  set.add(cb)
  return () => {
    set.delete(cb)
  }
}

function setState(next: ToolRuntimeState): ToolRuntimeState {
  states.set(next.toolId, next)
  for (const cb of runtimeListeners) cb(next)
  if (next.status === 'running') tellHost('launched')
  if (next.status === 'stopped') tellHost('stopped')
  if (next.status === 'error') tellHost('launch-failed')
  return next
}

function log(toolId: string, stream: LogLine['stream'], text: string) {
  const line: LogLine = {
    id: `${toolId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    toolId,
    stream,
    text,
    at: new Date().toISOString(),
  }
  const list = logs.get(toolId) ?? []
  list.push(line)
  logs.set(toolId, list.slice(-200))
  for (const cb of logListeners) cb(line)
}

function after(toolId: string, ms: number, run: () => void) {
  const pending = timers.get(toolId)
  if (pending) clearTimeout(pending)
  timers.set(toolId, setTimeout(run, ms))
}

function stateOf(toolId: string): ToolRuntimeState {
  return states.get(toolId) ?? { toolId, status: 'stopped' }
}

function run(toolId: string, port: number | undefined, startedBy: ToolRuntimeState['startedBy']) {
  log(toolId, 'system', '$ npm run dev')
  setState({ toolId, status: 'starting', port, startedBy })
  after(toolId, 900, () => {
    log(toolId, 'stdout', `  ready in 412 ms`)
    log(toolId, 'stdout', `  ➜  Local:   http://127.0.0.1:${port ?? 3000}/`)
    log(toolId, 'system', `Port ${port ?? 3000} answered. Running.`)
    setState({
      toolId,
      status: 'running',
      port,
      pid: 40000 + Math.floor(Math.random() * 9000),
      startedAt: new Date().toISOString(),
      origin: 'local',
      startedBy,
    })
  })
}

async function startTool(toolId: string, options?: StartOptions): Promise<ToolRuntimeState> {
  const found = tools.find((t) => t.id === toolId)
  if (!found) return setState({ toolId, status: 'error', code: 'tool_not_found', message: 'Tool not found.' })
  const current = stateOf(toolId)
  if (current.status === 'running' || current.status === 'starting') return current

  if (toolId === CONFLICT_TOOL && !conflictHealed) {
    if (options?.onPortConflict !== 'reassign') {
      log(toolId, 'system', '$ npm run dev')
      log(toolId, 'stderr', `Error: listen EADDRINUSE: address already in use 127.0.0.1:${found.port}`)
      return setState({
        toolId,
        status: 'error',
        code: 'port_in_use',
        remedy: 'reassign_port',
        message: `Port ${found.port} is in use by another process.`,
        detail: `Port ${found.port} is in use by another process.`,
        port: found.port,
        exitCode: 1,
      })
    }
    conflictHealed = true
    const freePort = 4116
    tools = tools.map((t) =>
      t.id === toolId ? { ...t, port: freePort, url: `http://127.0.0.1:${freePort}`, updatedAt: new Date().toISOString() } : t,
    )
    log(toolId, 'system', `Port ${found.port} is busy. Launching on free port ${freePort}.`)
    run(toolId, freePort, options?.origin ?? { kind: 'gui' })
    for (const cb of dataListeners) cb('library.json')
    return stateOf(toolId)
  }

  run(toolId, found.port, options?.origin ?? { kind: 'gui' })
  return stateOf(toolId)
}

async function stopTool(toolId: string): Promise<ToolRuntimeState> {
  const current = stateOf(toolId)
  if (current.status === 'stopped' || current.status === 'error') {
    return setState({ toolId, status: 'stopped' })
  }
  setState({ ...current, status: 'stopping' })
  after(toolId, 450, () => {
    log(toolId, 'system', 'Stopped.')
    setState({ toolId, status: 'stopped', exitCode: 0 })
  })
  return stateOf(toolId)
}

// Three tools are already up when the visitor arrives; one was started by an agent.
for (const [id, startedBy] of [
  ['demo-1', { kind: 'gui' }],
  ['demo-2', { kind: 'gui' }],
  ['demo-3', { kind: 'mcp', client: 'Claude Code' }],
] as const) {
  const t = tools.find((entry) => entry.id === id)!
  states.set(id, {
    toolId: id,
    status: 'running',
    port: t.port,
    pid: 41000 + Number(id.slice(-1)),
    startedAt: new Date(Date.now() - 42 * 60_000).toISOString(),
    origin: 'local',
    startedBy,
  })
  logs.set(id, [
    { toolId: id, stream: 'system', text: '$ npm run dev', at: NOW },
    { toolId: id, stream: 'stdout', text: `  ➜  Local:   http://127.0.0.1:${t.port}/`, at: NOW },
    { toolId: id, stream: 'system', text: `Port ${t.port} answered. Running.`, at: NOW },
  ])
}

function mcpStatus(configPath: string) {
  return {
    connected: true,
    matches: true,
    configPath,
    configExists: true,
    serverPath: SERVER_PATH,
    serverOk: true,
    nodeCommand: 'node',
    nodeOk: true,
    message: 'Connected.',
  }
}

/** Tell the page that embeds the demo what just happened (a toast, a caption). */
function tellHost(event: string, detail?: string) {
  try {
    window.parent?.postMessage({ source: 'shelf-demo', event, detail }, window.location.origin)
  } catch {
    // Standalone demo page: nobody is listening.
  }
}

const core: Partial<ShelfApi> = {
  // —— library ——
  listTools: async () => {
    tellHost('ready')
    return tools
  },
  getToolHealth: async () => [],
  getLibraryRecovery: async () => null,
  saveTool: async (next) => {
    const saved = { ...next, updatedAt: new Date().toISOString() }
    tools = tools.some((t) => t.id === saved.id)
      ? tools.map((t) => (t.id === saved.id ? saved : t))
      : [...tools, saved]
    return saved
  },
  deleteTool: async (id) => {
    tools = tools.filter((t) => t.id !== id)
    collections = collections.map((c) => ({ ...c, toolIds: c.toolIds.filter((t) => t !== id) }))
  },
  listCollections: async () => collections,
  saveCollection: async (next) => {
    collections = collections.some((c) => c.id === next.id)
      ? collections.map((c) => (c.id === next.id ? next : c))
      : [...collections, next]
    return next
  },
  deleteCollection: async (id) => {
    collections = collections.filter((c) => c.id !== id)
  },

  // —— processes ——
  getRuntimeStates: async () => [...states.values()],
  startTool,
  stopTool,
  restartTool: async (id) => {
    await stopTool(id)
    await new Promise((resolve) => setTimeout(resolve, 500))
    return startTool(id)
  },
  startCollection: async (id) => {
    const collection = collections.find((c) => c.id === id)
    for (const toolId of collection?.toolIds ?? []) await startTool(toolId)
    return { collectionId: id, name: collection?.name ?? '', results: [] }
  },
  stopCollection: async (id) => {
    const collection = collections.find((c) => c.id === id)
    for (const toolId of collection?.toolIds ?? []) await stopTool(toolId)
    return { collectionId: id, name: collection?.name ?? '', results: [] }
  },
  getLogs: async (id) => logs.get(id) ?? [],
  getErrorReport: async () => null,
  listReceipts: async () => [],
  clearReceipts: async () => ({ removed: 0 }),
  onRuntimeUpdate: (cb) => subscribe(runtimeListeners, cb),
  onLogLine: (cb) => subscribe(logListeners, cb),
  onExternalDataChange: (cb) => subscribe(dataListeners, cb),

  // —— needs you ——
  listToolDrafts: async () => drafts,
  acceptToolDraft: async (id) => {
    const draft = drafts.find((d) => d.id === id)
    drafts = drafts.filter((d) => d.id !== id)
    if (!draft) throw new Error('That draft is gone.')
    const created: Tool = {
      ...tool(tools.length, draft.name, 'ScanLine', '#14b8a6', draft.description ?? '', draft.port ?? 4109, false, draft.capabilities),
      launchCommand: draft.launchCommand,
      projectPath: draft.projectPath,
    }
    tools = [...tools, created]
    for (const cb of dataListeners) cb('library.json')
    tellHost('accepted', draft.name)
    return {
      outcome: 'saved',
      tool: created,
      autoRunnable: true,
      autoRunReason: '',
      setupNeeds: [],
      issues: [],
      created: true,
    }
  },
  rejectToolDraft: async (id) => {
    tellHost('rejected', drafts.find((d) => d.id === id)?.name)
    drafts = drafts.filter((d) => d.id !== id)
  },
  listCapabilityGaps: async (opts) => (opts?.status ? gaps.filter((g) => g.status === opts.status) : gaps),
  updateCapabilityGapStatus: async (id, status) => {
    gaps = gaps.map((g) => (g.id === id ? { ...g, status } : g))
    return gaps.find((g) => g.id === id)!
  },
  updateCapabilityGap: async (id, patch) => {
    gaps = gaps.map((g) => (g.id === id ? { ...g, ...patch } : g))
    return gaps.find((g) => g.id === id)!
  },
  deleteCapabilityGap: async (id) => {
    gaps = gaps.filter((g) => g.id !== id)
  },
  getGapBrief: async () => 'Build a small local tool that fills PDF forms from structured data.',
  listGapSuggestions: async () => [],

  // —— prefs, updates, misc ——
  getPrefs: async () => prefs,
  updatePrefs: async (patch) => {
    prefs = { ...prefs, ...patch }
    return { prefs, shortcutStatus: { ok: true, accelerator: prefs.globalShortcut } }
  },
  getShortcutStatus: async () => ({ ok: true, accelerator: prefs.globalShortcut }),
  getAppUpdateState: async () => ({ status: 'idle', currentVersion: version }),
  checkAppUpdates: async () => ({ status: 'idle', currentVersion: version }),
  getPendingImports: async () => [],
  getActivityBoard: async () => [],
  getVerificationActivity: async () => [],
  listDesignProfiles: async () => [],
  listTeamCatalogs: async () => [],
  getIconDataUrl: async () => null,
  designAssetDataUrl: async () => null,
  getPathForFile: () => '',
  pickFolder: async () => null,
  pickIcon: async () => null,
  openUrl: async (url) => tellHost('open-url', url),
  openPath: async (path) => tellHost('open-path', path),
  openEditor: async (path) => tellHost('open-path', path),
  openTerminal: async (path) => tellHost('open-path', path),
  checkToolReadiness: async (id) => {
    const running = stateOf(id).status === 'running'
    return {
      state: running ? 'ready' : 'manual_only',
      summary: running ? 'Running and reachable.' : 'Launch it to make it reachable.',
      reasons: [],
      launchable: true,
      shelfActions: ['launch', 'stop', 'logs'],
      childInterface: 'none',
    }
  },
  inspectToolEnvironment: async () => ({ checkedAt: new Date().toISOString(), checks: [], setupSteps: [] }),
  getProjectMemory: async () => null,
  getDesignMd: async () => ({ found: false }) as never,

  // —— AI connections: all four shown as connected ——
  getMcpServerPath: async () => SERVER_PATH,
  detectMcpClients: async () =>
    (['claude-desktop', 'claude-code', 'cursor', 'codex'] as const).map((kind) => ({ kind, installed: true })) as never,
  getClaudeDesktopStatus: async () =>
    ({ ...mcpStatus('~/Library/Application Support/Claude/claude_desktop_config.json'), claudeLoaded: true }) as never,
  getClaudeCodeMcpStatus: async () => mcpStatus('~/.claude.json') as never,
  getCursorMcpStatus: async () => mcpStatus('~/.cursor/mcp.json') as never,
  getCodexMcpStatus: async () => mcpStatus('~/.codex/config.toml') as never,

  // —— companion: off in the demo ——
  getCompanionStatus: async () => ({
    enabled: false,
    running: false,
    url: null,
    bindAddress: null,
    port: prefs.companionPort,
    interfaces: [],
    tailscaleDetected: false,
    certFingerprint: null,
    keepAwakeActive: false,
    connectedClients: 0,
    error: null,
    devices: [],
    pairing: null,
  }),
}

/**
 * Anything the demo does not model answers with a harmless default instead
 * of throwing: subscriptions never fire, lists are empty, the rest is null.
 */
export function createDemoBridge(): ShelfApi {
  return new Proxy(core as ShelfApi, {
    get(target, prop: string) {
      if (prop in target) return target[prop as keyof ShelfApi]
      if (/^on[A-Z]/.test(prop)) return () => () => {}
      if (/^list[A-Z]/.test(prop)) return async () => []
      return async () => null
    },
  })
}
