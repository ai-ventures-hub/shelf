import { ChevronLeft, FolderOpen, Plus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { folderNameFor } from '../../shared/folder-name'
import { stripInvisibleChars } from '../../shared/types'
import { StarterResult } from '../components/StarterResult'
import { useDesignProfiles } from '../hooks/useDesignProfiles'
import { useLibrary } from '../hooks/useLibrary'
import { useUnsavedChanges } from '../hooks/useUnsavedChanges'
import { resolveModeTokens } from '../lib/designTokens'
import { errorText } from '../lib/errorText'
import type { DesignProfile, ToolStarterCreated, ToolStarterPrepared } from '../types'

const examples = [
  { name: 'Photo Prepper', idea: 'Resize and compress client photos for the web. Export a ZIP for each client and keep the originals untouched.' },
  { name: 'Link Checker', idea: 'Check a list of links for broken pages. Group failures by status and export a CSV report.' },
  { name: 'Notes Finder', idea: 'Search a folder of Markdown notes by keyword and show each match with the surrounding paragraph.' },
]

function StylePreview({ profile, name, idea }: { profile?: DesignProfile; name: string; idea: string }) {
  const tokens = profile && resolveModeTokens(profile.tokens, profile.modes.light)
  const value = (...paths: string[]) => {
    for (const path of paths) {
      const token = tokens?.get(path)
      if (typeof token === 'string' && token) return token
    }
  }
  return (
    <div className="starter-preview" aria-hidden style={{
      backgroundColor: value('color.surface', 'color.background', 'color.bg'),
      color: value('color.ink', 'color.text'),
      fontFamily: value('typography.font-family.app', 'typography.font-family.body'),
    }}>
      <div style={{ backgroundColor: value('color.panel', 'color.card', 'color.surface', 'color.background', 'color.bg'), borderColor: value('color.line', 'color.border') }}>
        <small><i style={{ backgroundColor: value('color.brand', 'color.primary', 'color.accent') }} />New tool</small>
        <strong style={{ fontFamily: value('typography.font-family.display') }}>{name.trim() || 'Your tool'}</strong>
        <span>{idea.trim() || 'Your description will appear here.'}</span>
      </div>
    </div>
  )
}

export function StartToolPage() {
  const [search] = useSearchParams()
  const { refresh } = useLibrary()
  const { profiles, error: profileError, refresh: refreshProfiles } = useDesignProfiles()
  const [prepared, setPrepared] = useState<ToolStarterPrepared | null>(null)
  const [prepareError, setPrepareError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [initial] = useState(() => ({ idea: search.get('idea') || '', name: search.get('name') || '' }))
  const [idea, setIdea] = useState(initial.idea)
  const [name, setName] = useState(initial.name)
  const [profileChoice, setProfileChoice] = useState('default')
  const [parentDir, setParentDir] = useState<string | null>(null)
  const [customPort, setCustomPort] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<ToolStarterCreated | null>(null)
  const suggestion = prepared?.port?.toString() ?? ''
  const port = customPort ?? suggestion
  const validPort = !port || (/^\d+$/.test(port) && Number(port) >= 1024 && Number(port) <= 65535)
  const dirty = idea !== initial.idea || name !== initial.name || profileChoice !== 'default' ||
    (parentDir !== null && parentDir !== prepared?.toolsRoot) || port !== suggestion
  const guard = useUnsavedChanges(!created && dirty, busy)
  const defaultProfile = profiles.find(profile => profile.isDefault)
  const profile = profileChoice === 'default' ? defaultProfile : profiles.find(p => p.id === profileChoice)
  const missing = profileChoice !== 'default' && profileChoice !== 'none' && !profile
  const folder = stripInvisibleChars(name).trim().replace(/\s+/g, ' ')
  const root = parentDir || prepared?.toolsRoot
  const canCreate = !busy && !!folder && !!idea.trim() && validPort && !missing && !!prepared

  useEffect(() => {
    let live = true
    setPrepareError('')
    window.shelf.prepareToolStarter()
      .then(next => { if (live) setPrepared(next) })
      .catch(err => { if (live) setPrepareError(errorText(err)) })
    return () => { live = false }
  }, [attempt])

  async function chooseFolder() {
    setError('')
    try {
      const chosen = await window.shelf.chooseToolsFolder()
      if (chosen) setParentDir(chosen)
    } catch (err) {
      setError(errorText(err))
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    if (!canCreate) return
    setBusy(true)
    setError('')
    try {
      const result = await window.shelf.createToolFromIdea({
        name, idea, parentDir: parentDir || undefined, port: port ? Number(port) : undefined,
        designProfileId: profileChoice === 'default' ? undefined : profileChoice === 'none' ? null : profileChoice,
      })
      setCreated(result)
      await refresh()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (created) return <StarterResult created={created} agents={prepared?.agents ?? []} />

  return (
    <div className="starter-page">
      {guard.prompt}
      <Link className="tool-breadcrumb" to="/tools/new"><ChevronLeft size={14} aria-hidden />Add a tool</Link>
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <h1 className="page-title">Start a new tool</h1>
          <p className="page-meta">Shelf creates a local project and a build brief for your coding agent.</p>
        </div>
      </header>
      <form className="starter-form" onSubmit={create}>
        <div className="starter-layout">
          <section className="panel starter-panel" aria-label="Project brief">
            <label className="field">
              <span className="field-label">Tool name</span>
              <input className="field-input" value={name} disabled={busy} required maxLength={80}
                onChange={e => setName(e.target.value)} placeholder="Photo Prepper" />
            </label>
            <label className="field">
              <span className="field-label">What should it do?</span>
              <textarea className="field-textarea" value={idea} disabled={busy} required maxLength={4000} rows={5}
                onChange={e => setIdea(e.target.value)} placeholder="Describe the input, what should happen and the result you want." />
              <span className="field-hint">Your agent will read this in AGENTS.md. Leave out passwords and keys.</span>
            </label>
            {!name && !idea && (
              <div className="starter-actions" role="group" aria-label="Try an example">
                <span className="field-hint">Try an example</span>
                {examples.map(example => <button key={example.name} type="button" className="btn btn-sm btn-quiet"
                  onClick={() => { setName(example.name); setIdea(example.idea) }}>{example.name}</button>)}
              </div>
            )}
          </section>
          <section className="panel starter-panel" aria-label="Project design">
            <label className="field">
              <span className="field-label">Design profile</span>
              <select className="field-input" value={profileChoice} disabled={busy} onChange={e => setProfileChoice(e.target.value)}>
                <option value="default">{defaultProfile ? `Default (${defaultProfile.name})` : 'Default profile'}</option>
                {profiles.filter(p => !p.isDefault || p.id === profileChoice).map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
                {missing && <option value={profileChoice}>Missing profile</option>}
                <option value="none">None</option>
              </select>
            </label>
            {profileError && <div role="alert">{profileError} <button className="btn btn-sm" type="button" onClick={() => void refreshProfiles()}>Retry</button></div>}
            {missing && <p role="alert" className="form-error">Choose a different profile to continue.</p>}
            <StylePreview profile={profile} name={name} idea={idea} />
            <span className="field-hint">{profile ? 'Light preview. Colors and fonts carry over to the starter and DESIGN.md.' : 'The starter will use neutral colors and system fonts.'}</span>
          </section>
        </div>
        <section className="panel starter-location" aria-label="Local settings">
          <div className="project-path">
            <span className="field-label">Project folder</span>
            {root && <code>{root.replace(/\/$/, '')}/{folder ? folderNameFor(folder) : 'Tool name'}</code>}
          </div>
          <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => void chooseFolder()}>
            <FolderOpen size={15} aria-hidden />Change folder
          </button>
          <div className="starter-port">
            <label className="field">
              <span className="field-label">Port</span>
              <input className="field-input" value={port} disabled={busy || !prepared} inputMode="numeric" placeholder="Auto"
                aria-invalid={!validPort} aria-describedby="port-hint" onChange={e => setCustomPort(e.target.value.trim())} />
            </label>
            <span id="port-hint" className={validPort ? 'field-hint' : 'form-error'}>
              {!validPort ? 'Enter a port from 1024 to 65535.' : !port ? 'Choose automatically' :
                port === suggestion ? 'Suggested port' : 'Checked on creation'}
            </span>
          </div>
        </section>
        {prepareError ? <div className="warning-card" role="alert">{prepareError}{' '}
          <button type="button" className="btn btn-sm" onClick={() => setAttempt(n => n + 1)}>Retry</button>
        </div> : !prepared && <p role="status">Checking local settings…</p>}
        {error && <div className="warning-card" role="alert">{error}</div>}
        <div className="starter-actions starter-submit">
          <span className="field-hint">Creating a tool adds it to your library. You choose when to launch it or open an agent.</span>
          <Link className="btn btn-quiet" to="/tools/new">Cancel</Link>
          <button type="submit" className="btn btn-primary" disabled={!canCreate}>
            <Plus size={16} aria-hidden />{busy ? 'Creating…' : 'Create tool'}
          </button>
        </div>
      </form>
    </div>
  )
}
