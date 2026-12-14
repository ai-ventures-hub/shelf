import { usePrefs } from '../../hooks/usePrefs'
import { clientLogoUrl } from '../../lib/clientLogos'
import type { McpClientSnapshot } from '../../lib/mcpConnectionStatus'
import { OverflowMenu, type OverflowMenuItem } from '../OverflowMenu'

export interface ClientConnectionRowProps {
  client: McpClientSnapshot
  disabled: boolean
  onPrimary: () => void
  menuItems: OverflowMenuItem[]
}

/** Compact one-row client card: mark, status, one primary action, ⋯ menu. */
export function ClientConnectionRow({
  client,
  disabled,
  onPrimary,
  menuItems,
}: ClientConnectionRowProps) {
  const { resolvedTheme } = usePrefs()
  const logo = clientLogoUrl(client.kind, resolvedTheme)
  return (
    <article className="mcp-client-row" data-state={client.state} aria-label={client.name}>
      <div className="mcp-client-mark" aria-hidden>
        {logo ? <img className="mcp-client-logo" src={logo} alt="" /> : client.mark}
      </div>
      <div className="mcp-client-copy">
        <h3 className="mcp-client-name">{client.name}</h3>
        <p className="mcp-client-detail">{client.detail}</p>
      </div>
      <span className="status-pill" data-tone={client.tone}>{client.badge}</span>
      <div className="mcp-client-actions">
        {client.primaryLabel && client.primaryKind ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={disabled}
            aria-label={`${client.primaryLabel} · ${client.name}`}
            onClick={onPrimary}
          >
            {client.primaryLabel}
          </button>
        ) : null}
        <OverflowMenu items={menuItems} label={`${client.name} actions`} />
      </div>
    </article>
  )
}
