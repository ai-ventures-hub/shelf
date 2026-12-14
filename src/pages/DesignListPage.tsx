import { Bot, Folder, Moon, Palette, Plus, Star, Sun } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { LibrarySearch } from '../components/LibrarySearch'
import { NewProfileWizard, type NewProfileInput } from '../components/design/NewProfileWizard'
import { useDesignProfiles } from '../hooks/useDesignProfiles'
import { useLibrary } from '../hooks/useLibrary'
import { resolveModeTokens } from '../lib/designTokens'
import type { DesignProfile } from '../types'

const SWATCH_PRIORITY = ['brand', 'primary', 'accent', 'success', 'warning', 'danger', 'ink', 'muted', 'surface']
function rank(path: string) {
  const name = path.slice('color.'.length)
  const index = SWATCH_PRIORITY.findIndex((token) => name === token || name.startsWith(`${token}-`))
  return index === -1 ? SWATCH_PRIORITY.length : index
}

type Mode = 'light' | 'dark'

function editorPath(id: string, mode: Mode) {
  return `/design/${encodeURIComponent(id)}?preview=${mode}`
}

function DesignProfileCard({ profile, collections, mode }: {
  profile: DesignProfile
  collections: string[]
  mode: Mode
}) {
  const tokens = resolveModeTokens(profile.tokens, profile.modes[mode])
  const colors = [...tokens].filter(([path]) => path.startsWith('color.'))
    .sort(([a], [b]) => rank(a) - rank(b))
  const family = tokens.get('typography.font-family.display') || tokens.get('typography.font-family.app')
  const face = family ? String(family).split(',')[0].replace(/['"]/g, '').trim() : ''
  const accent = String(colors[0]?.[1] || 'var(--brand)')
  const surface = String(tokens.get('color.background') || tokens.get('color.surface') || 'var(--input)')
  const ink = String(tokens.get('color.ink') || tokens.get('color.text') || 'var(--ink)')

  return (
    <Link className="design-card panel" to={editorPath(profile.id, mode)}>
      <div className="design-specimen" aria-hidden style={{ backgroundColor: surface, color: ink }}>
        <span style={{ fontFamily: family ? String(family) : undefined }}>Aa</span>
        <svg viewBox="0 0 160 144" focusable="false" style={{ color: accent }}>
          <circle cx="112" cy="44" r="80" fill="currentColor" opacity=".22" />
          <circle cx="112" cy="96" r="80" fill="currentColor" opacity=".48" />
          <circle cx="112" cy="148" r="80" fill="currentColor" />
        </svg>
      </div>
      <div className="design-card-palette" aria-hidden>
        {colors.slice(0, 7).map(([path, value]) => (
          <span key={path} title={`${path.slice(6)} · ${value}`} style={{ backgroundColor: String(value) }} />
        ))}
      </div>
      <div className="design-card-info">
        <div className="design-card-head">
          <h2>{profile.name}</h2>
          {profile.isDefault && <span className="profile-default"><Star size={12} fill="currentColor" aria-hidden /> Default</span>}
        </div>
        <p>{face && <>{face} · </>}{colors.length} {colors.length === 1 ? 'color' : 'colors'} · {profile.assets.length} {profile.assets.length === 1 ? 'asset' : 'assets'}</p>
        {profile.origin === 'agent' && <p title={profile.sourceNote}><Bot size={15} aria-hidden /> From agent</p>}
        {!!collections.length && <p><Folder size={14} aria-hidden /> {collections.join(' · ')}</p>}
      </div>
    </Link>
  )
}

export function DesignListPage() {
  const navigate = useNavigate()
  const { profiles, loading, error, refresh, saveProfile } = useDesignProfiles()
  const { collections } = useLibrary()
  const [promptOpen, setPromptOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [params, setParams] = useSearchParams()
  const mode: Mode = params.get('preview') === 'dark' ? 'dark' : 'light'
  function setMode(next: Mode) {
    setParams(next === 'dark' ? { preview: next } : {}, { replace: true })
  }

  const term = query.trim().toLowerCase()
  const shown = profiles.map((profile) => ({
    profile,
    collections: collections.filter((c) => c.designProfileId === profile.id).map((c) => c.name),
  })).filter(({ profile, collections }) =>
    [profile.name, ...collections].some((name) => name.toLowerCase().includes(term)),
  ).sort((a, b) => Number(b.profile.isDefault) - Number(a.profile.isDefault))

  async function createProfile(input: NewProfileInput) {
    const saved = await saveProfile(input)
    setPromptOpen(false)
    navigate(editorPath(saved.id, mode))
  }

  return (
    <div className="profile-library">
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <h1 className="page-title">Design profiles</h1>
          <p className="page-meta">Colors, type and brand guidelines your agents can reuse.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setPromptOpen(true)} disabled={loading || !!error}>
          <Plus size={16} aria-hidden /> New profile
        </button>
      </header>
      {error && <div className="warning-card" role="alert">{error} <button className="btn btn-sm" onClick={() => void refresh()}>Retry</button></div>}
      {loading ? <p role="status">Loading design profiles…</p> : profiles.length ? (
        <>
          <div className="toolbar">
            <LibrarySearch label="Search profiles or collections" value={query} onChange={setQuery} />
            <span className="field-hint" role="status">{shown.length} {shown.length === 1 ? 'profile' : 'profiles'}</span>
            <div className="design-mode-toggle" role="group" aria-label="Profile previews">
              <button aria-pressed={mode === 'light'} onClick={() => setMode('light')}><Sun size={14} aria-hidden /> Light</button>
              <button aria-pressed={mode === 'dark'} onClick={() => setMode('dark')}><Moon size={14} aria-hidden /> Dark</button>
            </div>
          </div>
          {shown.length ? (
            <div className="design-grid">
              {shown.map((item) => <DesignProfileCard key={item.profile.id} {...item} mode={mode} />)}
            </div>
          ) : (
            <div className="empty-state">
              <div><h2>No matching profiles</h2><button className="btn btn-quiet" onClick={() => setQuery('')}>Clear search</button></div>
            </div>
          )}
        </>
      ) : !error && (
        <div className="empty-state">
          <div>
            <Palette size={34} aria-hidden />
            <h2>Create your first design profile</h2>
            <p>Start with a palette or import styles from a project. Agents use your default profile unless a collection has its own.</p>
            <button className="btn btn-primary" onClick={() => setPromptOpen(true)}>Create profile</button>
          </div>
        </div>
      )}
      <NewProfileWizard open={promptOpen} onCancel={() => setPromptOpen(false)} onCreate={createProfile} />
    </div>
  )
}
