import { Check, Copy, MessageSquareText, Plug, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ClientConnectionRow } from '../components/mcp/ClientConnectionRow'
import { useConfirm } from '../components/feedback/ConfirmDialog'
import { notify } from '../components/feedback/Toasts'
import { McpAdvancedPanel } from '../components/mcp/McpAdvancedPanel'
import { AgentAccessPanel } from '../components/mcp/AgentAccessPanel'
import type { OverflowMenuItem } from '../components/OverflowMenu'
import { errorText } from '../lib/errorText'
import { MCP_TEST_PROMPT } from '../lib/mcpClientGuides'
import { useUiMode } from '../hooks/useUiMode'
import {
  buildClientSnapshot,
  summarizeClients,
  type McpClientKind,
  type McpClientSnapshot,
  type RawStatus,
} from '../lib/mcpConnectionStatus'
import type { McpClientDetection } from '../types'

const kinds: McpClientKind[] = ['claude', 'claude-code', 'cursor', 'codex']

// Keep status reads separate from the actions that edit a client's configuration.
const clients = {
  claude: {
    read: () => window.shelf.getClaudeDesktopStatus(),
    connect: () => window.shelf.connectClaudeDesktop(),
    disconnect: () => window.shelf.disconnectClaudeDesktop(),
    open: () => window.shelf.openClaudeDesktop(),
  },
  'claude-code': {
    read: () => window.shelf.getClaudeCodeMcpStatus(),
    connect: () => window.shelf.connectClaudeCodeMcp(),
    disconnect: () => window.shelf.disconnectClaudeCodeMcp(),
    open: null,
  },
  cursor: {
    read: () => window.shelf.getCursorMcpStatus(),
    connect: () => window.shelf.connectCursorMcp(),
    disconnect: () => window.shelf.disconnectCursorMcp(),
    open: () => window.shelf.openCursorApp(),
  },
  codex: {
    read: () => window.shelf.getCodexMcpStatus(),
    connect: () => window.shelf.connectCodexMcp(),
    disconnect: () => window.shelf.disconnectCodexMcp(),
    open: () => window.shelf.openCodexApp(),
  },
}

interface ClientState {
  status?: RawStatus
  error?: string
  busy?: boolean
  needsRestart?: boolean
}

