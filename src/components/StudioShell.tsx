import { VerificationActivity } from './VerificationActivity'
import { ChevronLeft, ChevronRight, Command, Plus } from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLibrary } from '../hooks/useLibrary'
import { useToolDrafts } from '../hooks/useToolDrafts'
import { useCapabilityGaps } from '../hooks/useCapabilityGaps'
import { useDesignProfiles } from '../hooks/useDesignProfiles'
import { STARTER_TOKENS } from '../lib/designTokens'
import { usePrefs } from '../hooks/usePrefs'
import { useUiMode } from '../hooks/useUiMode'
import { CollectionEditor } from './CollectionEditor'
import { NamePromptDialog } from './NamePromptDialog'
import { QuickOpen } from './QuickOpen'
import { onAddSharedRequest, type AddSharedRequest } from '../lib/sharingEvents'
import { ShelfMark } from './ShelfMark'
import { SidebarUpdate } from './SidebarUpdate'

// The add-shared sheet loads on first use; once opened it stays mounted so a
// later open can still discard the previous scratch stage.
const AddSharedToolDialog = lazy(() =>
  import('./sharing/AddSharedToolDialog').then((module) => ({ default: module.AddSharedToolDialog })),
)

/** Compact SVG marks used when the sidebar is collapsed to an icon rail. */
function NavIcon({ name }: { name: string }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }

  switch (name) {
    case 'all':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      )
    case 'team':
      return (
        <svg {...common}>
          <path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19" />
          <circle cx="10" cy="8" r="3.2" />
          <path d="M20 19v-1.4a3.4 3.4 0 0 0-2.6-3.3" />
          <path d="M15.4 5.2a3.2 3.2 0 0 1 0 5.6" />
        </svg>
      )
    case 'favorites':
      return (
        <svg {...common}>
          <path d="M12 3.5 14.6 9l6 .9-4.3 4.2 1 5.9L12 17.2 6.7 20l1-5.9L3.4 9.9l6-.9L12 3.5z" />
        </svg>
      )
    case 'running':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'recent':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 7v5l3 2" />
        </svg>
      )
    case 'activity':
      return (
        <svg {...common}>
          <path d="M4 6h16M4 12h16M4 18h10" />
        </svg>
      )
    case 'inbox':
      return (
        <svg {...common}>
          <path d="M4 12h4.2l1.8 3h4l1.8-3H20" />
          <path d="M5.5 5h13L20 12v6.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5V12L5.5 5z" />
        </svg>
      )
    case 'drafts':
      return (
        <svg {...common}>
          <path d="M6 3.5h8l4 4V20.5H6z" />
          <path d="M14 3.5V8h4" />
        </svg>
      )
    case 'gaps':
      return (
        <svg {...common}>
          <path d="M12 3 2.8 20h18.4L12 3z" />
          <path d="M12 9v5M12 17.2h.01" />
        </svg>
      )
    case 'collection':
      return (
        <svg {...common}>
          <path d="M4 7h16M4 12h16M4 17h10" />
        </svg>
      )
    case 'new':
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      )
    case 'design':
      // Overlapping swatch circles — a palette without the painter's kitsch.
      return (
        <svg {...common}>
          <circle cx="9" cy="9" r="5.5" />
          <circle cx="15" cy="13" r="5.5" />
        </svg>
      )
    case 'mcp':
      // Plug / connector — clearer than the old rack glyph at small sizes.
      return (
        <svg {...common}>
          <path d="M9 2v5M15 2v5" />
          <path d="M7 7h10v4a5 5 0 0 1-10 0V7z" />
          <path d="M12 16v6" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
        </svg>
      )
    default:
      return null
  }
}

function NavLabel({
  collapsed,
  children,
}: {
  collapsed: boolean
  children: ReactNode
}) {
  return collapsed ? null : <span className="nav-label-text">{children}</span>
}

