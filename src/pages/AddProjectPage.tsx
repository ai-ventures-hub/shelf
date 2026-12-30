import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, FolderOpen, FolderPlus, Play, SlidersHorizontal, SquareTerminal } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useLibrary } from '../hooks/useLibrary'
import { usePrefs } from '../hooks/usePrefs'
import { useUnsavedChanges } from '../hooks/useUnsavedChanges'
import type { RegisterProjectResult } from '../types'

export function AddProjectPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const { tools, refresh } = useLibrary()
  const { prefs } = usePrefs()
  const [projectPath, setProjectPath] = useState('')
  const [review, setReview] = useState<RegisterProjectResult | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [command, setCommand] = useState('')
  const [runSetup, setRunSetup] = useState(false)
  const [pending, setPending] = useState<'save' | 'run' | null>(null)
  const busy = pending !== null
  const [inspecting, setInspecting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)
  // Saving adds the tool to the library before setup and launch finish. While
  // that runs, the match is this page's own work, not an earlier registration.
  const existing = review?.tool || (busy ? undefined : tools.find((tool) => tool.projectPath === review?.suggestion?.projectPath))

  const guard = useUnsavedChanges(Boolean(review && !existing), busy)

  async function inspect(folder: string) {
    const ticket = ++generation.current
    setProjectPath(folder)
    setReview(null)
    setRunSetup(false)
    setError(null)
    setInspecting(true)
    try {
      const result = await window.shelf.registerProject(folder, { dryRun: true, autoLaunch: false })
      if (ticket !== generation.current) return
      if (!result.suggestion)
        throw new Error(result.issues[0]?.message || 'Could not inspect this folder.')
      setReview(result)
      setName(result.suggestion.name || '')
      setDescription(result.suggestion.description || '')
      setCommand(result.suggestion.launchCommand || '')
    } catch (err) {
      if (ticket === generation.current) setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (ticket === generation.current) setInspecting(false)
    }
  }

  useEffect(() => {
    const folder = (location.state as { projectPath?: string } | null)?.projectPath
    if (folder) void inspect(folder)
    return () => {
      generation.current++
    }
  }, [location.key])

  async function chooseFolder() {
    try {
      const folder = await window.shelf.pickFolder()
      if (folder) await inspect(folder)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function save(autoLaunch: boolean) {
    if (!review || busy) return
    const ticket = generation.current
    setPending(autoLaunch ? 'run' : 'save')
    setError(null)
    try {
      const result = await window.shelf.registerProject(projectPath, {
        autoLaunch,
        runSetup: autoLaunch && runSetup,
        setupSteps: review.setupNeeds,
        overrides: {
          name,
          description,
          launchCommand: command,
          capabilities: (search.get('capabilities') || '').split('\n').filter(Boolean),
        },
        toolDefaults: {
          iconLucide: prefs.defaultIconLucide,
          iconColor: prefs.defaultIconColor,
          iconBackground: prefs.defaultIconBackground,
        },
      })
      if (!result.tool)
        throw new Error(result.issues[0]?.message || 'The project could not be saved.')
      await refresh()
      // The user has already moved on; don't pull them back.
      if (ticket !== generation.current) return
      guard.allowNavigation()
      navigate(`/tools/${result.tool.id}`, { state: { registration: result } })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPending(null)
    }
  }

  return (
    <>
      {guard.prompt}
      <div className="add-project">
        <Link to="/" className="tool-breadcrumb"><ChevronLeft size={14} aria-hidden /> Library</Link>
        <header className="page-header">
          <h1 className="page-title">{review && !existing ? 'Review project' : 'Add a tool'}</h1>
        </header>
        {projectPath ? (
          <div className="panel project-folder">
            <FolderOpen size={21} aria-hidden />
            <code className="project-path">{projectPath}</code>
            <button type="button" className="btn btn-quiet btn-sm" disabled={busy || inspecting}
              onClick={() => void chooseFolder()}>Choose another folder</button>
          </div>
        ) : (
          <section className="panel project-drop">
            <FolderOpen size={54} strokeWidth={1.5} aria-hidden />
            <h2>Drop a project folder here</h2>
            <p>Shelf detects the launch command and port. You’ll review the settings before anything runs.</p>
            <button type="button" className="btn btn-primary" disabled={busy || inspecting}
              onClick={() => void chooseFolder()}>Choose project folder</button>
          </section>
        )}
        {inspecting && <p role="status">Inspecting folder…</p>}
        {error && (
          <div className="warning-card" role="alert">
            {error}
            {projectPath && !review && (
              <button
                className="btn"
                onClick={() => void inspect(projectPath)}
                disabled={busy || inspecting}
              >
                Retry inspection
              </button>
            )}
          </div>
        )}
        {review &&
          (existing ? (
            <div className="warning-card">
              <p>This folder is already registered as {existing.name}.</p>
              <button
                className="btn btn-primary"
                onClick={() => {
                  guard.allowNavigation()
                  navigate(`/tools/${existing.id}`)
                }}
              >
                Open existing tool
              </button>
            </div>
          ) : (
            <section className="panel project-review">
              <h2 className="panel-title"><SquareTerminal size={17} aria-hidden /> Launch settings</h2>
              <label className="field">
                <span className="field-label">Name</span>
                <input
                  className="field-input"
                  value={name}
                  disabled={busy}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Description</span>
                <input
                  className="field-input"
                  value={description}
                  disabled={busy}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="A short description for you and your agents"
                />
              </label>
              <label className="field">
                <span className="field-label">Launch command</span>
                <input
                  className="field-input mono"
                  value={command}
                  disabled={busy}
                  onChange={(event) => setCommand(event.target.value)}
                  placeholder="Enter the command used to start this project"
                />
              </label>
              {!review.autoRunnable && (
                <p className="warning-card">
                  {review.autoRunReason} Confirm or enter the command above.
                </p>
              )}
              {review.suggestion?.url && (
                <p>
                  Opens at <code>{review.suggestion.url}</code>. Shelf will select a free port if
                  this one is busy.
                </p>
              )}
              {review.issues.map((issue) => (
                <p className="warning-card" key={issue.code}>
                  {issue.message}
                </p>
              ))}
              {review.setupNeeds.length > 0 && (
                <div className="setup-review">
                  <h3>Setup required</h3>
                  <p>
                    These commands may download dependencies and execute package installation
                    scripts in this folder.
                  </p>
                  {review.setupNeeds.map((step, index) => (
                    <pre key={index}>
                      <code>{step.command}</code>
                    </pre>
                  ))}
                  <label>
                    <input
                      type="checkbox"
                      checked={runSetup}
                      disabled={busy}
                      onChange={(event) => setRunSetup(event.target.checked)}
                    />{' '}
                    Run these setup commands when I choose Add and run
                  </label>
                </div>
              )}
              <div className="form-actions">
                <button
                  className="btn"
                  disabled={busy || !name.trim() || !command.trim()}
                  onClick={() => void save(false)}
                >
                  {pending === 'save' ? 'Saving…' : 'Add without running'}
                </button>
                <button
                  className="btn btn-primary"
                  disabled={
                    busy ||
                    !name.trim() ||
                    !command.trim() ||
                    (review.setupNeeds.length > 0 && !runSetup)
                  }
                  onClick={() => void save(true)}
                >
                  <Play size={15} aria-hidden />
                  {pending === 'run' ? 'Saving and preparing project…' : 'Add and run'}
                </button>
              </div>
              {pending === 'run' && (
                <p role="status">
                  Setup can take a few minutes. Keep Shelf open until it finishes.
                </p>
              )}
            </section>
          ))}
        {!inspecting && (
          <nav className="project-choices" aria-label="Other ways to add a tool">
            <Link to={`/tools/new/manual${location.search}`} className="panel">
              <SlidersHorizontal size={21} aria-hidden />
              <span>Configure manually<small>Enter a command and choose your settings.</small></span>
              <ArrowRight size={16} aria-hidden />
            </Link>
            <Link to="/tools/start" className="panel">
              <FolderPlus size={21} aria-hidden />
              <span>Start a new tool<small>Turn an idea into a project for your agent.</small></span>
              <ArrowRight size={16} aria-hidden />
            </Link>
          </nav>
        )}
      </div>
    </>
  )
}
