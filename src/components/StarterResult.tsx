import { CheckCircle2, ChevronLeft, Copy, ExternalLink, FolderOpen, Play, SquareTerminal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLibrary } from '../hooks/useLibrary'
import { errorText } from '../lib/errorText'
import type { ToolStarterAgent, ToolStarterCreated, ToolStarterPrepared } from '../types'
import { StatusPill } from './StatusPill'
import { ToolIcon } from './ToolIcon'

const AGENT_LABELS = { 'claude-code': 'Claude Code', codex: 'Codex', cursor: 'Cursor' }

export function StarterResult({ created, agents }: {
  created: ToolStarterCreated
  agents: ToolStarterPrepared['agents']
}) {
  const { states, startTool } = useLibrary()
  const { tool, folder, prompt, files, profileName } = created
  const installed = agents.filter(agent => agent.installed)
  const runtime = states[tool.id]
  const status = runtime?.status ?? 'stopped'
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
    document.title = `${tool.name} · Shelf`
  }, [tool.name])

  async function run(work: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await work()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
      return true
    } catch {
      return false
    }
  }

  async function openAgent(agent: ToolStarterAgent) {
    // Opening Cursor takes focus away from the clipboard operation.
    const copied = agent === 'cursor' && await copyPrompt()
    await window.shelf.openToolInAgent(tool.id, agent)
    if (agent === 'cursor') {
      setNotice(copied ? 'Prompt copied. Paste it into Cursor’s agent.' : 'Copy the prompt below and paste it into Cursor’s agent.')
    } else if (agent === 'terminal') {
      setNotice('Terminal is opening in the project folder.')
    } else {
      setNotice(`${AGENT_LABELS[agent]} is starting in Terminal with the build brief.`)
    }
  }

  return (
    <div className="starter-page">
      <Link className="tool-breadcrumb" to="/"><ChevronLeft size={14} aria-hidden />Library</Link>
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <p className="starter-done"><CheckCircle2 size={16} aria-hidden />Added to your library</p>
          <h1 className="page-title" ref={heading} tabIndex={-1}>{tool.name} is ready for your agent</h1>
        </div>
      </header>
      <div className="starter-layout">
        <section className="panel starter-panel" aria-labelledby="starter-next">
          <h2 id="starter-next">Build with an agent</h2>
          <p>Open the project in your coding agent. The instructions in AGENTS.md include your brief{profileName && ` and the ${profileName} design profile`}.</p>
          <div className="starter-actions">
            {installed.map(({ id }, index) => (
              <button key={id} disabled={busy} className={index === 0 ? 'btn btn-primary' : 'btn btn-quiet'}
                onClick={() => void run(() => openAgent(id))}>
                <SquareTerminal size={16} aria-hidden />{id === 'cursor' ? 'Open in Cursor' : `Build with ${AGENT_LABELS[id]}`}
              </button>
            ))}
            {!installed.some(agent => agent.id !== 'cursor') && (
              <button className="btn btn-quiet" disabled={busy} onClick={() => void run(() => openAgent('terminal'))}>
                <FolderOpen size={16} aria-hidden />Open folder in Terminal
              </button>
            )}
          </div>
          <div className="starter-prompt">
            <div>
              <h3>Agent prompt</h3>
              <button className={`btn btn-sm ${installed.length ? 'btn-quiet' : 'btn-primary'}`} disabled={busy}
                onClick={() => void run(async () => setNotice(await copyPrompt()
                  ? 'Prompt copied. Paste it into your agent in the project folder.'
                  : 'Copy this prompt manually from the text below.'))}>
                <Copy size={14} aria-hidden />Copy prompt
              </button>
            </div>
            <p>{prompt}</p>
          </div>
          {notice && <p className="starter-notice" role="status">{notice}</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </section>
        <section className="panel starter-panel" aria-label="Starter project">
          <div className="starter-identity">
            <ToolIcon {...tool} />
            <h2>{tool.name}</h2>
            <StatusPill status={status} message={runtime?.message} />
          </div>
          <code>{folder}</code>
          <details className="starter-files">
            <summary>{files.length} files created</summary>
            <ul>{files.map(file => <li key={file}><code>{file}</code></li>)}</ul>
          </details>
          {status === 'error' && <p className="form-error" role="alert">{runtime?.message || 'Launch failed. Check the tool details.'}</p>}
          <div className="starter-actions">
            {status === 'running' && tool.url ? (
              <button className="btn" disabled={busy} onClick={() => void run(async () => { if (tool.url) await window.shelf.openUrl(tool.url) })}>
                <ExternalLink size={15} aria-hidden />Open in browser
              </button>
            ) : (
              <button className="btn" disabled={busy || status === 'starting' || status === 'stopping' || status === 'running'}
                onClick={() => void run(() => startTool(tool.id))}>
                <Play size={15} aria-hidden />{status === 'starting' ? 'Starting…' : 'Launch the starter'}
              </button>
            )}
            <Link className="btn btn-quiet" to={`/tools/${encodeURIComponent(tool.id)}`}>Go to the tool</Link>
          </div>
        </section>
      </div>
    </div>
  )
}