/** Accessible name that keeps the visible count: "Favorites, 3 tools". */
function counted(label: string, value: number, noun: string): string {
  return `${label}, ${value} ${value === 1 ? noun : `${noun}s`}`
}

function NavCount({
  collapsed,
  value,
  alwaysShow = false,
  accent = false,
}: {
  collapsed: boolean
  value: number
  alwaysShow?: boolean
  accent?: boolean
}) {
  if (collapsed || (!alwaysShow && value === 0)) return null
  return <span className={`nav-count${accent ? ' is-accent' : ''}`}>{value}</span>
}

export function StudioShell({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation()
  const settingsSearch = pathname === '/settings' ? search : ''
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [pathname, settingsSearch])
  const navigate = useNavigate()
  const { tools, collections, states } = useLibrary()
  const { drafts } = useToolDrafts()
  const { prefs, updatePrefs } = usePrefs()
  const { isDeveloper } = useUiMode()
  const mcpLabel = isDeveloper ? 'MCP Connections' : 'AI Connections'
  // The open-gap count only shows in Developer mode; Simple mode reads nothing.
  const { gaps: openGaps } = useCapabilityGaps({ status: 'open', limit: 200, enabled: isDeveloper, withSuggestions: false })
  const { profiles: designProfiles, saveProfile: saveDesignProfile } = useDesignProfiles()
  const dragRef = useRef<{
    startX: number
    startWidth: number
    currentWidth: number
  } | null>(null)
  const collapsed = prefs.sidebarCollapsed
  const [quickOpen, setQuickOpen] = useState(false)
  useEffect(() => window.shelf?.onQuickOpen(() => setQuickOpen((open) => !open)), [])

  // Electron has no window.prompt — use an in-app dialog instead.
  const [collectionPromptOpen, setCollectionPromptOpen] = useState(false)
  const [designPromptOpen, setDesignPromptOpen] = useState(false)
  // Status line while a dropped folder is being registered/launched.
  // Add-shared-tool sheet (Tool Sharing): opened by the Library page buttons
  // or a shelf://add link; hosted here so it works from every route.
  const [pendingImports, setPendingImports] = useState<{ id: string; name: string; destination: string }[]>([])
  const [addShared, setAddShared] = useState<AddSharedRequest | null>(null)
  const mayReplaceShared = useRef<((next: AddSharedRequest) => Promise<boolean>) | null>(null)
  // Unfinished imports change only when the add sheet closes or the library
  // file changes (an agent finished one), not on every tool update.
  const addSheetOpen = addShared !== null
  const [addSheetUsed, setAddSheetUsed] = useState(false)
  if (addSheetOpen && !addSheetUsed) setAddSheetUsed(true)
  useEffect(() => {
    if (addSheetOpen || !window.shelf?.getPendingImports) return
    let active = true
    const read = () => void window.shelf.getPendingImports().then((items) => { if (active) setPendingImports(items) }).catch(() => {})
    read()
    const off = window.shelf.onExternalDataChange((filename) => { if (filename === 'library.json') read() })
    return () => { active = false; off() }
  }, [addSheetOpen])
  // Highlight the window as a drop target while files are dragged over it.
  // Counter, not boolean: dragenter/dragleave fire per child element.
  const dragDepth = useRef(0)
  const [dragActive, setDragActive] = useState(false)

  const favorites = tools.filter((t) => t.favorite).length
  const running = Object.values(states).filter((s) => s.status === 'running').length
  const errored = tools.filter((t) => states[t.id]?.status === 'error').length
  const recent = tools.filter((t) => t.lastLaunchedAt).length
  const needsYouCount = errored + drafts.length + (isDeveloper ? openGaps.length : 0)

  useEffect(() => {
    if (!window.shelf) return
    const offNav = window.shelf.onNavigate((route) => navigate(route))
    const offHistory = window.shelf.onHistory((direction) => navigate(direction === 'back' ? -1 : 1))
    // Same review and setup consent as a folder dropped on the window.
    const offFolder = window.shelf.onAddFolder((projectPath) => navigate('/tools/new', { state: { projectPath } }))
    return () => {
      offNav()
      offHistory()
      offFolder()
    }
  }, [navigate])

  // Mouse side buttons (3 = back, 4 = forward) reach the page on macOS.
  useEffect(() => {
    const onMouseUp = (event: MouseEvent) => {
      if (event.button !== 3 && event.button !== 4) return
      event.preventDefault()
      navigate(event.button === 3 ? -1 : 1)
    }
    window.addEventListener('mouseup', onMouseUp)
    return () => window.removeEventListener('mouseup', onMouseUp)
  }, [navigate])

  useEffect(() => {
    // A second shelf://add link replaces the open sheet, along with any values
    // typed into it.
    const openShared = async (request: AddSharedRequest) => {
      if (await (mayReplaceShared.current?.(request) ?? true)) setAddShared(request)
    }
    const offLocal = onAddSharedRequest((detail) => void openShared({ ...detail }))
    const offLink = window.shelf?.onAddShared
      ? window.shelf.onAddShared((info) => void openShared({ repo: info.repo }))
      : () => {}
    return () => {
      offLocal()
      offLink()
    }
  }, [])

  function onResizeStart(e: React.MouseEvent) {
    if (collapsed) return
    dragRef.current = {
      startX: e.clientX,
      startWidth: prefs.sidebarWidth,
      currentWidth: prefs.sidebarWidth,
    }
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return
      const next = dragRef.current.startWidth + (ev.clientX - dragRef.current.startX)
      dragRef.current.currentWidth = Math.min(280, Math.max(210, next))
      document.documentElement.style.setProperty(
        '--sidebar-width',
        `${dragRef.current.currentWidth}px`,
      )
    }
    const onUp = () => {
      const width = dragRef.current?.currentWidth
      dragRef.current = null
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      if (width !== undefined) void updatePrefs({ sidebarWidth: width })
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  /** Folder drops use the same review and setup consent as Add tool. */
  async function handleDroppedFolder(file: File) {
    const projectPath = window.shelf?.getPathForFile(file)
    if (projectPath) navigate('/tools/new', { state: { projectPath } })
  }

  async function createDesignProfile(name: string) {
    const saved = await saveDesignProfile({ name: name.trim(), tokens: STARTER_TOKENS })
    setDesignPromptOpen(false)
    navigate(`/design/${saved.id}`)
  }

  return (
    <div
      className={`app-shell${collapsed ? ' is-sidebar-collapsed' : ''}`}
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        dragDepth.current += 1
        setDragActive(true)
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDragActive(false)
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        dragDepth.current = 0
        setDragActive(false)
        // A drop target on the page, such as a profile's assets, took it.
        if (e.defaultPrevented) return
        const file = e.dataTransfer.files[0]
        if (!file) return
        e.preventDefault()
        void handleDroppedFolder(file)
      }}
    >
      <aside className="sidebar" aria-label="Shelf navigation">
        <div className="brand-row">
          {!collapsed ? <ShelfMark /> : null}
          {!collapsed ? (
            <div className="brand-copy">
              <div className="brand-name">Shelf</div>
              <div className="brand-sub">Local tools</div>
            </div>
          ) : null}
          <button
            type="button"
            className="btn btn-quiet btn-sm btn-icon sidebar-toggle"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => void updatePrefs({ sidebarCollapsed: !collapsed })}
          >
            {collapsed ? (
              <ChevronRight size={15} aria-hidden />
            ) : (
              <ChevronLeft size={15} aria-hidden />
            )}
          </button>
        </div>

        <button
          type="button"
          className="nav-item quick-open-trigger"
          aria-label="Quick Open"
          aria-haspopup="dialog"
          aria-keyshortcuts="Meta+K"
          title="Quick Open (⌘K)"
          onClick={() => setQuickOpen(true)}
        >
          <Command size={16} aria-hidden />
          <NavLabel collapsed={collapsed}>Quick Open</NavLabel>
          {!collapsed && <kbd aria-hidden>⌘K</kbd>}
        </button>

        <nav className="nav" aria-label="Primary">
          {!collapsed ? <p className="nav-label">Library</p> : null}
          <NavLink
            to="/"
            end
            className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
            title="All tools"
            aria-label={counted('All tools', tools.length, 'tool')}
          >
            <NavIcon name="all" />
            <NavLabel collapsed={collapsed}>All tools</NavLabel>
            <NavCount collapsed={collapsed} value={tools.length} alwaysShow />
          </NavLink>
          <NavLink
            to="/favorites"
            className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
            title="Favorites"
            aria-label={counted('Favorites', favorites, 'tool')}
          >
            <NavIcon name="favorites" />
            <NavLabel collapsed={collapsed}>Favorites</NavLabel>
            <NavCount collapsed={collapsed} value={favorites} />
          </NavLink>
          <NavLink
            to="/running"
            className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
            title="Running"
            aria-label={counted('Running', running, 'tool')}
          >
            <NavIcon name="running" />
            <NavLabel collapsed={collapsed}>Running</NavLabel>
            <NavCount collapsed={collapsed} value={running} />
          </NavLink>
          {isDeveloper ? (
            <NavLink
              to="/recent"
              className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
              title="Recent"
              aria-label={counted('Recent', recent, 'tool')}
            >
              <NavIcon name="recent" />
              <NavLabel collapsed={collapsed}>Recent</NavLabel>
              <NavCount collapsed={collapsed} value={recent} />
            </NavLink>
          ) : null}
          <NavLink
            to="/needs-you"
            className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
            title="Needs you"
            aria-label={counted('Needs you', needsYouCount, 'item')}
          >
            <NavIcon name="inbox" />
            <NavLabel collapsed={collapsed}>Needs you</NavLabel>
            <NavCount collapsed={collapsed} value={needsYouCount} accent />
          </NavLink>
          {isDeveloper ? (
            <NavLink
              to="/activity"
              className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
              title="Activity"
              aria-label="Activity"
            >
              <NavIcon name="activity" />
              <NavLabel collapsed={collapsed}>Activity</NavLabel>
            </NavLink>
          ) : null}
          {isDeveloper && drafts.length > 0 ? (
            <NavLink
              to="/drafts"
              className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
              title="Waiting for you"
              aria-label={counted('Waiting for you', drafts.length, 'draft')}
            >
              <NavIcon name="drafts" />
              <NavLabel collapsed={collapsed}>Waiting</NavLabel>
              <NavCount collapsed={collapsed} value={drafts.length} accent />
            </NavLink>
          ) : null}
          {isDeveloper ? (
            <NavLink
              to="/gaps"
              className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
              title="Capability gaps"
              aria-label={counted('Capability gaps', openGaps.length, 'open gap')}
            >
              <NavIcon name="gaps" />
              <NavLabel collapsed={collapsed}>Capability gaps</NavLabel>
              <NavCount collapsed={collapsed} value={openGaps.length} />
            </NavLink>
          ) : null}

          {!collapsed ? <p className="nav-label">Collections</p> : <div className="nav-divider" />}
          {collections.map((c) => (
            <NavLink
              key={c.id}
              to={`/collections/${c.id}`}
              className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
              title={c.name}
              aria-label={counted(c.name, c.toolIds.length, 'tool')}
            >
              <NavIcon name="collection" />
              <NavLabel collapsed={collapsed}>{c.name}</NavLabel>
              <NavCount collapsed={collapsed} value={c.toolIds.length} />
            </NavLink>
          ))}
          <button
            type="button"
            className="nav-item"
            onClick={() => setCollectionPromptOpen(true)}
            title="New collection"
            aria-label="New collection"
          >
            <NavIcon name="new" />
            <NavLabel collapsed={collapsed}>New collection</NavLabel>
          </button>

          {/* Design: brand profiles — headline feature, visible in both modes. */}
          {!collapsed ? <p className="nav-label">Design</p> : <div className="nav-divider" />}
          <NavLink
            to="/design"
            className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
            title="Design profiles"
            aria-label={counted('Design profiles', designProfiles.length, 'profile')}
          >
            <NavIcon name="design" />
            <NavLabel collapsed={collapsed}>Profiles</NavLabel>
            <NavCount collapsed={collapsed} value={designProfiles.length} />
          </NavLink>

          {/* Team: catalogs are a source of tools, so this sits with Library
              and Design rather than under System. Visible in both ui modes —
              sharing was never developer-only. */}
          {!collapsed ? <p className="nav-label">Team</p> : <div className="nav-divider" />}
          <NavLink
            to="/team"
            className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
            title="Team Tools"
            aria-label="Team Tools"
          >
            <NavIcon name="team" />
            <NavLabel collapsed={collapsed}>Team Tools</NavLabel>
          </NavLink>

        </nav>
        <div className="sidebar-foot">
          <SidebarUpdate collapsed={collapsed} />
          <nav aria-label="System" className="sidebar-system">
            <NavLink
              to="/mcp"
              className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
              title={mcpLabel}
              aria-label={mcpLabel}
            >
              <NavIcon name="mcp" />
              <NavLabel collapsed={collapsed}>{mcpLabel}</NavLabel>
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
              title="Settings"
              aria-label="Settings"
            >
              <NavIcon name="settings" />
              <NavLabel collapsed={collapsed}>Settings</NavLabel>
            </NavLink>
          </nav>
        </div>
      </aside>

      {!collapsed ? (
        <div
          className="sidebar-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          onMouseDown={onResizeStart}
        />
      ) : (
        <div className="sidebar-resizer is-disabled" aria-hidden />
      )}

      <main className="content">
        <div className="content-inner">
      {pendingImports.map((item) => <div key={item.id} className="warning-card" role="status">
        Import unfinished: {item.name}. Files are preserved at {item.destination}.
        <button type="button" className="btn" onClick={() => setAddShared({ resumeStageId: item.id })}>Resume import</button>
      </div>)}
        <VerificationActivity />
        {children}
        </div>
      </main>

      {dragActive ? (
        <div className="drop-overlay" aria-hidden>
          <div className="drop-overlay-label">
            Drop a project folder to add it
          </div>
        </div>
      ) : null}


      {/* Global ⌘K palette — mounted once so it works from every route. */}
      <QuickOpen
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        onRequestNewCollection={() => setCollectionPromptOpen(true)}
        onRequestNewDesignProfile={() => setDesignPromptOpen(true)}
      />

      {addSheetUsed ? (
        <Suspense fallback={null}>
          <AddSharedToolDialog
            resumeStageId={addShared?.resumeStageId}
            open={addShared !== null}
            initialRepo={addShared?.repo}
            initialBundlePath={addShared?.bundlePath}
            autoFetch={addShared?.autoFetch}
            mayReplace={mayReplaceShared}
            onClose={() => setAddShared(null)}
          />
        </Suspense>
      ) : null}

      {collectionPromptOpen && (
        <CollectionEditor onClose={() => setCollectionPromptOpen(false)} onSaved={saved => {
          setCollectionPromptOpen(false)
          navigate(`/collections/${encodeURIComponent(saved.id)}`)
        }} />
      )}
      <NamePromptDialog
        open={designPromptOpen}
        title="New design profile"
        label="Profile name"
        placeholder="e.g. Acme Studio"
        confirmLabel="Create"
        onCancel={() => setDesignPromptOpen(false)}
        onConfirm={createDesignProfile}
      />
    </div>
  )
}

/** Shared header action used on library empty/list states. */
export function AddToolButton({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      className={`btn btn-primary${compact ? ' btn-icon' : ''}`}
      to="/tools/new"
      aria-label="Add tool"
      title="Add tool"
    >
      <Plus size={16} aria-hidden />
      {!compact && 'Add tool'}
    </Link>
  )
}
