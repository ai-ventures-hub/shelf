import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { Bot, ChevronDown, FileText, Palette, Plus, Variable } from 'lucide-react'
import { previewBlocker as remotePreviewBlocker } from '../../shared/companion-preview-policy'
import { parseEnvText } from '../lib/toolForm'
import { useToolAccess, usesGateway } from '../hooks/useToolAccess'
import { ColorField } from './ColorField'
import { LucideIconPicker } from './LucideIconPicker'
import type { AgentAccess, AgentAccessKind, Tool, UiPrefs } from '../types'

export interface ToolFormAdvancedProps {
  focusEnv: boolean
  showAgents: boolean
  form: Tool
  prefs: UiPrefs
  tagsText: string
  capabilitiesText: string
  envText: string
  setTagsText: (value: string) => void
  setCapabilitiesText: (value: string) => void
  setEnvText: (value: string) => void
  update: <K extends keyof Tool>(key: K, value: Tool[K]) => void
  setForm: Dispatch<SetStateAction<Tool>>
}

export function LaunchOptions({ form, update, prefs, open, onToggle }:
  Pick<ToolFormAdvancedProps, 'form' | 'update' | 'prefs'> & { open: boolean; onToggle: () => void }
) {
  return (
    <div className="form-advanced">
      <button type="button" className="form-advanced-toggle" aria-expanded={open} onClick={onToggle}>
        More launch options <ChevronDown size={16} aria-hidden />
      </button>
      {open && <div className="stack">
        <div className="field">
          <label className="field-label" htmlFor="stopCommand">
            Stop command
          </label>
          <input
            id="stopCommand"
            className="field-input mono"
            value={form.stopCommand || ''}
            onChange={(e) => update('stopCommand', e.target.value)}
            placeholder="docker compose down"
          />
        </div>
        <div className="field">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={Boolean(form.autoRestart)}
              onChange={(e) => update('autoRestart', e.target.checked)}
            />
            Auto-restart if it crashes unexpectedly
          </label>
          <p className="field-hint">
            Shelf tries up to three times. It stops retrying if you click Stop or a dependency is missing.
          </p>
        </div>
        {prefs.companionEnabled || form.remotePreview ? <div className="field">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={Boolean(form.remotePreview)}
              disabled={Boolean(remotePreviewBlocker(form))}
              onChange={(e) => update('remotePreview', e.target.checked)}
            />
            Allow remote preview from paired phones
          </label>
          <p className="field-hint">
            {remotePreviewBlocker(form) ||
              'While this tool runs, Shelf opens its port to phones paired in Settings → Companion, on the Companion address only (Tailscale or the chosen network). A phone still needs a grant from the Companion to get in. A tool that already listens on every interface is reachable on your network regardless.'}
          </p>
        </div> : null}
      </div>}
    </div>
  )
}

