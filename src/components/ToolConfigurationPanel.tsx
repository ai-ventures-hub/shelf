import { Pencil, RefreshCw, Settings2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { resolveDesignProfile } from '../../shared/design-resolve'
import { useDesignProfiles } from '../hooks/useDesignProfiles'
import { useLibrary } from '../hooks/useLibrary'
import { useUiMode } from '../hooks/useUiMode'
import { formatRelativeTime } from '../lib/relativeTime'
import type { DesignMdResult, Tool } from '../types'

export function ToolConfigurationPanel({
  tool, designMd, busy, onReveal, onUpdates,
}: {
  tool: Tool
  designMd: DesignMdResult | null
  busy: boolean
  onReveal: (path: string) => void
  onUpdates: () => void
}) {
  const { collections, states } = useLibrary()
  const { profiles } = useDesignProfiles()
  const { isDeveloper } = useUiMode()
  const design = resolveDesignProfile(profiles, collections, { toolId: tool.id })
  const designPath = designMd?.found ? designMd.path : undefined
  const source = tool.source
  const runtimePort = states[tool.id]?.port
  return (
    <section className="panel" aria-labelledby="configuration-title">
      <div className="panel-header">
        <h2 className="panel-title" id="configuration-title"><Settings2 size={16} aria-hidden /> Configuration</h2>
        <Link className="btn btn-quiet btn-sm" to={`/tools/${tool.id}/edit`}><Pencil size={13} aria-hidden /> Edit tool</Link>
      </div>
      <dl className="panel-body tool-config">
        <div><dt>Launch command</dt><dd><code>{tool.launchCommand}</code></dd></div>
        {tool.stopCommand && <div><dt>Stop command</dt><dd><code>{tool.stopCommand}</code></dd></div>}
        {tool.url && <div><dt>Local URL</dt><dd><code>{tool.url}</code></dd></div>}
        {tool.projectPath && <div><dt>Project folder</dt><dd><code>{tool.projectPath}</code></dd></div>}
        {runtimePort != null && tool.port != null && runtimePort !== tool.port && <div><dt>Configured port</dt><dd>{tool.port}</dd></div>}
        <div>
          <dt>Design profile</dt>
          <dd>
            {design.profile ? <>
              <Link to={`/design/${design.profile.id}`}>{design.profile.name}</Link>
              <span className="muted"> · {design.via === 'default' ? 'Shelf default' :
                `Inherited from ${collections.find((item) => item.id === design.collectionId)?.name || 'collection'}`}</span>
            </> : <Link to="/design">Choose a design profile</Link>}
          </dd>
        </div>
        {(isDeveloper || designPath) && <div>
          <dt>Design system</dt>
          <dd>{designPath ? <>
            <code>{designPath}</code>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => onReveal(designPath)}>Reveal DESIGN.md</button>
          </> : 'No DESIGN.md found'}</dd>
        </div>}
        {source && <div>
          <dt>Shared from</dt>
          <dd>
            {source.kind === 'git' ? <code>{source.repo}</code> : 'A bundle (.zip)'}
            <p className="muted">
              Added {formatRelativeTime(source.addedAt)}
              {source.updatedAt && ` · updated ${formatRelativeTime(source.updatedAt)}`}
              {source.ref && ` · ${source.ref.slice(0, 10)}`}
            </p>
            {source.kind === 'git' && (
              <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={onUpdates}>
                Check for updates
              </button>
            )}
          </dd>
        </div>}
        {(tool.autoRestart || tool.tags.length > 0) && <div>
          <dt>Properties</dt>
          <dd className="tool-properties">
            {tool.autoRestart && <span className="tag-chip" title="Automatically retries up to 3 times if it crashes">
              <RefreshCw size={12} aria-hidden /> Auto-heal
            </span>}
            {tool.tags.map((tag) => <span key={tag} className="tag-chip">{tag}</span>)}
          </dd>
        </div>}
        {(tool.notes || isDeveloper) && <div>
          <dt>Notes</dt>
          <dd className="tool-notes">{tool.notes || 'No operating notes yet.'}</dd>
        </div>}
      </dl>
    </section>
  )
}
