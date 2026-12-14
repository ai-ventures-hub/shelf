import { ArrowRight, Box, Command, History, Keyboard, LayoutGrid, Library, Link2, Monitor, Palette, PanelsTopLeft, ShieldCheck, SlidersHorizontal, SquareTerminal } from 'lucide-react'
import { SettingSwitch } from '../components/SettingSwitch'
import { Link, useSearchParams } from 'react-router-dom'
import { SETTINGS_SECTIONS, settingsSection } from '../../shared/ui-navigation'
import { AppUpdatePanel } from '../components/AppUpdatePanel'
import { CompanionSettings } from '../components/CompanionSettings'
import { GLOBAL_SHORTCUT_PRESETS } from '../../shared/global-shortcut'
import { useEffect, useState } from 'react'
import { ColorField } from '../components/ColorField'
import { useConfirm } from '../components/feedback/ConfirmDialog'
import { notify } from '../components/feedback/Toasts'
import { errorText } from '../lib/errorText'
import { LucideIconPicker } from '../components/LucideIconPicker'
import { useLibrary } from '../hooks/useLibrary'
import { usePrefs } from '../hooks/usePrefs'
import { useUiMode } from '../hooks/useUiMode'

const APPEARANCE = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
] as const

const EXPERIENCE = [
  { id: 'simple', label: 'Simple', icon: LayoutGrid, hint: 'Everyday controls with plain-language labels.' },
  { id: 'developer', label: 'Developer', icon: SquareTerminal, hint: 'MCP setup, tool capabilities and advanced controls.' },
] as const

