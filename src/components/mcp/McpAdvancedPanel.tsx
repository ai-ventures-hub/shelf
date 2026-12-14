import { ChevronDown, SquareTerminal } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { McpClientKind } from '../../lib/mcpConnectionStatus'
import {
  CLIENTS,
  SHELF_URL_EXAMPLES,
  type ClientId,
} from '../../lib/mcpClientGuides'

const ADVANCED_KEY = 'shelf.mcp.advancedOpen'

export function McpAdvancedPanel({
  serverPath,
  configPaths,
}: {
  serverPath: string
  configPaths: Partial<Record<McpClientKind, string>>
}) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(ADVANCED_KEY) === '1'
    } catch {
      return false
    }
  })
  const [guideId, setGuideId] = useState<ClientId>('claude')
  const [copied, setCopied] = useState<string | null>(null)

  const guide = useMemo(
    () => CLIENTS.find((c) => c.id === guideId) || CLIENTS[0],
    [guideId],
  )

  function toggle() {
    setOpen((prev) => {
      const next = !prev
      try {
        localStorage.setItem(ADVANCED_KEY, next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(label)
      window.setTimeout(() => setCopied(null), 1600)
    } catch {
      setCopied('failed')
    }
  }

  return (
    <section className="panel">
      <button
        type="button"
        className="mcp-advanced-toggle"
        aria-expanded={open}
        onClick={toggle}
      >
        <SquareTerminal size={17} aria-hidden /> Advanced setup
        <ChevronDown size={16} className="mcp-advanced-chevron" aria-hidden />
      </button>

      {open ? (
        <div className="mcp-advanced-body stack">
          <div>
            <h3 className="mcp-advanced-heading">MCP server path</h3>
            <pre className="code-block">{serverPath || 'Server path unavailable. Refresh status to try again.'}</pre>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              disabled={!serverPath}
              onClick={() => void copy('path', serverPath)}
            >
              {copied === 'path' ? 'Copied' : 'Copy path'}
            </button>
          </div>

          <div>
            <h3 className="mcp-advanced-heading">Config file locations</h3>
            <ul className="mcp-advanced-list">
              {configPaths.claude ? (
                <li>
                  <strong>Claude</strong> — <code>{configPaths.claude}</code>
                </li>
              ) : null}
              {configPaths['claude-code'] && (
                <li><strong>Claude Code</strong> — <code>{configPaths['claude-code']}</code></li>
              )}
              {configPaths.cursor ? (
                <li>
                  <strong>Cursor</strong> — <code>{configPaths.cursor}</code>
                </li>
              ) : null}
              {configPaths.codex ? (
                <li>
                  <strong>Codex</strong> — <code>{configPaths.codex}</code>
                </li>
              ) : null}
            </ul>
          </div>

          <div>
            <h3 className="mcp-advanced-heading">
              <code>shelf://</code> deep links
            </h3>
            <ul className="mcp-advanced-list">
              {SHELF_URL_EXAMPLES.map((row) => (
                <li key={row.url}>
                  <code>{row.url}</code>
                  <span className="shelf-url-hint"> — {row.hint}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={() =>
                void copy(
                  'urls',
                  SHELF_URL_EXAMPLES.map((r) => r.url).join('\n'),
                )
              }
            >
              {copied === 'urls' ? 'Copied' : 'Copy examples'}
            </button>
          </div>

          <div>
            <h3 className="mcp-advanced-heading">Manual client setup</h3>
            <div className="mcp-advanced-guides">
              <div className="mcp-advanced-guide-tabs" role="group" aria-label="Clients">
                {CLIENTS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={guideId === c.id}
                    className={`mcp-guide-tab${guideId === c.id ? ' is-active' : ''}`}
                    onClick={() => { setGuideId(c.id); setCopied(null) }}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
              <ol className="mcp-steps">
                {guide.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <div className="field-label">{guide.configLabel}</div>
              <pre className="code-block">{serverPath ? guide.config(serverPath) : 'Server path unavailable.'}</pre>
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                disabled={!serverPath}
                onClick={() => void copy('config', guide.config(serverPath))}
              >
                {copied === 'config' ? 'Copied' : 'Copy config'}
              </button>
            </div>
          </div>

          <div>
            <h3 className="mcp-advanced-heading">Available MCP tools</h3>
            <ul className="mcp-advanced-list">
              <li>
                <code>shelf_list_tools</code> — library overview + status
              </li>
              <li>
                <code>shelf_find_capability</code> / <code>shelf_check_tool_readiness</code> — task matching &amp; declared access
              </li>
              <li>
                <code>shelf_record_capability_gap</code> / <code>shelf_list_capability_gaps</code> — unmet-needs inbox
              </li>
              <li>
                <code>shelf_upsert_tool</code> / <code>shelf_launch_tool</code> — register &amp; run
              </li>
              <li>
                <code>shelf_get_status</code> / <code>shelf_get_logs</code> — inspect runs
              </li>
              <li>
                <code>shelf_list_receipts</code> — launch history
              </li>
              <li>
                <code>shelf_get_design_md</code> — project DESIGN.md bridge
              </li>
            </ul>
          </div>

          {copied === 'failed' ? (
            <div className="warning-card" role="alert">
              Clipboard copy failed. Select the text and copy manually.
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
