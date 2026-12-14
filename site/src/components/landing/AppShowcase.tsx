'use client'

import { track } from '@/lib/analytics'
import { useState } from 'react'
import Image from 'next/image'
import { ShelfMark } from '@/components/ShelfMark'
import { ShelfArt } from './ShelfArt'
import { ToolIcon } from './ToolIcon'
import {
  APP_TABS,
  APP_TAB_NOTES,
  LIB_CARDS,
  MCP_CLIENTS,
  MEMORY_FIELDS,
  NEEDS_GROUPS,
  SIDE_LIBRARY,
  VERIFY_CHECKS,
  type AppTabId,
} from '@/lib/landing-demos'

/** Sidebar LIBRARY row highlighted per tab; mcp lights the SYSTEM row. */
const SIDE_ACTIVE: Partial<Record<AppTabId, string>> = {
  library: 'All tools',
  needs: 'Needs you',
  // Memory lives on a tool's own page, so the library row stays lit.
  memory: 'All tools',
}

/**
 * Connector geometry for the MCP diagram, in a 0–100 box stretched over the
 * client column. Start points are the four client-card centers (60px cards,
 * 14px gaps); every line lands on the shelf node, which sits mid-height.
 */
const MCP_LINE_Y = [10.6, 36.9, 63.1, 89.4] as const
const MCP_LINE_END = [44, 48, 52, 56] as const