export function SettingsPage() {
  const { prefs, updatePrefs, resolvedTheme, shortcutStatus, error: prefsError, refresh: refreshPrefs } = usePrefs()
  const { mode, isDeveloper, setMode } = useUiMode()
  const { tools, collections } = useLibrary()
  const confirm = useConfirm()
  const [search] = useSearchParams()
  const section = settingsSection(search.get('section'), isDeveloper)
  // Draft so typing does not re-register the hotkey on every keystroke.
  const [shortcutDraft, setShortcutDraft] = useState(prefs.globalShortcut)

  useEffect(() => {
    setShortcutDraft(prefs.globalShortcut)
  }, [prefs.globalShortcut])

  async function commitShortcut(next: string) {
    const trimmed = next.trim()
    setShortcutDraft(trimmed)
    if (trimmed === prefs.globalShortcut) return
    await updatePrefs({ globalShortcut: trimmed })
  }

  return (
    <div className="settings-page">
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <h1 className="page-title">Settings</h1>
          <p className="page-meta">Changes are saved automatically on this Mac.</p>
        </div>
      </header>

      {prefsError && <p role="alert" className="form-error">{prefsError} <button className="btn" onClick={() => void refreshPrefs()}>Retry preferences</button></p>}
      <nav className="section-nav tool-sections" aria-label="Settings sections">
        {SETTINGS_SECTIONS.filter((item) => isDeveloper || item.id !== 'advanced').map((item) => (
          <Link key={item.id} to={`/settings?section=${item.id}`} aria-current={section === item.id ? 'page' : undefined}>{item.label}</Link>
        ))}
      </nav>
      {section === 'general' && (
        <div className="settings-group settings-columns" aria-label="General settings">
          <div className="stack">
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title"><SlidersHorizontal size={16} aria-hidden /> Experience</h2>
              </div>
              <div className="panel-body">
                <div className="appearance-grid" role="radiogroup" aria-label="Experience">
                  {EXPERIENCE.map(({ id, label, hint, icon: Icon }) => (
                    <label className="appearance-card" key={id}>
                      <input type="radio" name="experience" checked={mode === id} onChange={() => void setMode(id)} />
                      <Icon size={21} aria-hidden />
                      <strong>{label}</strong>
                      <span>{hint}</span>
                    </label>
                  ))}
                </div>
              </div>
            </section>
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title"><ShieldCheck size={17} aria-hidden /> Agent access</h2>
                <Link className="detail-link" to="/mcp">
                  {isDeveloper ? 'MCP Connections' : 'AI Connections'} <ArrowRight size={14} aria-hidden />
                </Link>
              </div>
              <div className="settings-rows">
                <SettingSwitch
                  label="Allow calls through Shelf"
                  hint="Connected agents can call a tool’s MCP server or local API. Shelf starts the tool if needed."
                  checked={prefs.gatewayEnabled}
                  onChange={(gatewayEnabled) => void updatePrefs({ gatewayEnabled })}
                />
                <SettingSwitch
                  label="Stop idle tools"
                  hint="Only applies to tools Shelf started for an agent. Tools you launch yourself keep running."
                  checked={prefs.idleStopEnabled}
                  disabled={!prefs.gatewayEnabled}
                  onChange={(idleStopEnabled) => void updatePrefs({ idleStopEnabled })}
                />
                <div className="settings-value">
                  <label htmlFor="idle-stop-minutes">Idle timeout</label>
                  <IdleMinutesInput
                    value={prefs.idleStopMinutes}
                    disabled={!prefs.gatewayEnabled || !prefs.idleStopEnabled}
                    onCommit={(minutes) => void updatePrefs({ idleStopMinutes: minutes })}
                  />
                  <span className="muted">minutes</span>
                </div>
              </div>
            </section>
          </div>
          <div className="stack">
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title"><Monitor size={17} aria-hidden /> Desktop behavior</h2>
              </div>
              <div className="settings-rows">
                <SettingSwitch label="Show Shelf in the menu bar"
                  checked={prefs.menuBarEnabled}
                  onChange={(menuBarEnabled) => void updatePrefs({ menuBarEnabled })} />
                <SettingSwitch label="Hide to menu bar on close" hint="Press ⌘Q to quit Shelf."
                  checked={prefs.closeToMenuBar} disabled={!prefs.menuBarEnabled}
                  onChange={(closeToMenuBar) => void updatePrefs({ closeToMenuBar })} />
                <SettingSwitch label="Start Shelf at login"
                  checked={prefs.launchAtLogin}
                  onChange={(launchAtLogin) => void updatePrefs({ launchAtLogin })} />
              </div>
            </section>
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title"><PanelsTopLeft size={16} aria-hidden /> Library layout</h2>
              </div>
              <div className="settings-rows">
                <label className="settings-value">
                  <span>Default view</span>
                  <select className="field-input" value={prefs.viewMode}
                    onChange={(event) => void updatePrefs({ viewMode: event.target.value as typeof prefs.viewMode })}>
                    <option value="grid">Grid</option>
                    <option value="list">List</option>
                    <option value="compact">Compact</option>
                  </select>
                </label>
                <label className="settings-value">
                  <span>Default sort</span>
                  <select className="field-input" value={prefs.sort}
                    onChange={(event) => void updatePrefs({ sort: event.target.value as typeof prefs.sort })}>
                    <option value="name">Name</option>
                    <option value="recent">Recent</option>
                    <option value="status">Status</option>
                  </select>
                </label>
                <label className="settings-value">
                  <span>Sidebar width</span>
                  <input type="range" min={210} max={280} value={prefs.sidebarWidth}
                    aria-valuetext={`${prefs.sidebarWidth} pixels`}
                    onChange={(event) => void updatePrefs({ sidebarWidth: Number(event.target.value) })} />
                  <span className="muted" aria-hidden>{prefs.sidebarWidth}px</span>
                </label>
              </div>
            </section>
          </div>
        </div>
      )}
      {section === 'appearance' && <div className="settings-group" aria-label="Appearance settings">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title"><Palette size={17} aria-hidden /> Theme</h2>
            <span className="field-hint">{resolvedTheme === 'dark' ? 'Dark' : 'Light'} theme active</span>
          </div>
          <div className="panel-body">
            <div className="appearance-grid" role="radiogroup" aria-label="Appearance">
              {APPEARANCE.map(({ id, label }) => (
                <label className="appearance-card" key={id}>
                  <input type="radio" name="appearance" checked={prefs.appearance === id}
                    onChange={() => void updatePrefs({ appearance: id })} />
                  <span className="theme-sample" aria-hidden>
                    {(id === 'system' ? ['light', 'dark'] : [id]).map((theme) => (
                      <span key={theme} data-theme={theme}><i /><i /></span>
                    ))}
                  </span>
                  <strong>{label}</strong>
                </label>
              ))}
            </div>
          </div>
        </section>
        <section className="panel settings-icons">
          <div className="panel-header">
            <h2 className="panel-title"><Box size={17} aria-hidden /> Tool icon defaults</h2>
            <span className="field-hint">Applies to new tools only</span>
          </div>
          <div className="panel-body settings-icon-grid">
            <div className="field">
              <span className="field-label">Default icon</span>
              <LucideIconPicker
                value={prefs.defaultIconLucide}
                iconColor={prefs.defaultIconColor}
                iconBackground={prefs.defaultIconBackground}
                onChange={(name) => void updatePrefs({ defaultIconLucide: name })}
              />
            </div>
            <ColorField id="defaultIconBackground" label="Background"
              value={prefs.defaultIconBackground} onChange={(hex) => void updatePrefs({ defaultIconBackground: hex })} />
            <ColorField id="defaultIconColor" label="Icon color"
              value={prefs.defaultIconColor} onChange={(hex) => void updatePrefs({ defaultIconColor: hex })} />
          </div>
        </section>
      </div>}
      {section === 'shortcuts' && <div className="settings-group settings-columns" aria-label="Shortcuts settings">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title"><Command size={16} aria-hidden /> Global shortcut</h2>
          </div>
          <div className="panel-body stack">
            <SettingSwitch label="Show or hide Shelf from any app"
              checked={prefs.globalShortcutEnabled}
              onChange={(globalShortcutEnabled) => void updatePrefs({ globalShortcutEnabled })} />
            {prefs.globalShortcutEnabled && shortcutStatus && !shortcutStatus.ok ? (
              <div className="warning-card" role="alert">
                <strong>Shortcut not active.</strong> {shortcutStatus.error}
                <div className="shortcut-preset-row" style={{ marginTop: '0.75rem' }}>
                  {GLOBAL_SHORTCUT_PRESETS.filter((p) => p.accelerator !== shortcutStatus.accelerator)
                    .slice(0, 3)
                    .map((preset) => (
                      <button
                        key={preset.accelerator}
                        type="button"
                        className="btn btn-quiet btn-sm"
                        onClick={() => void commitShortcut(preset.accelerator)}
                      >
                        Try {preset.label}
                      </button>
                    ))}
                </div>
              </div>
            ) : null}
            {prefs.globalShortcutEnabled && shortcutStatus?.ok ? (
              <p className="field-hint" style={{ margin: 0 }}>
                Active shortcut · <code>{shortcutStatus.accelerator}</code>
              </p>
            ) : null}
            <div className="field">
              <label className="field-label" htmlFor="shortcut">Key combination</label>
              <input
                className="field-input"
                id="shortcut"
                value={shortcutDraft}
                disabled={!prefs.globalShortcutEnabled}
                onChange={(e) => setShortcutDraft(e.target.value)}
                onBlur={() => void commitShortcut(shortcutDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void commitShortcut(shortcutDraft)
                  }
                }}
                placeholder="Command+Shift+Space"
              />
              <div className="shortcut-preset-row" aria-label="Shortcut presets">
                {GLOBAL_SHORTCUT_PRESETS.map((preset) => (
                  <button
                    key={preset.accelerator}
                    aria-pressed={prefs.globalShortcut === preset.accelerator}
                    type="button"
                    className={
                      prefs.globalShortcut === preset.accelerator
                        ? 'btn btn-quiet btn-sm is-selected'
                        : 'btn btn-quiet btn-sm'
                    }
                    disabled={!prefs.globalShortcutEnabled}
                    onClick={() => void commitShortcut(preset.accelerator)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="field-hint">
                Choose a preset or enter a shortcut like Command+Shift+Space. Press Enter or leave the field to save.
              </p>
            </div>
          </div>
        </section>
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title"><Keyboard size={16} aria-hidden /> In Shelf</h2>
          </div>
          <div className="panel-body">
            <ul className="shortcut-list">
              <li>
                <kbd>⌘K</kbd> Quick Open
              </li>
              <li>
                <kbd>⌘N</kbd> Add tool
              </li>
              <li>
                <kbd>⌘F</kbd> Focus library search
              </li>
              <li>
                <kbd>⌘,</kbd> Settings
              </li>
            </ul>
          </div>
        </section>
      </div>}
      {section === 'companion' && <CompanionSettings />}
      {section === 'updates' && <div className="settings-group" aria-label="Updates settings">
        <AppUpdatePanel />
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title"><Library size={16} aria-hidden /> About this library</h2>
          </div>
          <div className="panel-body">
            <strong>{tools.length} {tools.length === 1 ? 'tool' : 'tools'} · {collections.length} {collections.length === 1 ? 'collection' : 'collections'}</strong>
            <p className="muted">Your library stays on this Mac.</p>
          </div>
        </section>
      </div>}
      {section === 'advanced' && <div className="settings-group" aria-label="Advanced settings">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title"><Link2 size={16} aria-hidden /> URL scheme</h2>
          </div>
          <div className="panel-body stack">
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              Shelf registers the <code>shelf://</code> protocol so agents and scripts can open or
              control tools.
            </p>
            <ul className="shortcut-list">
              <li>
                <code>shelf://open</code> — show Shelf
              </li>
              <li>
                <code>shelf://quick-open</code> — show Quick Open
              </li>
              <li>
                <code>shelf://tools/&#123;id&#125;</code> — open a tool
              </li>
              <li>
                <code>shelf://tools/&#123;id&#125;/launch</code> — launch
              </li>
              <li>
                <code>shelf://launch?name=Photo%20Prepper</code> — launch by name
              </li>
            </ul>
          </div>
        </section>
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title"><History size={16} aria-hidden /> Run history</h2>
          </div>
          <div className="panel-body stack">
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              Launch receipts are stored locally in Application Support (separate from the tool
              library). Cap is 400 entries. Filter and export from Recent, or export everything here.
            </p>
            <div className="action-row" style={{ marginBottom: 0, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  void window.shelf.exportReceipts({ format: 'json' }).then((result) => {
                    if (result.saved && result.path) notify(`Saved receipts to ${result.path}`, { tone: 'success' })
                  }).catch((err: unknown) => notify(`Could not export receipts. ${errorText(err)}`, { tone: 'error' }))
                }}
              >
                Export JSON
              </button>
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  void window.shelf.exportReceipts({ format: 'csv' }).then((result) => {
                    if (result.saved && result.path) notify(`Saved receipts to ${result.path}`, { tone: 'success' })
                  }).catch((err: unknown) => notify(`Could not export receipts. ${errorText(err)}`, { tone: 'error' }))
                }}
              >
                Export CSV
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  const confirmed = await confirm({
                    title: 'Clear all run receipts on this Mac?',
                    message: 'Finished runs are removed from every tool’s history. Runs in progress are kept.',
                    confirmLabel: 'Clear all receipts',
                    cancelLabel: 'Keep receipts',
                    danger: true,
                  })
                  if (!confirmed) return
                  try {
                    await window.shelf.clearReceipts()
                    notify('Run history cleared.', { tone: 'success' })
                  } catch (err) {
                    notify(`Could not clear run history. ${errorText(err)}`, { tone: 'error' })
                  }
                }}
              >
                Clear all receipts
              </button>
            </div>
          </div>
        </section>
      </div>}
    </div>
  )
}

/** Typed freely, saved on blur or Enter: saving each keystroke would fight the 2 to 240 limit. */
function IdleMinutesInput({ value, disabled, onCommit }: { value: number; disabled: boolean; onCommit: (minutes: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => { setDraft(String(value)) }, [value])
  const commit = () => {
    const minutes = Math.round(Number(draft))
    if (!Number.isFinite(minutes) || minutes <= 0) { setDraft(String(value)); return }
    const clamped = Math.min(240, Math.max(2, minutes))
    setDraft(String(clamped))
    if (clamped !== value) onCommit(clamped)
  }
  return (
    <input
      id="idle-stop-minutes"
      type="number"
      className="field-input"
      aria-label="Idle timeout in minutes"
      min={2}
      max={240}
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
    />
  )
}