export function McpConnectPage() {
  const { isDeveloper } = useUiMode()
  const confirm = useConfirm()
  const [serverPath, setServerPath] = useState('')
  const [states, setStates] = useState<Partial<Record<McpClientKind, ClientState>>>({})
  const [detections, setDetections] = useState<McpClientDetection[]>([])
  const [refreshing, setRefreshing] = useState(true)
  const [checked, setChecked] = useState<Date>()
  const [copied, setCopied] = useState(false)
  const generation = useRef(0)
  const busy = Object.values(states).some((state) => state.busy)

  const refreshAll = useCallback(async () => {
    const current = ++generation.current
    setRefreshing(true)
    const [installed, path, ...results] = await Promise.allSettled([
      window.shelf.detectMcpClients(),
      window.shelf.getMcpServerPath(),
      ...kinds.map((kind) => clients[kind].read()),
    ] as const)
    if (current !== generation.current) return
    // Detection is a convenience filter. A failed probe must not hide a client.
    setDetections(installed.status === 'fulfilled' ? installed.value : [])
    setServerPath(path.status === 'fulfilled' ? path.value : '')
    const next: Partial<Record<McpClientKind, ClientState>> = {}
    results.forEach((result, index) => {
      next[kinds[index]] = result.status === 'fulfilled'
        ? { status: result.value }
        : { error: errorText(result.reason) }
    })
    setStates(next)
    setChecked(new Date())
    setRefreshing(false)
  }, [])

  useEffect(() => {
    void refreshAll()
    return () => { generation.current++ }
  }, [refreshAll])

  // Keep relative times and the five-minute activity badge current without polling the bridge.
  const [, setMinute] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setMinute((minute) => minute + 1), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  async function changeConnection(client: McpClientSnapshot, action: 'connect' | 'disconnect') {
    const { kind, name } = client
    if (action === 'disconnect') {
      const confirmed = await confirm({
        title: `Disconnect Shelf from ${name}?`,
        message: `${name} stops seeing your Shelf tools until you connect it again.`,
        confirmLabel: 'Disconnect',
        cancelLabel: 'Stay connected',
        danger: true,
      })
      if (!confirmed) return
    }
    setStates((prev) => ({ ...prev, [kind]: { ...prev[kind], busy: true } }))
    try {
      const { status } = await clients[kind][action]()
      const needsRestart = action === 'connect' && kind !== 'claude'
      setStates((prev) => ({ ...prev, [kind]: { status, needsRestart } }))
      notify(action === 'connect' ? `${name} settings updated.` : `${name} disconnected.`, { tone: 'success' })
    } catch (err) {
      setStates((prev) => ({
        ...prev, [kind]: { status: prev[kind]?.status, error: errorText(err) },
      }))
    }
  }

  async function openApp(kind: McpClientKind) {
    try {
      await clients[kind].open?.()
    } catch (err) {
      notify(`Could not open the app. ${errorText(err)}`, { tone: 'error' })
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(MCP_TEST_PROMPT)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      notify('Select the test prompt and copy it manually.', { tone: 'error' })
    }
  }

  const installed = new Set(detections.filter((item) => item.installed).map((item) => item.kind))
  const visibleClients = kinds
    .filter((kind) => isDeveloper || !installed.size || installed.has(kind))
    .map((kind) => buildClientSnapshot(kind, states[kind]?.status ?? null, states[kind]))
  const summary = summarizeClients(visibleClients)

  function menuFor(client: McpClientSnapshot): OverflowMenuItem[] {
    const { kind, name } = client
    const items: OverflowMenuItem[] = []
    if (clients[kind].open) {
      items.push({ id: 'open', label: `Open ${name}`, onSelect: () => void openApp(kind) })
    }
    items.push(
      { id: 'prompt', label: 'Copy test prompt', onSelect: () => void copyPrompt() },
      { id: 'refresh', label: 'Refresh status', disabled: refreshing || busy, onSelect: () => void refreshAll() },
    )
    if (states[kind]?.status?.connected) {
      items.push({
        id: 'disconnect', label: 'Disconnect', danger: true,
        disabled: refreshing || states[kind]?.busy,
        onSelect: () => void changeConnection(client, 'disconnect'),
      })
    }
    return items
  }

  function onPrimary(client: McpClientSnapshot) {
    switch (client.primaryKind) {
      case 'refresh': return void refreshAll()
      case 'restart': return void openApp(client.kind)
      case 'connect':
      case 'update': return void changeConnection(client, 'connect')
    }
  }

  return (
    <div className="mcp-page">
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <h1 className="page-title">{isDeveloper ? 'MCP Connections' : 'AI Connections'}</h1>
          <p className="page-meta">Manage the apps that connect to Shelf on this Mac.</p>
        </div>
        <div className="mcp-overview-aside">
          <span className="field-hint" role="status">
            {refreshing ? 'Checking…' : checked && `Last checked ${checked.toLocaleTimeString()}`}
          </span>
          <button type="button" className="btn btn-quiet" disabled={refreshing || busy}
            onClick={() => void refreshAll()}>
            <RefreshCw size={15} className={refreshing ? 'update-spinner' : undefined} aria-hidden /> Refresh status
          </button>
        </div>
      </header>
      <div className="connection-layout">
        <div className="stack">
          <section className="panel mcp-client-list" aria-label="Supported clients">
            <div className="panel-header">
              <h2 className="panel-title"><Plug size={17} aria-hidden /> Apps</h2>
              <span className="field-hint" aria-live="polite">
                {checked && `${summary.connected} seen in the last 5 min`}
                {summary.attention > 0 && <strong> · {summary.attention} need{summary.attention === 1 && 's'} attention</strong>}
              </span>
            </div>
            {visibleClients.map((client) => (
              <ClientConnectionRow key={client.kind} client={client}
                disabled={refreshing || (busy && client.primaryKind === 'refresh')}
                onPrimary={() => onPrimary(client)} menuItems={menuFor(client)} />
            ))}
          </section>
          <section className="panel mcp-test">
            <div className="panel-header">
              <h2 className="panel-title"><MessageSquareText size={16} aria-hidden /> Test a connection</h2>
              <button className="btn btn-quiet btn-sm" onClick={() => void copyPrompt()}>
                {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                <span role="status">{copied ? 'Copied' : 'Copy test prompt'}</span>
              </button>
            </div>
            <div className="panel-body">
              <p>Paste this prompt into a configured app, then refresh its status here.</p>
              <blockquote>{MCP_TEST_PROMPT}</blockquote>
            </div>
          </section>
        </div>
        <AgentAccessPanel />
      </div>
      {isDeveloper && (
        <McpAdvancedPanel serverPath={serverPath}
          configPaths={{
            claude: states.claude?.status?.configPath,
            'claude-code': states['claude-code']?.status?.configPath,
            cursor: states.cursor?.status?.configPath,
            codex: states.codex?.status?.configPath,
          }} />
      )}
      <p className="mcp-attribution">App names and logos belong to their respective owners.</p>
    </div>
  )
}
