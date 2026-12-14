import { ArrowUpRight, BookOpen, Check, Download, FolderGit2, GitBranch, Plus, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { catalogRepoKey } from '../../shared/catalog-repo-key'
import { LibrarySearch } from '../components/LibrarySearch'
import { Modal } from '../components/Modal'
import { OverflowMenu } from '../components/OverflowMenu'
import { ToolIcon } from '../components/ToolIcon'
import { useConfirm } from '../components/feedback/ConfirmDialog'
import { notify } from '../components/feedback/Toasts'
import { CatalogStarterDialog } from '../components/sharing/CatalogStarterDialog'
import { useLibrary } from '../hooks/useLibrary'
import { errorText } from '../lib/errorText'
import { formatRelativeTime } from '../lib/relativeTime'
import { requestAddShared } from '../lib/sharingEvents'
import type { CatalogEntry, ShareFailure, TeamCatalog, Tool } from '../types'

function FailureCard({ failure }: { failure: ShareFailure }) {
  const command = failure.remedyCommand
  const [copied, setCopied] = useState(false)
  return (
    <div className="warning-card" role="alert">
      <p>{failure.message}</p>
      {failure.remedy && <p>{failure.remedy}</p>}
      {command && (
        <button type="button" className="btn btn-quiet btn-sm"
          onClick={() => void navigator.clipboard.writeText(command).then(() => setCopied(true))
            .catch(() => notify('Could not copy the command.', { tone: 'error' }))}>
          {copied ? 'Copied' : `Copy ${command}`}
        </button>
      )}
    </div>
  )
}

function AddCatalogDialog({ close, onAdded }: { close: () => void; onAdded: (catalog: TeamCatalog) => void }) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<ShareFailure | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!url.trim() || busy) return
    setBusy(true)
    setFailure(null)
    try {
      const result = await window.shelf.addTeamCatalog(url.trim())
      if (result.ok) onAdded(result.catalog)
      else setFailure(result)
    } catch (err) {
      setFailure({ ok: false, code: 'unknown', message: errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onDismiss={close} busy={busy} aria-labelledby="add-catalog-title">
      <form className="name-prompt team-add stack" onSubmit={submit}>
        <h2 className="name-prompt-title" id="add-catalog-title">Add team catalog</h2>
        <p>Enter your team’s Git repository to read its catalog.json file. You choose which tools to install.</p>
        <label className="field">
          <span className="field-label">Catalog repository URL</span>
          <input type="text" className="field-input" value={url} autoFocus
            placeholder="https://github.com/your-team/shelf-catalog"
            autoComplete="off" spellCheck={false} disabled={busy} onChange={(e) => setUrl(e.target.value)} />
        </label>
        {failure && <FailureCard failure={failure} />}
        <div className="name-prompt-actions">
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !url.trim()}>
            {busy ? 'Fetching…' : 'Add catalog'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function EntryRow({ entry, installed, disabled }: { entry: CatalogEntry; installed?: Tool; disabled: boolean }) {
  return (
    <li className="team-entry">
      <ToolIcon name={entry.name} iconLucide={installed?.iconLucide} iconPath={installed?.iconPath}
        iconColor={installed?.iconColor} iconBackground={installed?.iconBackground} />
      <div className="team-entry-main">
        <h3>{entry.name}</h3>
        {entry.description && <p>{entry.description}</p>}
        <p className="team-entry-repo"><GitBranch size={13} aria-hidden />{entry.repo}</p>
        {!!entry.capabilities.length && (
          <div className="team-entry-caps">
            {entry.capabilities.slice(0, 4).map((cap, i) => <span className="tag-chip" key={i}>{cap}</span>)}
            {entry.capabilities.length > 4 && <details>
              <summary>+{entry.capabilities.length - 4} more</summary>{entry.capabilities.slice(4).join(' · ')}
            </details>}
          </div>
        )}
      </div>
      <div className="team-entry-action">
        {installed ? (
          <>
            <span><Check size={14} aria-hidden /> Installed</span>
            <Link className="btn btn-quiet btn-sm" aria-label={`Open ${entry.name}`} to={`/tools/${encodeURIComponent(installed.id)}`}>
              Open <ArrowUpRight size={14} aria-hidden />
            </Link>
          </>
        ) : (
          <button className="btn btn-quiet btn-sm" disabled={disabled}
            aria-label={`Review install for ${entry.name}`}
            onClick={() => requestAddShared({ repo: entry.repo, autoFetch: true })}>
            <Download size={14} aria-hidden /> Review install
          </button>
        )}
      </div>
    </li>
  )
}

export function TeamToolsPage() {
  const { tools, loading: readingTools, loadFailed, refresh: reloadTools } = useLibrary()
  const confirm = useConfirm()
  const [dialog, setDialog] = useState<'add' | 'create' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [catalogs, setCatalogs] = useState<TeamCatalog[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [busy, setBusy] = useState<string | null>(null)
  const [failure, setFailure] = useState<{ id: string; reason: ShareFailure } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setCatalogs(await window.shelf.listTeamCatalogs())
      setError(null)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const installed = new Map<string, Tool>()
  for (const tool of tools) {
    if (tool.source?.repo) installed.set(catalogRepoKey(tool.source.repo), tool)
  }
  const term = query.trim().toLowerCase()
  const filtered = !!term || status !== 'all'
  const locked = !!busy || loading
  const shown = catalogs.map((catalog) => ({
    catalog,
    entries: catalog.entries.filter((entry) => {
      if (status !== 'all' && installed.has(catalogRepoKey(entry.repo)) !== (status === 'installed')) return false
      return [catalog.name, entry.name, entry.repo, entry.description, ...entry.capabilities]
        .some((value) => value?.toLowerCase().includes(term))
    }),
  })).filter(({ entries }) => !filtered || entries.length)
  const count = shown.reduce((n, item) => n + item.entries.length, 0)

  function clearFilters() {
    setStatus('all')
    setQuery('')
  }

  async function update(catalog: TeamCatalog, remove = false) {
    if (locked) return
    if (remove && !await confirm({
      title: `Unsubscribe from ${catalog.name}?`,
      message: catalog.hasUnpushedEntry
        ? 'This deletes the local catalog copy, including changes that haven’t reached the remote. Installed tools stay in your library.'
        : 'Shelf will delete its local copy of this catalog. Installed tools and the remote repository stay intact.',
      confirmLabel: 'Unsubscribe',
      cancelLabel: 'Keep catalog',
      danger: true,
    })) return
    setBusy(catalog.id)
    setFailure(null)
    try {
      if (remove) {
        await window.shelf.removeTeamCatalog(catalog.id)
        notify(`Unsubscribed from ${catalog.name}.`)
        clearFilters()
      } else {
        const result = await window.shelf.refreshTeamCatalog(catalog.id)
        if (!result.ok) setFailure({ id: catalog.id, reason: result })
        else notify(`Refreshed ${result.catalog.name}.`, { tone: 'success' })
      }
      await load()
    } catch (err) {
      setFailure({ id: catalog.id, reason: { ok: false, code: 'unknown', message: errorText(err) } })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="team-page">
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <h1 className="page-title">Team Tools</h1>
          <p className="page-meta">Browse tools shared through your team’s Git repositories.</p>
        </div>
        <div className="team-catalog-actions">
          <button className="btn btn-quiet" disabled={locked || readingTools || loadFailed} onClick={() => setDialog('create')}>
            <BookOpen size={15} aria-hidden /> Create catalog
          </button>
          <button className="btn btn-primary" disabled={locked} onClick={() => setDialog('add')}>
            <Plus size={16} aria-hidden /> Add catalog
          </button>
        </div>
      </header>
      {loadFailed && <div role="alert" className="warning-card">Could not check installed tools. <button className="btn btn-sm" onClick={() => void reloadTools()}>Retry</button></div>}
      {error && <div role="alert" className="warning-card">{error} <button className="btn btn-sm" disabled={locked} onClick={() => void load()}>Retry</button></div>}
      {dialog === 'create' && <CatalogStarterDialog tools={tools} onClose={() => setDialog(null)} />}
      {dialog === 'add' && <AddCatalogDialog close={() => setDialog(null)} onAdded={(catalog) => {
        setDialog(null)
        setFailure(null)
        clearFilters()
        notify(`Subscribed to ${catalog.name}.`, { tone: 'success' })
        void load()
      }} />}
      {catalogs.length > 0 && (
        <div className="toolbar" role="search" aria-label="Filter team tools">
          <LibrarySearch label="Search tools, catalogs or capabilities" value={query} onChange={setQuery} />
          <select className="field-input" aria-label="Installation status" disabled={readingTools || loadFailed}
            value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All tools</option>
            <option value="installed">Installed</option>
            <option value="available">Available to install</option>
          </select>
          {filtered && <button className="btn btn-quiet btn-sm" onClick={clearFilters}>Clear filters</button>}
          <span className="field-hint" role="status">{count} {count === 1 ? 'tool' : 'tools'} · {shown.length} {shown.length === 1 ? 'catalog' : 'catalogs'}</span>
        </div>
      )}
      {loading && !catalogs.length && <p role="status">Loading team catalogs…</p>}
      {!loading && !error && !shown.length && (
        <div className="empty-state">
          <div>
            <FolderGit2 size={36} aria-hidden />
            <h2>{filtered ? 'No matching tools' : 'No team catalogs yet'}</h2>
            <p>{filtered ? 'Try a different search or installation status.' :
              'Add an existing catalog with its Git URL, or create a catalog file from your local tools. Your Git host controls access.'}</p>
          </div>
        </div>
      )}
      {shown.map(({ catalog, entries }) => (
        <section className="team-catalog panel" key={catalog.id} aria-label={catalog.name}>
          <header className="team-catalog-head panel-header">
            <div>
              <h2><FolderGit2 size={17} aria-hidden /> {catalog.name}</h2>
              <p>{catalog.lastFetchedAt ? `Fetched ${formatRelativeTime(catalog.lastFetchedAt, '', 24)}` : 'Never fetched'} · {catalog.url}</p>
            </div>
            <div className="team-catalog-actions">
              <button className="btn btn-quiet btn-sm" disabled={locked} aria-label={`Refresh ${catalog.name}`}
                onClick={() => void update(catalog)}>
                <RefreshCw size={14} aria-hidden className={busy === catalog.id ? 'update-spinner' : undefined} /> Refresh
              </button>
              <OverflowMenu label={`${catalog.name} actions`} items={[
                { id: 'unsubscribe', label: 'Unsubscribe', danger: true, disabled: locked, onSelect: () => void update(catalog, true) },
              ]} />
            </div>
          </header>
          {failure?.id === catalog.id ? <FailureCard failure={failure.reason} /> :
            catalog.lastError && <div className="warning-card" role="alert">Last refresh failed. {catalog.lastError}</div>}
          {catalog.hasUnpushedEntry && (
            <div className="warning-card" role="alert">
              A local catalog change hasn’t reached the remote. Refresh preserves it. Push when Git can reach the repository.
            </div>
          )}
          {catalog.warnings?.map((warning) => <div className="share-status" role="status" key={warning}>{warning}</div>)}
          {entries.length ? (
            <ul className="team-entries">
              {entries.map((entry) => (
                <EntryRow key={entry.repo} entry={entry} installed={installed.get(catalogRepoKey(entry.repo))}
                  disabled={readingTools || loadFailed || locked} />
              ))}
            </ul>
          ) : (
            <p className="team-catalog-empty">Nothing published yet. Open a tool with a Git remote and choose Share with team.</p>
          )}
        </section>
      ))}
    </div>
  )
}