export function ToolFormAdvanced({
  focusEnv,
  showAgents,
  form,
  prefs,
  tagsText,
  capabilitiesText,
  envText,
  setTagsText,
  setCapabilitiesText,
  setEnvText,
  update,
  setForm,
}: ToolFormAdvancedProps) {
  const { blocked, disabled, setAllowed, error, refresh, enabled } = useToolAccess()
  const gatewayBlocked = blocked.includes(form.id)
  function addAccess(kind: AgentAccessKind) {
    const access: AgentAccess = {
      id: crypto.randomUUID(),
      kind,
      entrypoint: '',
      transport: kind === 'mcp' ? 'stdio' : undefined,
      setupRequired: true,
    }
    setForm((prev) => ({ ...prev, agentAccess: [...prev.agentAccess, access] }))
  }

  function updateAccess(id: string, patch: Partial<AgentAccess>) {
    setForm((prev) => ({
      ...prev,
      agentAccess: prev.agentAccess.map((access) =>
        access.id === id ? { ...access, ...patch } : access,
      ),
    }))
  }

  function removeAccess(id: string) {
    setForm((prev) => ({
      ...prev,
      agentAccess: prev.agentAccess.filter((access) => access.id !== id),
    }))
  }

  const envField = useRef<HTMLTextAreaElement>(null)
  const variableCount = Object.keys(parseEnvText(envText).env || {}).length
  const capabilityCount = capabilitiesText.split('\n').filter((line) => line.trim()).length
  useEffect(() => {
    if (!focusEnv) return
    const field = envField.current
    if (!field) return
    field.focus({ preventScroll: true })
    field.scrollIntoView({ block: 'center' })
  }, [focusEnv])

  return (
    <div className="stack">
      <section className="panel tool-appearance">
        <div className="panel-header">
          <h2 className="panel-title"><Palette size={16} aria-hidden /> Library appearance</h2>
        </div>
        <div className="panel-body stack">
          <div className="field">
            <span className="field-label" id="icon-lucide-label">
              Icon
            </span>
            <LucideIconPicker
              value={form.iconLucide}
              iconColor={form.iconColor || prefs.defaultIconColor}
              iconBackground={form.iconBackground || prefs.defaultIconBackground}
              onChange={(name) => {
                // Lucide marks take precedence over a custom file path.
                setForm((prev) => ({
                  ...prev,
                  iconLucide: name,
                  iconPath: name ? undefined : prev.iconPath,
                  iconColor: prev.iconColor || prefs.defaultIconColor,
                  iconBackground: prev.iconBackground || prefs.defaultIconBackground,
                }))
              }}
            />
          </div>
          <div className="tool-colors">
            <ColorField
              id="iconBackground"
              label="Background"
              value={form.iconBackground || prefs.defaultIconBackground}
              onChange={(hex) => update('iconBackground', hex)}
            />
            <ColorField
              id="iconColor"
              label="Icon color"
              value={form.iconColor || prefs.defaultIconColor}
              onChange={(hex) => update('iconColor', hex)}
            />
          </div>
          <details className="custom-icon" open={Boolean(form.iconPath)}>
            <summary>Custom image <ChevronDown size={14} aria-hidden /></summary>
            <div className="field">
              <label className="field-label" htmlFor="icon">
                Image path
              </label>
              <div className="path-row">
                <input
                  id="icon"
                  className="field-input"
                  value={form.iconPath || ''}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      iconPath: e.target.value,
                      // File icons replace Lucide when a path is chosen.
                      iconLucide: e.target.value.trim() ? undefined : prev.iconLucide,
                    }))
                  }
                  placeholder="Optional local image path"
                />
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => {
                    void window.shelf.pickIcon().then((path) => {
                      if (!path) return
                      setForm((prev) => ({
                        ...prev,
                        iconPath: path,
                        iconLucide: undefined,
                      }))
                    })
                  }}
                >
                  Choose…
                </button>
              </div>
              <p className="field-hint">
                Choosing an image replaces the selected icon.
              </p>
            </div>
          </details>
          <div className="field">
            <label className="field-label" htmlFor="tags">
              Tags
            </label>
            <input
              id="tags"
              className="field-input"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Images, Client projects"
              aria-describedby="tags-hint"
            />
            <p className="field-hint" id="tags-hint">Separate tags with commas.</p>
          </div>
        </div>
      </section>

      <details className="panel tool-option" open={focusEnv}>
        <summary>
          <Variable size={18} aria-hidden />
          <span>Environment variables<small>{variableCount
            ? `${variableCount} variable${variableCount === 1 ? '' : 's'} configured`
            : 'Set values for this tool at launch'}</small></span>
          <ChevronDown size={16} aria-hidden />
        </summary>
        <div className="panel-body field">
          <label className="field-label" htmlFor="env">Environment variables</label>
          <textarea
            id="env"
            ref={envField}
            className="field-textarea mono"
            aria-describedby="env-hint"
            autoComplete="off"
            spellCheck={false}
            value={envText}
            onChange={(e) => setEnvText(e.target.value)}
            placeholder={'NODE_ENV=development\nAPI_URL=http://localhost:3000'}
          />
          <p id="env-hint" className="field-hint">
            Enter one <code>KEY=value</code> per line, or paste a <code>.env</code> file. Put a value with line breaks in double quotes. Keep secrets in the project’s <code>.env.local</code> file.
          </p>
        </div>
      </details>

      <details className="panel tool-option" open={showAgents}>
        <summary>
          <Bot size={18} aria-hidden />
          <span>Agent access<small>{form.agentAccess.length || capabilityCount
            ? `${capabilityCount} ${capabilityCount === 1 ? 'capability' : 'capabilities'} · ${form.agentAccess.length} interface${form.agentAccess.length === 1 ? '' : 's'}`
            : 'Capabilities, CLI, MCP and HTTP API'}</small></span>
          <ChevronDown size={16} aria-hidden />
        </summary>
        <div className="panel-body stack">
          <div className="field">
            <label className="field-label" htmlFor="capabilities">
              Capabilities
            </label>
            <textarea
              id="capabilities"
              className="field-textarea"
              value={capabilitiesText}
              onChange={(event) => setCapabilitiesText(event.target.value)}
              placeholder={'batch optimize images\nconvert images to WebP\nresize image collections'}
            />
            <p className="field-hint">
              List one task per line so agents can find this tool.
            </p>
          </div>

          <fieldset className="field access-fieldset">
            <legend className="field-label">Interfaces</legend>
            <p className="field-hint">
              Add existing interfaces. Shelf connects agents to MCP and local HTTP APIs. Agents run CLI commands directly.
            </p>
            <div className="access-list">
              {form.agentAccess.map((access, index) => (
                <div className="access-editor" key={access.id} role="group" aria-label={`Interface ${index + 1}`}>
                  <div className="access-editor-head">
                    <select
                      className="field-input"
                      aria-label="Access method"
                      value={access.kind}
                      onChange={(event) => {
                        const kind = event.target.value as AgentAccessKind
                        updateAccess(access.id, {
                          kind,
                          transport: kind === 'mcp' ? access.transport || 'stdio' : undefined,
                        })
                      }}
                    >
                      <option value="cli">CLI</option>
                      <option value="mcp">MCP</option>
                      <option value="http-api">HTTP API</option>
                    </select>
                    {access.kind === 'mcp' ? (
                      <select
                        className="field-input"
                        aria-label="MCP transport"
                        value={access.transport || 'stdio'}
                        onChange={(event) =>
                          updateAccess(access.id, {
                            transport: event.target.value as AgentAccess['transport'],
                          })
                        }
                      >
                        <option value="stdio">stdio</option>
                        <option value="streamable-http">Streamable HTTP</option>
                      </select>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-quiet btn-sm"
                      onClick={() => removeAccess(access.id)}
                    >
                      Remove
                    </button>
                  </div>
                  <label className="field-label" htmlFor={`access-entrypoint-${access.id}`}>
                    {access.kind === 'http-api' || access.transport === 'streamable-http'
                      ? 'Endpoint'
                      : 'Command'}
                  </label>
                  <input
                    id={`access-entrypoint-${access.id}`}
                    className="field-input"
                    value={access.entrypoint}
                    onChange={(event) =>
                      updateAccess(access.id, { entrypoint: event.target.value })
                    }
                    placeholder={
                      access.kind === 'http-api' || access.transport === 'streamable-http'
                        ? 'http://127.0.0.1:4100/mcp'
                        : 'node ./mcp/server.js'
                    }
                    required
                  />
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={access.setupRequired}
                      onChange={(event) =>
                        updateAccess(access.id, { setupRequired: event.target.checked })
                      }
                    />
                    Setup is still required
                  </label>
                  <label className="field-label" htmlFor={`access-notes-${access.id}`}>
                    Access notes
                  </label>
                  <input
                    id={`access-notes-${access.id}`}
                    className="field-input"
                    value={access.notes || ''}
                    onChange={(event) => updateAccess(access.id, { notes: event.target.value })}
                    placeholder="Setup instructions without credentials"
                  />
                </div>
              ))}
            </div>
            <div className="action-row access-add-row">
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => addAccess('cli')}>
                <Plus size={13} aria-hidden /> Add CLI
              </button>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => addAccess('mcp')}>
                <Plus size={13} aria-hidden /> Add MCP
              </button>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => addAccess('http-api')}>
                <Plus size={13} aria-hidden /> Add HTTP API
              </button>
            </div>
          </fieldset>
          {form.id && form.agentAccess.some(usesGateway) ? <div className="field">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={!gatewayBlocked}
                disabled={disabled}
                onChange={(event) => void setAllowed(form.id, event.target.checked)}
              />
              Allow MCP and HTTP calls through Shelf
            </label>
            <p className="field-hint">
              Changes take effect immediately, even if you cancel your edits. Launches and CLI commands are separate.
              {!enabled && ' Calls through Shelf are off in Settings.'}
            </p>
            {error && <p role="alert">{error} <button type="button" className="btn btn-sm" onClick={() => void refresh()}>Retry preferences</button></p>}
          </div> : null}
        </div>
      </details>

      <details className="panel tool-option">
        <summary>
          <FileText size={18} aria-hidden />
          <span>Notes<small>{form.notes?.trim() || 'Instructions and troubleshooting'}</small></span>
          <ChevronDown size={16} aria-hidden />
        </summary>
        <div className="panel-body">
          <div className="field">
            <label className="field-label" htmlFor="notes">
              Notes / operating manual
            </label>
            <textarea
              id="notes"
              className="field-textarea"
              value={form.notes || ''}
              onChange={(e) => update('notes', e.target.value)}
              placeholder="Required inputs, common errors, last known working setup…"
            />
          </div>
        </div>
      </details>
    </div>
  )
}