export function AppShowcase() {
  const [tab, setTab] = useState<AppTabId>('library')
  const sideActive = SIDE_ACTIVE[tab]
  function selectTab(id: AppTabId) {
    if (id === 'mcp' && tab !== id) track('integration_interest', { source: 'app_tour' })
    setTab(id)
  }
  const mcpActive = tab === 'mcp'

  return (
    <section id="app" className="section" data-well aria-labelledby="app-heading">
      <div className="section-inner showcase-inner">
        <p className="eyebrow">The app</p>
        <h2 id="app-heading" className="sec-h2">
          Explore your library.
        </h2>
        <p className="sec-lead">
          Check what’s running, review requests, and give an agent the context to pick up where you left off.
        </p>
        <div className="showcase-tabs" role="tablist" aria-label="App views">
          {APP_TABS.map((t, index) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`view-${t.id}`}
              aria-controls="app-view"
              tabIndex={tab === t.id ? 0 : -1}
              onKeyDown={(event) => {
                const count = APP_TABS.length
                let next: number
                switch (event.key) {
                  case 'ArrowLeft': next = (index + count - 1) % count; break
                  case 'ArrowRight': next = (index + 1) % count; break
                  case 'Home': next = 0; break
                  case 'End': next = count - 1; break
                  default: return
                }
                event.preventDefault()
                const id = APP_TABS[next].id
                selectTab(id)
                document.getElementById(`view-${id}`)?.focus()
              }}
              aria-selected={tab === t.id}
              className="showcase-tab"
              onClick={() => selectTab(t.id)}
            >
              <ShelfArt name={t.id} />
              {t.label}
            </button>
          ))}
        </div>
        <div className="mock-window mock-window--app" id="app-view" role="tabpanel"
          aria-labelledby={`view-${tab}`} tabIndex={0}>
          <div className="showcase-titlebar">
            <span className="traffic" aria-hidden>
              <span />
              <span />
              <span />
            </span>
            <span className="showcase-titlebar-label">Shelf</span>
          </div>
          <div className="showcase-body">
            <div className="showcase-side" aria-hidden>
              <div className="showcase-side-brand">
                <ShelfMark className="brand-mark" />
                <span>
                  <strong>Shelf</strong>
                  <small>Local tools</small>
                </span>
              </div>
              <div className="showcase-side-label">LIBRARY</div>
              {SIDE_LIBRARY.map((row) => (
                <div
                  key={row.name}
                  className="showcase-side-row"
                  data-active={row.name === sideActive ? 'true' : 'false'}
                >
                  <span>{row.name}</span>
                  <span className="n">{row.n}</span>
                </div>
              ))}
              <div className="showcase-side-label">COLLECTIONS</div>
              <div className="showcase-side-row">
                <span>Client Sites</span>
                <span className="n">3</span>
              </div>
              <div className="showcase-side-row">
                <span>Media Studio</span>
                <span className="n">2</span>
              </div>
              <div className="showcase-side-row" data-quiet="true">
                <span>+ New collection</span>
              </div>
              <div className="showcase-side-label">DESIGN</div>
              <div className="showcase-side-row">
                <span>Profiles</span>
                <span className="n">3</span>
              </div>
              <div className="showcase-side-label">SYSTEM</div>
              <div
                className="showcase-side-row"
                data-active={mcpActive ? 'true' : 'false'}
              >
                <span>MCP Connections</span>
              </div>
              <div className="showcase-side-row">
                <span>Settings</span>
              </div>
            </div>
            <div className="showcase-pane">
              {tab === 'mcp' && (
                <div className="showcase-panel" key="mcp">
                  <h3>MCP Connections</h3>
                  <p className="showcase-panel-sub">
                    One library, every agent. One-click config, and your
                    other servers stay untouched.
                  </p>
                  <div className="mcp-diagram">
                    <div className="mcp-clients">
                      {MCP_CLIENTS.map((client) => (
                        <div className="mcp-client" key={client.id}>
                          <span className="logo-tile">
                            <Image src={client.logo} alt="" width={20} height={20} />
                          </span>
                          <span className="mcp-client-id">
                            <span className="mcp-client-name">{client.name}</span>
                            <span className="mcp-client-status">Connected</span>
                          </span>
                          <span className="mcp-client-dot" />
                        </div>
                      ))}
                    </div>
                    <svg
                      className="mcp-wires"
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      aria-hidden
                    >
                      {MCP_LINE_Y.map((y, i) => {
                        const d = `M0 ${y} C 55 ${y}, 45 ${MCP_LINE_END[i]}, 100 ${MCP_LINE_END[i]}`
                        return (
                          <g key={y}>
                            <path className="mcp-wire" d={d} />
                            <path
                              className="mcp-wire-pulse"
                              d={d}
                              pathLength={100}
                              style={{ '--dot-delay': `${i * 0.7}s` } as React.CSSProperties}
                            />
                          </g>
                        )
                      })}
                    </svg>
                    <div className="mcp-node">
                      <div className="mcp-node-head">
                        <ShelfMark className="brand-mark" />
                        <span>
                          <span className="mcp-node-name">The shelf</span>
                          <span className="mcp-node-sub">Local · {LIB_CARDS.length} tools</span>
                        </span>
                      </div>
                      <div className="mcp-node-path">
                        ~/Library/Application Support/
                        <br />
                        Shelf/library.json
                      </div>
                    </div>
                  </div>
                  <p className="mcp-verbs">
                    list · register · launch · stop · logs · discover. The
                    same verbs your desktop app uses.
                  </p>
                </div>
              )}
              {tab === 'library' && (
                <div className="showcase-panel" key="library">
                  <h3>Library</h3>
                  <p className="showcase-panel-sub">
                    Four of your tools, one running. Launch, stop, or open
                    any of them from here.
                  </p>
                  <div className="lib-grid">
                    {LIB_CARDS.map((card) => (
                      <div className="lib-card" key={card.name} data-edge={card.edge}>
                        <div className="lib-card-row">
                          <ToolIcon name={card.icon} />
                          <span className="lib-card-id">
                            <span className="lib-card-name">{card.name}</span>
                            <span className="lib-card-cmd">{card.cmd}</span>
                          </span>
                          <span className="pill" data-tone={card.tone}>
                            {card.pill}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {tab === 'needs' && (
                <div className="showcase-panel" key="needs">
                  <h3>Needs you</h3>
                  <p className="showcase-panel-sub">
                    Broken tools, tools an agent asked to add, and jobs no
                    tool can do yet. Nothing joins your library until you
                    accept it.
                  </p>
                  <div className="needs-groups">
                    {NEEDS_GROUPS.map((group) => (
                      <div className="needs-group" key={group.title}>
                        <div className="needs-group-title">{group.title}</div>
                        <div className="needs-row" data-tone={group.tone}>
                          <span className="needs-row-id">
                            <span className="needs-row-name">{group.name}</span>
                            <span className="needs-row-line">{group.line}</span>
                          </span>
                          <span className="needs-row-actions">
                            <span className="mock-btn mock-btn--primary">{group.primary}</span>
                            {group.secondary && (
                              <span className="mock-btn">{group.secondary}</span>
                            )}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {tab === 'memory' && (
                <div className="showcase-panel" key="memory">
                  <h3>Image Prepper · Memory &amp; handoff</h3>
                  <p className="showcase-panel-sub">
                    Save what the project is for. Run its checks. Hand an
                    agent a brief you have read first.
                  </p>
                  <div className="memory-grid">
                    <dl className="reg-fields memory-fields">
                      {MEMORY_FIELDS.map((field) => (
                        <div className="reg-field" key={field.label}>
                          <dt>{field.label}</dt>
                          <dd>{field.value}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="memory-side">
                      <div className="memory-box">
                        <div className="memory-box-title">Verification</div>
                        <div className="memory-checks">
                          {VERIFY_CHECKS.map((check) => (
                            <span className="pill" data-tone="success" data-fill="" key={check}>
                              ✓ {check}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="memory-box">
                        <div className="memory-box-title">Agent handoff</div>
                        <div className="memory-ask">What should the agent work on?</div>
                        <div className="memory-ask-value">
                          Investigate the HEIC timeout and propose a fix.
                        </div>
                        <div className="reg-actions">
                          <span className="mock-btn mock-btn--primary">Prepare handoff</span>
                          <span className="memory-evidence">with run evidence</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <p className="showcase-note" aria-live="polite">
          {APP_TAB_NOTES[tab]}
        </p>
      </div>
    </section>
  )
}
