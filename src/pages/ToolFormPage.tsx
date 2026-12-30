import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Check, ChevronLeft, FolderOpen, ScanSearch, SquareTerminal, Star, Text } from 'lucide-react'
import { ToolConflictCard } from '../components/ToolConflictCard'
import { ToolIcon } from '../components/ToolIcon'
import { LaunchOptions, ToolFormAdvanced } from '../components/ToolFormAdvanced'
import { useConfirm } from '../components/feedback/ConfirmDialog'
import { useLibrary } from '../hooks/useLibrary'
import { usePrefs } from '../hooks/usePrefs'
import { useUnsavedChanges } from '../hooks/useUnsavedChanges'
import { useUiMode } from '../hooks/useUiMode'
import {
  TOOL_FORM_ADVANCED_KEY,
  emptyTool,
  envToText,
  parseCapabilities,
  parseEnvText,
  parseTags,
  hasLaunchOptions,
} from '../lib/toolForm'
import { describeConflict, draftOf, mergeToolEdits, takeLatest, type ToolDraft } from '../lib/toolMerge'
import type { ProjectImportSuggestion, Tool } from '../types'

export function ToolFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { search } = useLocation()
  const [searchParams] = useSearchParams()
  const { tools, saveTool, refresh, loading } = useLibrary()
  const existing = tools.find((tool) => tool.id === id)
  const confirm = useConfirm()
  const { prefs } = usePrefs()
  const { isDeveloper } = useUiMode()

  const prefilledCapabilities = existing
    ? existing.capabilities
    : (searchParams.get('capabilities') || '').split('\n').filter(Boolean)
  const [form, setForm] = useState<Tool>(() => {
    if (existing) return existing
    return {
      ...emptyTool({
        iconLucide: prefs.defaultIconLucide,
        iconColor: prefs.defaultIconColor,
        iconBackground: prefs.defaultIconBackground,
      }),
      capabilities: prefilledCapabilities,
    }
  })
  const [tagsText, setTagsText] = useState(() => (existing?.tags || []).join(', '))
  const [capabilitiesText, setCapabilitiesText] = useState(() =>
    prefilledCapabilities.join('\n'),
  )
  const [envText, setEnvText] = useState(() => envToText(existing?.env))
  const baseRef = useRef<Tool | undefined>(existing)
  /** Settings changed both here and elsewhere that the user has not settled. */
  const [pending, setPending] = useState<string[]>([])
  /** Settings taken from a version saved elsewhere during this edit. */
  const [updated, setUpdated] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suggestion, setSuggestion] = useState<ProjectImportSuggestion | null>(null)
  const inspection = useRef(0)
  const currentPath = useRef(form.projectPath)
  currentPath.current = form.projectPath
  useEffect(() => () => { inspection.current++ }, [])
  const [inspecting, setInspecting] = useState(false)
  const [showAgents, setShowAgents] = useState(!id && prefilledCapabilities.length > 0)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const isEdit = Boolean(id)
  const removed = isEdit && !loading && !existing
  const portSharedWith = form.port ? tools.find((tool) => tool.port === form.port && tool.id !== id) : undefined
  const initialForm = useRef(form)
  const base = baseRef.current || initialForm.current
  const dirty = JSON.stringify(form) !== JSON.stringify(base) ||
    tagsText !== base.tags.join(', ') ||
    capabilitiesText !== base.capabilities.join('\n') ||
    envText !== envToText(base.env)
  const guard = useUnsavedChanges(dirty, saving)
  const draft: ToolDraft = { form, tagsText, capabilitiesText, envText }
  // The base is always the newest version seen, so it is the other side too.
  const conflicts = pending.flatMap((item) => describeConflict(item, draft, base) ?? [])

  function setDraft(next: ToolDraft) {
    setForm(next.form)
    setTagsText(next.tagsText)
    setCapabilitiesText(next.capabilitiesText)
    setEnvText(next.envText)
  }

  function startFrom(tool: Tool) {
    baseRef.current = tool
    setDraft(draftOf(tool))
    setPending([])
    setUpdated([])
  }

  // Sync when library loads an existing tool after mount (Electron IPC is async).
  useEffect(() => {
    // A save in flight brings its own new version; look again once it is over.
    if (!existing || saving) return
    const from = baseRef.current
    if (from?.id !== existing.id || !dirty) {
      if (from?.id !== existing.id || from.updatedAt !== existing.updatedAt) startFrom(existing)
      return
    }
    if (from.updatedAt === existing.updatedAt) return
    const merged = mergeToolEdits(from, draft, existing)
    baseRef.current = existing
    setDraft(merged)
    setPending((prev) => [...new Set([...prev, ...merged.conflicts])])
    setUpdated((prev) => [...new Set([...prev, ...merged.updated])])
    // The save this version refused can go ahead now.
    setError((prev) => (prev?.includes('changed in another window') ? null : prev))
  }, [existing?.id, existing?.updatedAt, saving])

  // Keep the saved disclosure preference for the optional launch controls.
  useEffect(() => {
    if (!existing) return
    try {
      const stored = localStorage.getItem(TOOL_FORM_ADVANCED_KEY)
      setAdvancedOpen(stored === null ? hasLaunchOptions(existing) : stored === '1')
    } catch {
      setAdvancedOpen(hasLaunchOptions(existing))
    }
  }, [existing?.id])

  function update<K extends keyof Tool>(key: K, value: Tool[K]) {
    if (key === 'projectPath') setSuggestion(null)
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function toggleAdvanced() {
    setAdvancedOpen((prev) => {
      const next = !prev
      try {
        localStorage.setItem(TOOL_FORM_ADVANCED_KEY, next ? '1' : '0')
      } catch {
        // ignore quota / private mode
      }
      return next
    })
  }

  /**
   * Inspect a folder and surface suggestions.
   * On create, empty fields are filled immediately; a review card stays visible.
   */
  async function runSmartImport(projectPath: string, opts: { fillEmpty: boolean }) {
    if (!window.shelf?.inspectProject) return
    const ticket = ++inspection.current
    setInspecting(true)
    setError(null)
    try {
      const next = await window.shelf.inspectProject(projectPath)
      if (ticket !== inspection.current || currentPath.current?.trim() !== projectPath.trim()) return
      setSuggestion(next)
      if (opts.fillEmpty) applySuggestion(next, { onlyEmpty: true })
    } catch (err) {
      if (ticket === inspection.current && currentPath.current?.trim() === projectPath.trim()) {
        setError(err instanceof Error ? err.message : String(err))
      }
    } finally {
      if (ticket === inspection.current) setInspecting(false)
    }
  }

  function applySuggestion(
    next: ProjectImportSuggestion,
    opts: { onlyEmpty: boolean },
  ) {
    setForm((prev) => {
      const fill = (current: string | undefined, value?: string) => {
        if (!value) return current
        if (!opts.onlyEmpty) return value
        return current?.trim() ? current : value
      }
      // Merge detected agent interfaces (dedupe on kind/transport/entrypoint);
      // onlyEmpty keeps any access the user already declared untouched.
      const detectedAccess =
        opts.onlyEmpty && prev.agentAccess.length > 0
          ? prev.agentAccess
          : (() => {
              const seen = new Set(
                prev.agentAccess.map(
                  (a) => `${a.kind}:${a.transport || ''}:${a.entrypoint.toLowerCase()}`,
                ),
              )
              const fresh = next.agentAccess.filter(
                (a) => !seen.has(`${a.kind}:${a.transport || ''}:${a.entrypoint.toLowerCase()}`),
              )
              return fresh.length ? [...prev.agentAccess, ...fresh] : prev.agentAccess
            })()
      return {
        ...prev,
        projectPath: next.projectPath || prev.projectPath,
        name: fill(prev.name, next.name) || prev.name,
        description: fill(prev.description, next.description),
        launchCommand: fill(prev.launchCommand, next.launchCommand) || prev.launchCommand,
        url: fill(prev.url, next.url),
        port:
          opts.onlyEmpty && prev.port
            ? prev.port
            : next.port !== undefined
              ? next.port
              : prev.port,
        notes: fill(prev.notes, next.notesHint),
        agentAccess: detectedAccess,
      }
    })
    if (isDeveloper && next.agentAccess.length > 0) setShowAgents(true)

    setTagsText((prev) => {
      if (opts.onlyEmpty && prev.trim()) return prev
      if (!next.tags.length) return prev
      if (!opts.onlyEmpty) return next.tags.join(', ')
      // Merge suggested tags into any existing ones.
      const merged = new Set([
        ...prev.split(',').map((t) => t.trim()).filter(Boolean),
        ...next.tags,
      ])
      return Array.from(merged).join(', ')
    })
  }

  async function discardEdits() {
    if (!existing) return
    const confirmed = await confirm({
      title: 'Discard your edits?',
      message: 'This page goes back to the latest saved version of the tool.',
      confirmLabel: 'Discard my edits',
      cancelLabel: 'Keep editing',
      danger: true,
    })
    if (!confirmed) return
    startFrom(existing)
    setSuggestion(null)
    setError(null)
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving || inspecting || conflicts.length > 0 || removed) return
    setError(null)

    if (!form.name.trim()) {
      setError('Name is required.')
      return
    }
    if (!form.launchCommand.trim()) {
      setError('Launch command is required.')
      return
    }
    if (form.url?.trim()) {
      try {
        const parsed = new URL(form.url.trim())
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setError('Local URL must start with http:// or https://.')
          return
        }
      } catch {
        setError('Local URL is invalid.')
        return
      }
    }

    const parsedEnv = parseEnvText(envText)
    if (parsedEnv.invalidLines.length > 0) {
      setError(`Environment variables, line ${parsedEnv.invalidLines[0]}: use KEY=value. Put a value with line breaks in double quotes.`)
      return
    }

    setSaving(true)
    try {
      const saved = await saveTool({
        ...form,
        name: form.name.trim(),
        launchCommand: form.launchCommand.trim(),
        tags: parseTags(tagsText),
        capabilities: parseCapabilities(capabilitiesText),
        // Preserve multiline values and trailing spaces when editing another field.
        env: envText === envToText(base.env) ? base.env : parsedEnv.env,
        port: form.port && Number.isFinite(form.port) ? Number(form.port) : undefined,
      }, isEdit ? 'update' : 'create')
      guard.allowNavigation()
      navigate(`/tools/${encodeURIComponent(saved.id)}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      // The tool may have changed a moment ago; read it so the edits can merge.
      if (isEdit) void refresh()
      // Only here: after a successful save this page is on its way out.
      setSaving(false)
    }
  }

  if (isEdit && form.id !== id) {
    return loading || existing ? <p role="status">Loading tool…</p> : (
      <div className="warning-card" role="alert">Tool unavailable. <Link to="/">Return to library</Link></div>
    )
  }
  const back = isEdit ? `/tools/${encodeURIComponent(form.id)}` : `/tools/new${search}`
  return (
    <>
      {guard.prompt}
      <form className="tool-editor" onSubmit={onSubmit}
        onInvalid={(event) => {
          // Reveal a required interface field even if its section was closed.
          if (!(event.target instanceof HTMLElement)) return
          const section = event.target.closest('details')
          if (section) section.open = true
        }}
      >
        <Link className="tool-breadcrumb" to={back}>
          <ChevronLeft size={14} aria-hidden /> {isEdit ? existing?.name || 'Tool details' : 'Add a tool'}
        </Link>
        <div className="editor-bar">
          <header className="page-header">
            <div className="tool-heading">
              <ToolIcon name={form.name} iconPath={form.iconPath} iconLucide={form.iconLucide}
                iconColor={form.iconColor} iconBackground={form.iconBackground} />
              <h1 className="page-title">{isEdit ? 'Edit tool' : 'Manual setup'}</h1>
            </div>
            <div className="action-row">
              {dirty && <span className="field-hint">Unsaved changes</span>}
              <Link className="btn btn-quiet" to={back}>Cancel</Link>
              <button type="submit" className="btn btn-primary" disabled={saving || inspecting || conflicts.length > 0 || removed}>
                <Check size={16} aria-hidden />
                {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add to library'}
              </button>
            </div>
          </header>
          {error && <div className="warning-card" role="alert">{error}</div>}
          {removed && <div role="alert" className="warning-card">This tool was removed elsewhere. You can still copy your edits before leaving.</div>}
          {!removed && (conflicts.length > 0 || updated.length > 0) && (
            <ToolConflictCard
              updated={updated}
              conflicts={conflicts}
              onKeepMine={(ids) => setPending((prev) => prev.filter((item) => !ids.includes(item)))}
              onUseLatest={(item) => {
                setDraft(takeLatest(item, draft, base))
                setPending((prev) => prev.filter((other) => other !== item))
              }}
              onDiscard={() => void discardEdits()}
            />
          )}
        </div>
        <div className="tool-overview">
          <div className="stack">
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title"><Text size={16} aria-hidden /> Tool details</h2>
                <button type="button" className="btn btn-quiet btn-sm editor-favorite" aria-pressed={form.favorite}
                  onClick={() => update('favorite', !form.favorite)}>
                  <Star size={14} fill={form.favorite ? 'currentColor' : 'none'} aria-hidden /> Favorite
                </button>
              </div>
              <div className="panel-body stack">
                <div className="field">
                  <label className="field-label" htmlFor="name">
                    Name <span className="field-hint">Required</span>
                  </label>
                  <input
                    id="name"
                    className="field-input"
                    value={form.name}
                    onChange={(e) => update('name', e.target.value)}
                    placeholder="Image Prepper"
                    required
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="description">
                    Description
                  </label>
                  <textarea
                    id="description"
                    rows={2}
                    className="field-textarea"
                    value={form.description || ''}
                    onChange={(e) => update('description', e.target.value)}
                    placeholder="What this tool does in one or two sentences."
                  />
                </div>
              </div>
            </section>
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title"><SquareTerminal size={16} aria-hidden /> Launch settings</h2>
              </div>
              <div className="panel-body stack">
                <div className="field">
                  <label className="field-label" htmlFor="projectPath">
                    Project folder
                  </label>
                  <div className="path-row">
                    <input
                      id="projectPath"
                      aria-describedby="folder-hint"
                      className="field-input mono"
                      spellCheck={false}
                      value={form.projectPath || ''}
                      onChange={(e) => update('projectPath', e.target.value)}
                      placeholder="/Users/you/Projects/image-prepper"
                    />
                    <button
                      type="button"
                      className="btn btn-quiet"
                      disabled={inspecting}
                      onClick={() => {
                        void window.shelf.pickFolder().then((picked) => {
                          if (!picked) return
                          update('projectPath', picked)
                          // New tools auto-fill; edits show the card without clobbering.
                          void runSmartImport(picked, { fillEmpty: !isEdit })
                        }).catch((err) => setError(err instanceof Error ? err.message : String(err)))
                      }}
                    >
                      <FolderOpen size={15} aria-hidden /> Choose
                    </button>
                    <button
                      type="button"
                      className="btn btn-quiet"
                      disabled={inspecting || !form.projectPath?.trim()}
                      onClick={() =>
                        void runSmartImport(form.projectPath!.trim(), {
                          fillEmpty: !isEdit,
                        })
                      }
                    >
                      <ScanSearch size={15} aria-hidden /> {inspecting ? 'Scanning…' : 'Scan'}
                    </button>
                  </div>
                  <p className="field-hint" id="folder-hint">{isEdit
                    ? 'Scan the folder to review suggested settings.'
                    : 'Choose a folder to fill in empty fields, or enter a command below.'}</p>
                </div>
                {suggestion && (
                  <ProjectSuggestions
                    suggestion={suggestion}
                    isEdit={isEdit}
                    onDismiss={() => setSuggestion(null)}
                    onCommand={(command) => update('launchCommand', command)}
                    onApply={(onlyEmpty) => {
                      applySuggestion(suggestion, { onlyEmpty })
                      setSuggestion(null)
                    }}
                  />
                )}
                <div className="field">
                  <label className="field-label" htmlFor="launchCommand">
                    Launch command <span className="field-hint">Required</span>
                  </label>
                  <input
                    id="launchCommand"
                    className="field-input mono"
                    spellCheck={false}
                    value={form.launchCommand}
                    onChange={(e) => update('launchCommand', e.target.value)}
                    placeholder="npm run dev"
                    required
                  />
                </div>
                <div className="editor-network">
                  <div className="field">
                    <label className="field-label" htmlFor="url">
                      Local URL
                    </label>
                    <input
                      id="url"
                      className="field-input"
                      type="url"
                      value={form.url || ''}
                      onChange={(e) => update('url', e.target.value)}
                      placeholder="http://localhost:5173"
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="port">
                      Port
                    </label>
                    <input
                      id="port"
                      aria-describedby="port-hint"
                      className="field-input"
                      type="number"
                      min={1}
                      max={65535}
                      value={form.port ?? ''}
                      onChange={(e) =>
                        update('port', e.target.value ? Number(e.target.value) : undefined)
                      }
                      placeholder="5173"
                    />
                  </div>
                </div>
                {portSharedWith ? (
                  <p id="port-hint" className="field-hint" role="status">
                    {portSharedWith.name} also uses port {form.port}. Only one of them can run at a time.
                  </p>
                ) : <p id="port-hint" className="field-hint">Shelf waits for this port to respond before marking the tool as running.</p>}
                <LaunchOptions form={form} prefs={prefs} update={update} open={advancedOpen} onToggle={toggleAdvanced} />
              </div>
            </section>
          </div>
          <ToolFormAdvanced
            focusEnv={searchParams.get('focus') === 'env'}
            showAgents={showAgents}
            form={form}
            prefs={prefs}
            tagsText={tagsText}
            capabilitiesText={capabilitiesText}
            envText={envText}
            setTagsText={setTagsText}
            setCapabilitiesText={setCapabilitiesText}
            setEnvText={setEnvText}
            update={update}
            setForm={setForm}
          />
        </div>
      </form>
    </>
  )
}

function ProjectSuggestions({ suggestion, isEdit, onDismiss, onCommand, onApply }: {
  suggestion: ProjectImportSuggestion
  isEdit: boolean
  onDismiss: () => void
  onCommand: (command: string) => void
  onApply: (onlyEmpty: boolean) => void
}) {
  const { isDeveloper } = useUiMode()
  const detected = [
    ['Name', suggestion.name],
    ['Description', suggestion.description],
    ['Launch', suggestion.launchCommand],
    ['URL', suggestion.url],
    ['Port', suggestion.port],
    ['Tags', suggestion.tags.join(', ')],
    ['Notes', suggestion.notesHint],
    ['Agent access', suggestion.agentAccess.map((item) => `${item.kind.toUpperCase()} · ${item.entrypoint}`).join(', ')],
  ]
  return (
    <section className="suggest-card" aria-label="Smart import suggestions">
      <div className="suggest-card-head">
        <div>
          <strong>Smart import</strong>
          {isDeveloper && (
            <span className={`suggest-confidence is-${suggestion.confidence}`}>
              {suggestion.confidence} confidence
            </span>
          )}
        </div>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onDismiss}>Dismiss</button>
      </div>
      {isDeveloper && (
        <ul className="suggest-signals">
          {suggestion.signals.map((signal) => <li key={signal}>{signal}</li>)}
          {suggestion.designMd.found && <li>Found DESIGN.md</li>}
        </ul>
      )}
      <p className="suggest-note">
        {isEdit ? 'Review the detected settings before applying them.' : 'Shelf filled in empty fields from this project.'}
      </p>
      <dl>
        {detected.map(([label, value]) => value ? (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ) : null)}
      </dl>
      {suggestion.launchAlternatives.length > 0 && (
        <div className="suggest-alts">
          <span className="field-label">Other scripts</span>
          <div className="suggest-alt-row">
            {suggestion.launchAlternatives.map((alt) => (
              <button key={alt.command} type="button" className="btn btn-quiet btn-sm"
                title={alt.command} onClick={() => onCommand(alt.command)}>
                {alt.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="action-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onApply(false)}>
          Apply all suggestions
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => onApply(true)}>
          Fill empty fields only
        </button>
      </div>
    </section>
  )
}
