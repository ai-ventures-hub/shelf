import { ArrowRight, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLibrary } from '../../hooks/useLibrary'
import { useToolAccess, usesGateway } from '../../hooks/useToolAccess'
import { SettingSwitch } from '../SettingSwitch'
import { ToolIcon } from '../ToolIcon'

export function AgentAccessPanel() {
  const { tools, loading, loadFailed, refresh } = useLibrary()
  const { enabled, blocked, disabled, setAllowed, loading: readingPrefs, error, refresh: refreshPrefs } = useToolAccess()
  const eligible = tools.flatMap((tool) => {
    const interfaces = tool.agentAccess.filter(usesGateway)
    if (!interfaces.length) return []
    const kinds = new Set(interfaces.map((entry) => entry.kind === 'mcp' ? 'MCP' : 'HTTP API'))
    const setup = interfaces.every((entry) => entry.setupRequired)
    return [{ tool, hint: [...kinds].join(' · ') + (setup ? ' · Setup required' : '') }]
  }).sort((a, b) => a.tool.name.localeCompare(b.tool.name))

  return (
    <section className="panel agent-permissions" aria-labelledby="tool-access">
      <div className="panel-header">
        <h2 className="panel-title" id="tool-access"><ShieldCheck size={17} aria-hidden /> Tool access</h2>
        {!readingPrefs && !error && (
          <Link className="detail-link" to="/settings?section=general">Settings <ArrowRight size={14} aria-hidden /></Link>
        )}
      </div>
      <div className="panel-body">
        {error ? (
          <div role="alert">{error} <button className="btn btn-sm" onClick={() => void refreshPrefs()}>Retry preferences</button></div>
        ) : loading || readingPrefs ? <p role="status">Loading access settings…</p> : loadFailed ? (
          <div role="alert">Could not load tools. <button className="btn btn-sm" onClick={() => void refresh()}>Retry</button></div>
        ) : (
          <>
            {enabled ? (
              <p>Choose which tools agents can call through Shelf. Changes take effect immediately.</p>
            ) : (
              <p className="notice">Calls through Shelf are off in Settings. Your per-tool choices are saved.</p>
            )}
            {eligible.length ? (
              <div className="settings-rows">
                {eligible.map(({ tool, hint }) => (
                  <SettingSwitch key={tool.id} label={tool.name} hint={hint}
                    icon={<ToolIcon name={tool.name} iconPath={tool.iconPath} iconLucide={tool.iconLucide}
                      iconColor={tool.iconColor} iconBackground={tool.iconBackground} />}
                    checked={!blocked.includes(tool.id)} disabled={disabled}
                    onChange={(allowed) => void setAllowed(tool.id, allowed)} />
                ))}
              </div>
            ) : (
              <p className="notice">No tools have an MCP server or HTTP API yet. Edit a tool and open Agent access to add one.</p>
            )}
            <p className="field-hint">These settings apply to MCP and local HTTP calls. Agents can still launch tools and run CLI commands separately.</p>
          </>
        )}
      </div>
    </section>
  )
}
