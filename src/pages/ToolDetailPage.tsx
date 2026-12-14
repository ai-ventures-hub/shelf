import { gapReviewPath } from '../lib/gapLinks'
import { ToolPageHeader } from '../components/ToolPageHeader'
import { ToolRuntimePanel } from '../components/ToolRuntimePanel'
import { ToolConfigurationPanel } from '../components/ToolConfigurationPanel'
import { ToolEnvironmentPanel } from '../components/ToolEnvironmentPanel'
import { ArrowRight, Bot, ExternalLink, History, Pencil, Play, RefreshCw, Smartphone, Sparkles, Square, Terminal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { DiagnosticReportDialog } from '../components/DiagnosticReportDialog'
import { PhonePreviewDialog } from '../components/PhonePreviewDialog'
import { useConfirm } from '../components/feedback/ConfirmDialog'
import { LogPanel } from '../components/LogPanel'
import { OverflowMenu, type OverflowMenuItem } from '../components/OverflowMenu'
import { ReceiptHistory } from '../components/ReceiptHistory'
import { ShareWithTeamDialog } from '../components/sharing/ShareWithTeamDialog'
import { UpdateSheet } from '../components/sharing/UpdateSheet'
import { useGapSuggestions } from '../hooks/useGapSuggestions'
import { useLibrary } from '../hooks/useLibrary'
import { useReceipts } from '../hooks/useReceipts'
import { useToolLogs } from '../hooks/useToolLogs'
import { useUiMode } from '../hooks/useUiMode'
import { friendlyLaunchError } from '../lib/launchErrorCopy'
import { formatRelativeTime } from '../lib/relativeTime'
import type { AccessCheck, DesignMdResult, ToolReadiness } from '../types'

export function ToolDetailPage({ section = 'overview' }: { section?: 'overview' | 'runs' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { isDeveloper } = useUiMode()
  const confirm = useConfirm()
  const {
    tools,
    loading: libraryLoading,
    states,
    startTool,
    stopTool,
    restartTool,
    saveTool,
    deleteTool,
  } = useLibrary()

  const tool = tools.find((t) => t.id === id)
  const state = id ? states[id] : undefined
  const status = state?.status || 'stopped'
  const [search, setSearch] = useSearchParams()
  const selectedRun = search.get('run') || ''
  function setSelectedRun(value: string) {
    setSearch((previous) => {
      const next = new URLSearchParams(previous)
      if (value) next.set('run', value)
      else next.delete('run')
      return next
    })
  }
  // Runs shows the selected run; Overview shows a short live tail while the
  // tool is up or has just failed. Status changes never reset the buffer.
  const showTail =
    section === 'overview' &&
    (status === 'starting' || status === 'running' || status === 'stopping' || status === 'error')
  const {
    lines: logs,
    error: logError,
    reload: reloadLogs,
  } = useToolLogs(id, section === 'runs' ? selectedRun || undefined : undefined, {
    enabled: section === 'runs' || showTail,
    pollExternal:
      !selectedRun && state?.origin === 'external' && (status === 'starting' || status === 'running'),
  })
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(() => {
    const result = (location.state as { registration?: import('../types').RegisterProjectResult } | null)?.registration
    if (result?.outcome === 'saved_launch_failed') return result.state?.message || 'The tool was saved, but setup or launch failed. Review the Runs tab and check Environment to retry setup.'
    if (result?.outcome === 'needs_setup') return 'The tool was saved. Open Environment below to review the setup it needs before launching.'
    return null
  })
  const [reportPreview, setReportPreview] = useState<string | null>(null)
  const [reportCopied, setReportCopied] = useState(false)
  const [designMd, setDesignMd] = useState<DesignMdResult | null>(null)
  const [readiness, setReadiness] = useState<(ToolReadiness & { checks?: Record<string, AccessCheck> }) | null>(null)
  const [checkingAccess, setCheckingAccess] = useState(false)
  const latestToolId = useRef(id)
  latestToolId.current = id
  // Tool Sharing: result line after "Share" and the updates sheet.
  const [shareStatus, setShareStatus] = useState<
    | { kind: 'copied'; link: string; envKeys: string[] }
    | { kind: 'written'; manifestPath: string; envKeys: string[]; linkNote?: string }
    | { kind: 'bundle'; path: string }
    | null
  >(null)
  const [updatesOpen, setUpdatesOpen] = useState(false)
  const [teamShareOpen, setTeamShareOpen] = useState(false)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const { receipts, loading: receiptsLoading, error: receiptError, refresh: refreshReceipts, clear: clearReceipts } = useReceipts({
    toolId: id,
    limit: 25,
  })
  // The Library card links here to confirm/deny a resolve suggestion.
  const { suggestions, resolve, dismiss } = useGapSuggestions()
  const toolSuggestions = suggestions.filter((s) => s.toolId === id)

  // Reset per-tool transient UI state when navigating directly from /tools/A to /tools/B.
  const prevToolIdRef = useRef(id)
  useEffect(() => {
    if (prevToolIdRef.current === id) return
    prevToolIdRef.current = id
    const result = (location.state as { registration?: import('../types').RegisterProjectResult } | null)?.registration
    setActionError(
      result?.outcome === 'saved_launch_failed'
        ? result.state?.message || 'The tool was saved, but setup or launch failed. Review the Runs tab and check Environment to retry setup.'
        : result?.outcome === 'needs_setup'
          ? 'The tool was saved. Open Environment below to review the setup it needs before launching.'
          : null,
    )
    setReportPreview(null)
    setDesignMd(null)
    setReadiness(null)
    setReportCopied(false)
    setShareStatus(null)
    setUpdatesOpen(false)
    setTeamShareOpen(false)
    setPhoneOpen(false)
  }, [id, location.state])

  useEffect(() => {
    if (section !== 'overview' || !id || !window.shelf?.getDesignMd) {
      setDesignMd(null)
      return
    }
    let active = true
    void window.shelf.getDesignMd({ id }).then((result) => {
      if (active) setDesignMd(result)
    }).catch(() => { if (active) setActionError('Could not read project design instructions. Reopen this page to retry.') })
    return () => {
      active = false
    }
  }, [section, id, tool?.projectPath])

  useEffect(() => {
    if (!isDeveloper || section !== 'overview' || !id || !window.shelf?.checkToolReadiness) return
    let active = true
    void window.shelf.checkToolReadiness(id).then((result) => {
      if (active) setReadiness(result)
    }).catch(() => { if (active) setActionError('Could not check agent readiness. Reopen this page to retry.') })
    return () => {
      active = false
    }
  }, [section, isDeveloper, id, tool?.updatedAt])

  if (libraryLoading) return <p role="status">Loading tool…</p>

  if (!tool || !id) {
    return (
      <div className="empty-state">
        <div>
          <h2>Tool not found</h2>
          <p>This entry is missing from the local library.</p>
          <Link className="btn btn-primary" to="/">
            Back to library
          </Link>
        </div>
      </div>
    )
  }

  // Narrowed after the guard so nested handlers keep a definite Tool.
  const current = tool
  const toolId = id
  const canStop = status === 'running' || status === 'starting' || status === 'stopping' || (status === 'error' && Boolean(state?.pid))
  const canStart = status === 'stopped' || status === 'error'
  const showOpenUrlButton = status === 'running' && Boolean(current.url)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setActionError(null)
    try {
      await action()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  // Share: write shelf.json (env values stripped structurally) and copy the
  // shelf://add link when the project has a git remote — one click.
  function share() {
    setShareStatus(null)
    void run(async () => {
      const result = await window.shelf.exportToolManifest(toolId)
      setShareStatus(
        result.link
          ? { kind: 'copied', link: result.link, envKeys: result.envKeys }
          : {
              kind: 'written',
              manifestPath: result.manifestPath,
              envKeys: result.envKeys,
              linkNote: result.linkNote,
            },
      )
    })
  }

  function exportBundle() {
    setShareStatus(null)
    void run(async () => {
      const result = await window.shelf.exportToolBundle(toolId)
      if (result.saved && result.path) setShareStatus({ kind: 'bundle', path: result.path })
    })
  }

  async function confirmRemove() {
    const confirmed = await confirm({
      title: `Remove “${current.name}” from Shelf?`,
      message: 'This does not delete the project files.',
      confirmLabel: 'Remove',
      cancelLabel: 'Keep tool',
      danger: true,
    })
    if (!confirmed) return
    void run(async () => {
      await deleteTool(toolId)
      navigate('/')
    })
  }

  // Open menu: URL when idle (button while running); folder / editor / terminal.
  const openMenuItems: OverflowMenuItem[] = []
  if (current.url && !showOpenUrlButton) {
    openMenuItems.push({
      id: 'url',
      label: 'Open URL',
      onSelect: () => void run(() => window.shelf.openUrl(current.url!)),
    })
  }
  if (current.projectPath) {
    openMenuItems.push(
      {
        id: 'folder',
        label: 'Open folder',
        onSelect: () => void run(() => window.shelf.openPath(current.projectPath!)),
      },
      {
        id: 'editor',
        label: 'Open editor',
        onSelect: () => void run(() => window.shelf.openEditor(current.projectPath!)),
      },
      {
        id: 'terminal',
        label: 'Open Terminal',
        onSelect: () => void run(() => window.shelf.openTerminal(current.projectPath!)),
      },
    )
  }

  const moreMenuItems: OverflowMenuItem[] = [
    ...(current.projectPath ? [{ id: 'share', label: 'Share tool…', disabled: busy, onSelect: share }] : []),
    {
      id: 'restart',
      label: 'Restart',
      disabled: busy,
      onSelect: () => void run(() => restartTool(toolId)),
    },
    ...(current.projectPath
      ? [
          {
            id: 'bundle',
            label: 'Export bundle (.zip)…',
            disabled: busy,
            onSelect: exportBundle,
          },
        ]
      : []),
    ...(current.projectPath
      ? [
          {
            id: 'team',
            label: 'Share with team…',
            disabled: busy,
            onSelect: () => setTeamShareOpen(true),
          },
        ]
      : []),
    ...(current.source?.kind === 'git'
      ? [
          {
            id: 'updates',
            label: 'Check for updates…',
            disabled: busy,
            onSelect: () => setUpdatesOpen(true),
          },
        ]
      : []),
    {
      id: 'remove',
      label: 'Remove',
      danger: true,
      disabled: busy,
      onSelect: () => void confirmRemove(),
    },
  ]

  return (
    <>
      <ToolPageHeader tool={current} description={current.description} runId={selectedRun}>
        {section === 'overview' ? (
          <>
            {canStart && (
              <button type="button" className={state?.code === 'port_in_use' ? 'btn btn-quiet' : 'btn btn-primary'}
                disabled={busy} onClick={() => void run(() => startTool(toolId))}>
                <Play size={14} aria-hidden /> {status === 'error' ? 'Retry launch' : 'Launch'}
              </button>
            )}
            {showOpenUrlButton && (
              <button type="button" className="btn btn-primary"
                onClick={() => void run(() => window.shelf.openUrl(current.url!))}>
                <ExternalLink size={15} aria-hidden /> Open in browser
              </button>
            )}
            {canStop && (
              <button type="button" className="btn btn-danger"
                disabled={status === 'stopping' || (busy && status !== 'starting')}
                onClick={() => void run(() => stopTool(toolId))}>
                <Square size={13} aria-hidden /> Stop
              </button>
            )}
            {openMenuItems.length > 0 && (
              <OverflowMenu triggerLabel="Project" label="Project shortcuts" items={openMenuItems} />
            )}
            <button type="button" className="btn btn-quiet btn-icon" onClick={() => setPhoneOpen(true)}
              aria-label="Phone preview" title="Open or preview this tool on your phone">
              <Smartphone size={16} aria-hidden />
            </button>
            <OverflowMenu label="More actions" items={moreMenuItems} size="md" />
          </>
        ) : (
          <Link className="btn btn-quiet" to={`/tools/${toolId}/edit`}><Pencil size={14} aria-hidden /> Edit tool</Link>
        )}
      </ToolPageHeader>
      {actionError ? (
        <div className="warning-card" role="alert" style={{ marginBottom: '1rem' }}>
          {actionError}
        </div>
      ) : null}

      {section === 'overview' && <>
        {shareStatus?.kind === 'copied' ? (
          <div className="share-status" role="status">
            <strong>Link copied.</strong> Paste it to a coworker — Shelf shows them a consent
            sheet before anything runs. <code style={{ fontSize: '0.85em' }}>{shareStatus.link}</code>
            {shareStatus.envKeys.length > 0
              ? ` They’ll be asked for their own ${shareStatus.envKeys.join(', ')}; your values were not included.`
              : ''}{' '}
            Commit <code>shelf.json</code> and push so the link has the manifest.
          </div>
        ) : null}
        {shareStatus?.kind === 'written' ? (
          <div className="share-status" role="status">
            <strong>shelf.json written</strong> at{' '}
            <code style={{ fontSize: '0.85em' }}>{shareStatus.manifestPath}</code>
            {shareStatus.envKeys.length > 0 ? ' (env names only, no values)' : ''}.{' '}
            {shareStatus.linkNote ||
              'This project has no git remote, so there’s no link to copy — push it to a remote and share again, or use Export bundle from the ⋯ menu.'}
          </div>
        ) : null}
        {shareStatus?.kind === 'bundle' ? (
          <div className="share-status" role="status">
            <strong>Bundle saved</strong> to{' '}
            <code style={{ fontSize: '0.85em' }}>{shareStatus.path}</code>. It contains{' '}
            <code>shelf.json</code> (no env values) and the project without node_modules, .git, or .env files.
          </div>
        ) : null}

        {state?.code ? (
          <div className="warning-card" role="alert" style={{ marginBottom: '1rem' }}>
            <strong>{friendlyLaunchError(state.code)}</strong>
            {state.message && state.message !== state.detail && state.message !== friendlyLaunchError(state.code) && (
              <p className="remedy-detail">{state.message}</p>
            )}
            {state.detail && <p className="remedy-detail"><code>{state.detail}</code></p>}
            <div
              className="action-row"
              style={{ margin: '0.6rem 0 0', flexWrap: 'wrap' }}
            >
              {state.code === 'port_in_use' ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() =>
                    void run(() => startTool(toolId, { onPortConflict: 'reassign' }))
                  }
                >
                  Launch on a free port
                </button>
              ) : null}
              {state.remedy === 'install_deps' ? (
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={() => {
                    const heading = document.getElementById('environment-title')
                    heading?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                >
                  Install dependencies
                </button>
              ) : null}
              {state.remedy === 'edit_env' ? (
                <Link className="btn btn-quiet btn-sm" to={`/tools/${toolId}/edit?focus=env`}>
                  Edit environment variables
                </Link>
              ) : null}
              {state.remedy === 'edit_command' || state.remedy === 'repick_folder' ? (
                <Link className="btn btn-quiet btn-sm" to={`/tools/${toolId}/edit`}>
                  {state.remedy === 'repick_folder' ? 'Update project folder' : 'Edit launch command'}
                </Link>
              ) : null}
              {state.remedy === 'open_docker' ? (
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={() => void run(() => window.shelf.openPath('/Applications/Docker.app'))}
                >
                  Open Docker Desktop
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => {
                  void window.shelf.getErrorReport(toolId).then((report) => {
                    if (!report) return
                    setReportPreview(report)
                  }).catch(() => setActionError('Could not prepare the diagnostic report. Try again.'))
                }}
              >
                {reportCopied ? 'Copied' : 'Copy report for your AI tool'}
              </button>
            </div>
          </div>
        ) : null}

        {toolSuggestions.map((suggestion) => (
          <div
            className="gap-suggestion gap-suggestion-card"
            key={`${suggestion.gapId}:${suggestion.toolId}`}
            role="status"
          >
            <p>
              <Sparkles size={14} aria-hidden className="gap-suggestion-icon" /> This
              tool can do something your AI assistant was missing —{' '}
              <em>{suggestion.matched.join(', ')}</em>
              {suggestion.matched.length < suggestion.total
                ? ` (${suggestion.matched.length} of ${suggestion.total} requested)`
                : ''}
              .
            </p>
            <div className="gap-suggestion-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => void run(() => resolve(suggestion))}
              >
                {isDeveloper ? 'Resolve gap with this tool' : 'Mark it handled'}
              </button>
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                disabled={busy}
                onClick={() => void run(() => dismiss(suggestion))}
              >
                Not a match
              </button>
              {isDeveloper ? (
                <Link className="btn btn-quiet btn-sm" to={gapReviewPath(suggestion.gapId)}>
                  View in Capability gaps
                </Link>
              ) : null}
            </div>
          </div>
        ))}

        <div className="tool-overview">
          <div className="stack">
            <ToolRuntimePanel
              tool={current}
              state={state}
              showTail={showTail}
              logs={logs}
              logError={logError}
              reloadLogs={reloadLogs}
            />
            {(receipts.length > 0 || receiptError) && (
              <section className="panel recent-runs" aria-labelledby="recent-runs-title">
                <div className="panel-header">
                  <h2 className="panel-title" id="recent-runs-title"><History size={16} aria-hidden /> Recent runs</h2>
                  <Link className="detail-link" to={`/tools/${toolId}/runs`}>All runs <ArrowRight size={14} aria-hidden /></Link>
                </div>
                <div className="panel-body">
                  {receiptError && <p role="alert">{receiptError} <button className="btn btn-sm" onClick={() => void refreshReceipts()}>Retry history</button></p>}
                  {receipts.length > 0 && (
                    <ReceiptHistory
                      receipts={receipts.slice(0, 3)}
                      onInspect={(receipt) => navigate(`/tools/${toolId}/runs?run=${encodeURIComponent(receipt.id)}`)}
                    />
                  )}
                </div>
              </section>
            )}
            <ToolEnvironmentPanel key={tool.id} tool={tool} />
          </div>
          <div className="stack">
            <ToolConfigurationPanel
              tool={current}
              designMd={designMd}
              busy={busy}
              onReveal={(path) => void run(() => window.shelf.openPath(path))}
              onUpdates={() => setUpdatesOpen(true)}
            />
            {isDeveloper && (
              <section className="panel">
                <div className="panel-header">
                  <h2 className="panel-title"><Bot size={16} aria-hidden /> Agent access</h2>
                  {readiness ? (
                    <span className={`readiness-badge is-${readiness.state}`}>
                      {readiness.state.replace('_', ' ')}
                    </span>
                  ) : null}
                  {tool.agentAccess.length > 0 && window.shelf?.checkToolAccess ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={checkingAccess}
                      title="Tries each interface once: starts its MCP server and asks for its tool list, sends one request to its HTTP API, and looks up its CLI without running it."
                      onClick={() => {
                        const checkedId = tool.id
                        setCheckingAccess(true)
                        void window.shelf.checkToolAccess(checkedId)
                          .then((result) => { if (latestToolId.current === checkedId) setReadiness(result) })
                          .catch(() => setActionError('Could not check the agent interfaces. Try again.'))
                          .finally(() => setCheckingAccess(false))
                      }}
                    >
                      {checkingAccess ? 'Checking…' : 'Check now'}
                    </button>
                  ) : null}
                </div>
                <div className="panel-body capability-detail-grid">
                  <div>
                    <div className="field-label">Capabilities</div>
                    {tool.capabilities.length > 0 ? (
                      <div className="capability-chips">
                        {tool.capabilities.map((capability) => (
                          <span className="tag-chip" key={capability}>{capability}</span>
                        ))}
                      </div>
                    ) : (
                      <p className="capability-empty">No capabilities described yet.</p>
                    )}
                  </div>
                  <div>
                    <div className="field-label">Interfaces</div>
                    {tool.agentAccess.length > 0 ? (
                      <div className="access-summary-list">
                        {tool.agentAccess.map((access) => (
                          <div className="access-summary" key={access.id}>
                            <div>
                              <strong>{access.kind === 'http-api' ? 'HTTP API' : access.kind.toUpperCase()}</strong>
                              {access.kind === 'mcp' ? ` · ${access.transport}` : ''}
                              {access.setupRequired ? ' · setup required' : readiness?.checks?.[access.id]?.ok ? ' · answering' : ' · declared ready'}
                            </div>
                            <code>{access.entrypoint}</code>
                            {readiness?.checks?.[access.id] ? (
                              <p>
                                {readiness.checks[access.id].ok ? 'Answered' : 'Did not answer'} {formatRelativeTime(readiness.checks[access.id].checkedAt)}: {readiness.checks[access.id].detail}
                              </p>
                            ) : (
                              <p>Not checked yet.</p>
                            )}
                            {access.notes ? <p>{access.notes}</p> : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="capability-empty">No agent interface declared.</p>
                    )}
                    {readiness ? <p className="readiness-summary">{readiness.summary}</p> : null}
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </>}

      {section === 'runs' && (
        <section className="panel tool-run-output">
          <div className="panel-header">
            <h2 className="panel-title" id="run-output" tabIndex={-1}><Terminal size={16} aria-hidden /> Run output</h2>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={() => void run(async () => {
                const report = await window.shelf.getErrorReport(toolId, selectedRun || receipts[0]?.id)
                if (report) setReportPreview(report)
              })}
            >
              Prepare report for your AI tool
            </button>
          </div>
          <div className="panel-body run-output-body">
            <div className="run-output-controls">
              <label className="run-output-select">
                <span className="field-label">Run</span>
                <select className="field-input" value={selectedRun} onChange={(event) => setSelectedRun(event.target.value)}>
                  <option value="">{status === 'running' || status === 'starting' ? 'Latest output (live)' : 'Latest output'}</option>
                  {selectedRun && !receipts.some((receipt) => receipt.id === selectedRun) && (
                    <option value={selectedRun}>Selected run · {selectedRun}</option>
                  )}
                  {receipts.map((receipt) => <option key={receipt.id} value={receipt.id}>{new Date(receipt.startedAt).toLocaleString()} · {receipt.outcome}</option>)}
                </select>
              </label>
              <button type="button" className="btn btn-quiet btn-sm" onClick={reloadLogs}><RefreshCw size={13} aria-hidden /> Refresh output</button>
            </div>
            {logError && <p role="alert">{logError}</p>}
            <LogPanel lines={logs} timestamps historical={Boolean(selectedRun)} />
          </div>
        </section>
      )}
      <UpdateSheet tool={current} open={updatesOpen} onClose={() => setUpdatesOpen(false)} />
      <ShareWithTeamDialog
        tool={current}
        open={teamShareOpen}
        onClose={() => setTeamShareOpen(false)}
      />
      <PhonePreviewDialog
        open={phoneOpen}
        tool={current}
        running={status === 'running'}
        onTogglePreview={async () => {
          await saveTool({ ...current, remotePreview: !current.remotePreview })
        }}
        onClose={() => setPhoneOpen(false)}
      />

      {section === 'runs' && <section className="panel tool-run-history">
        <div className="panel-header">
          <h2 className="panel-title"><History size={16} aria-hidden /> Run history</h2>
          {receipts.length > 0 ? (
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={() => {
                void confirm({
                  title: 'Clear run history for this tool?',
                  message: 'Finished runs are removed from its history. A run in progress is kept.',
                  confirmLabel: 'Clear history',
                  cancelLabel: 'Keep history',
                  danger: true,
                }).then((confirmed) => {
                  if (confirmed) void run(clearReceipts)
                })
              }}
            >
              Clear
            </button>
          ) : null}
        </div>
        <div className="panel-body">
          {receiptError && <p role="alert" className="form-error">{receiptError} <button className="btn btn-sm" onClick={() => void refreshReceipts()}>Retry history</button></p>}
          <ReceiptHistory
            receipts={receipts}
            onInspect={(receipt) => { setSelectedRun(receipt.id); document.getElementById('run-output')?.focus() }}
            emptyLabel={receiptsLoading ? 'Loading run history…' : 'No saved runs for this tool.'}
          />
        </div>
      </section>}
      <DiagnosticReportDialog report={reportPreview} onClose={() => setReportPreview(null)} onCopied={() => {
        setReportCopied(true)
        window.setTimeout(() => setReportCopied(false), 2400)
      }} />
    </>
  )
}
