/** Real profile storage in a temporary Electron profile. All catalog and Git actions use fixture IPC.
 * Run after build with node scripts/run-electron-smoke.mjs scripts/smoke-design-team-ui.cjs
 */
const { app, ipcMain } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-design-team-ui-'))
process.env.SHELF_DATA_ROOT = root
app.setPath('userData', path.join(root, 'electron'))
app.setAsDefaultProtocolClient = () => true
app.setLoginItemSettings = () => {}
const { DEFAULT_UI_PREFS } = require('../dist-electron/shared/types')
const { DesignProfileStore } = require('../dist-electron/shared/design-profile-store')
fs.writeFileSync(path.join(root, 'prefs.json'), JSON.stringify({ ...DEFAULT_UI_PREFS, appearance: process.env.SHELF_UI_APPEARANCE || 'dark', uiMode: 'developer', globalShortcutEnabled: false, menuBarEnabled: false, closeToMenuBar: false, launchAtLogin: false, onboardingCompletedVersion: '9.9.9', windowBounds: { width: 1280, height: 860 } }))
const { LibraryStore } = require('../dist-electron/shared/library-store')
const store = new DesignProfileStore(root)
const color = value => ({ $type: 'color', $value: value })
for (const [name, brand, surface, ink, font] of [
  ['Studio Blue', '#3955dc', '#edf1ff', '#151c43', 'Inter'],
  ['Field Notes', '#227558', '#e2f2e5', '#103c31', 'Georgia'],
  ['Signal', '#df5021', '#ffebdb', '#421d18', 'Menlo'],
]) {
  store.save({
    name, isDefault: name === 'Studio Blue', direction: 'Write short labels.',
    tokens: {
      color: { brand: color(brand), surface: color(surface), ink: color(ink), panel: color('#ffffff'), muted: color('#596272') },
      typography: { 'font-family': { display: { $type: 'fontFamily', $value: font } } },
    },
    modes: { light: {}, dark: { color: { surface: color(ink), ink: color(surface), panel: color(ink), muted: color(surface) } } },
  })
}
const now = new Date().toISOString()
const repo = 'https://example.test/tools/'
new LibraryStore(root).save({ id: 'kit', name: 'Brand Kit', launchCommand: 'echo fixture', tags: [],
  source: { kind: 'git', repo: repo + 'brand-kit.git', addedAt: now } })
const catalog = { id: 'studio', name: 'Studio Tools', url: repo + 'catalog', addedAt: now, lastFetchedAt: now, entries: [
  { name: 'Brand Kit', repo: repo + 'brand-kit/', description: 'Keep logos and colors together.', capabilities: ['Colors'] },
  { name: 'Image Auditor', repo: repo + 'audit', description: 'Review images before handoff.', capabilities: ['Accessibility'] },
] }
let catalogs = [catalog]
const calls = []
const errors = []
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run(win) {
  const js = code => win.webContents.executeJavaScript(code, true)
  async function until(code, label = code) {
    for (let i = 0; i < 120; i++) { if (await js(code)) return; await pause(50) }
    throw Error(`Timed out: ${label}\nOn screen (${await js('location.hash')}): ${(await js('document.body.innerText')).slice(0, 600)}`)
  }
  async function capture(name) {
    if (!process.env.SHELF_UI_CAPTURE_DIR) return
    await pause(200)
    fs.mkdirSync(process.env.SHELF_UI_CAPTURE_DIR, { recursive: true })
    fs.writeFileSync(path.join(process.env.SHELF_UI_CAPTURE_DIR, `${name}.png`), (await win.webContents.capturePage()).toPNG())
  }
  const setValue = (selector, value) => js(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)})
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })()`)
  const clickText = (text) => until(`(() => { const b = [...document.querySelectorAll('button, a')].find((el) => el.textContent.trim().startsWith(${JSON.stringify(text)})); if (!b || b.disabled) return false; b.click(); return true })()`, `click ${text}`)
  // Click a control once it is there and enabled; a slow CI runner gets to the
  // next step before the page does.
  const click = selector => until(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if (!el || el.disabled) return false; el.click(); return true })()`, `click ${selector}`)
  const press = async (keyCode) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
    await pause(60)
  }
  const asksToDiscard = (by) => until("document.querySelector('[role=alertdialog][open]')?.textContent.includes('Discard unsaved changes?')", `${by} asks before discarding`)
  const fits = async () => assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true)
  await until("!!document.querySelector('.sidebar a[href=\"#/design\"]')")
  await click('.sidebar a[href="#/design"]')
  await until("document.querySelectorAll('.design-card').length === 3")
  await capture('profiles')
  await setValue('.profile-library input[type=search]', 'field')
  await until("document.querySelectorAll('.design-card').length === 1")
  await click('.design-mode-toggle button:last-child')
  await until("document.querySelector('.design-specimen').style.backgroundColor==='rgb(16, 60, 49)'")
  await click('.design-card')
  await until("!!document.querySelector('#color-base-brand')")
  await until(`document.querySelector('[aria-label="Preview mode"] button:last-child')?.getAttribute('aria-pressed') === 'true'`)
  await capture('editor')
  await clickText('Add color')
  await setValue('dialog[open] .name-prompt input', 'Brand')
  await click('dialog[open] .name-prompt [type=submit]')
  await until("document.querySelector('dialog[open] .form-error')?.textContent.includes('already exists')")
  await click('dialog[open] .btn-quiet')
  await click('[aria-label="Color edit target"] button:last-child')
  await until("!!document.querySelector('#color-dark-brand')")
  await setValue('#color-dark-brand', '#db655a')
  await until("document.querySelector('.design-saved')?.textContent === 'Saved'")
  const saved = store.list().find(p => p.name === 'Field Notes')
  assert.equal(saved.tokens.color.brand.$value, '#227558')
  assert.equal(saved.modes.dark.color.brand.$value, '#db655a')
  await click('[aria-label="Remove Dark override for brand"]')
  await until("document.querySelector('#color-dark-brand').value === '#227558' && document.querySelector('.design-saved').textContent === 'Saved'")
  // Leaving inside the autosave delay takes one click, and the edit is kept.
  await click('[aria-label="Color edit target"] button:first-child')
  await until("!!document.querySelector('#color-base-brand')")
  await setValue('#color-base-brand', '#227559')
  await click('.sidebar a[href="#/team"]')
  assert.equal(await js("!!document.querySelector('dialog[open]')"), false, 'no dialog interrupts it')
  await until("location.hash === '#/team'", 'one click leaves the editor')
  assert.equal(store.list().find(p => p.name === 'Field Notes').tokens.color.brand.$value, '#227559')
  await js(`location.hash = '#/design/${saved.id}'`)
  await until("document.querySelector('#color-base-brand')?.value === '#227559'")

  // A logo dropped on the profile is imported, and the page stays. The file
  // has to be a real one for Shelf to learn its path.
  await clickText('Assets')
  await until("!!document.querySelector('.asset-grid')")
  const logo = path.join(root, 'logo.svg')
  fs.writeFileSync(logo, '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>')
  await js("(() => { const input = document.createElement('input'); input.type = 'file'; input.id = 'dropped'; input.style.display = 'none'; document.body.append(input) })()")
  const cdp = win.webContents.debugger
  cdp.attach('1.3')
  const { root: dom } = await cdp.sendCommand('DOM.getDocument')
  const { nodeId } = await cdp.sendCommand('DOM.querySelector', { nodeId: dom.nodeId, selector: '#dropped' })
  await cdp.sendCommand('DOM.setFileInputFiles', { files: [logo], nodeId })
  cdp.detach()
  await js(`(() => {
    const data = new DataTransfer()
    data.items.add(document.querySelector('#dropped').files[0])
    for (const type of ['dragenter', 'dragover', 'drop']) document.querySelector('.asset-grid').dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
    document.querySelector('#dropped').remove()
  })()`)
  await until("[...document.querySelectorAll('.asset-grid *')].some(el => el.textContent.includes('logo'))", 'the logo is added')
  await pause(200)
  assert.equal(await js('location.hash'), `#/design/${saved.id}`, 'the drop does not open Add a tool')
  assert.equal(await js("document.body.innerText.includes('Drop a project folder')"), false, 'the drop overlay is gone')
  assert.equal(store.get(saved.id).assets.length, 1)
  await clickText('Typography')
  await until("document.querySelector('.design-editor-main .panel-title').textContent==='Typography'")
  await clickText('JSON')
  await setValue('.design-json', '{')
  await clickText('Apply JSON')
  assert.equal(await js("document.querySelector('.section-switch button').disabled"), true)
  await clickText('Discard edits')
  await clickText('Colors')
  win.setSize(900, 600)
  await until('innerWidth <= 900')
  await fits()
  await capture('editor-narrow')
  await click('[aria-label="Profile actions"]')
  await click('.overflow-menu-item.is-danger')
  await until("!!document.querySelector('dialog[open] .btn-danger')")
  await click('dialog[open] .btn-quiet')
  assert.equal(store.list().length, 3)
  await click('.tool-breadcrumb')
  await until("document.querySelector('.design-mode-toggle button:last-child')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('.design-card')")
  await click('.design-mode-toggle button:first-child')
  await until("document.querySelector('.design-mode-toggle button:first-child')?.getAttribute('aria-pressed') === 'true'")
  await click('.design-card')
  await until(`document.querySelector('[aria-label="Preview mode"] button:first-child')?.getAttribute('aria-pressed') === 'true'`)
  await click('.sidebar a[href="#/team"]')
  await until("document.querySelectorAll('.team-entry').length===2")
  await fits()
  await capture('team-narrow')
  win.setSize(1280, 860)
  await until('innerWidth >= 1200')
  await capture('team')
  await setValue('[aria-label="Installation status"]', 'installed')
  await until("document.querySelectorAll('.team-entry').length===1 && !!document.querySelector('.team-entry a[href=\"#/tools/kit\"]')")
  await clickText('Clear filters')
  await setValue('.team-page input[type=search]', 'accessibility')
  await until("document.querySelectorAll('.team-entry').length===1 && !!document.querySelector('.team-entry button')")
  await click('.team-entry button')
  await until("!!document.querySelector('dialog[open] .consent-code')")
  assert.match(await js("document.querySelector('dialog[open]').textContent"), /npm run preview/)
  // Nothing typed: closes at once.
  await click('.consent-actions .btn-quiet')
  await until("!document.querySelector('dialog[open]')")
  assert.equal(calls.filter(c => c === 'discard').length, 1)
  // A reopened sheet shows its previous contents for a frame, so wait for the
  // new download before typing.
  const staged = calls.filter(c => c === 'stage').length
  await click('.team-entry button')
  for (let i = 0; i < 100 && calls.filter(c => c === 'stage').length === staged; i++) await pause(50)
  await until("!!document.querySelector('.consent-env-list input')")
  await setValue('.consent-env-list input', 'fixture value')
  for (let i = 0; i < 7; i++) await press('Escape')
  await asksToDiscard('Escape')
  await capture('setup-values-discard')
  await press('Escape')
  await until("!document.querySelector('[role=alertdialog][open]')")
  assert.equal(await js("document.querySelector('dialog[open] .consent-env-list input')?.value"), 'fixture value')
  assert.equal(await js("window.dispatchEvent(new Event('shelf:before-quit', { cancelable: true }))"), false, 'quitting asks')
  // The link already on screen is ignored; another one asks before replacing it.
  win.webContents.send('app:add-shared', { repo: repo + 'audit' })
  await pause(150)
  assert.equal(await js("!!document.querySelector('[role=alertdialog][open]')"), false)
  win.webContents.send('app:add-shared', { repo: repo + 'other' })
  await asksToDiscard('A second link')
  await clickText('Keep editing')
  await until("!document.querySelector('[role=alertdialog][open]')")
  assert.equal(await js("document.querySelector('.consent-env-list input').value"), 'fixture value')
  assert.equal(calls.filter(c => c === 'discard').length, 1, 'the download is kept while the sheet is open')
  win.webContents.send('app:add-shared', { repo: repo + 'other' })
  await asksToDiscard('A second link')
  await click('[role=alertdialog][open] .btn-danger')
  await until(`document.querySelector('.consent-sheet form input')?.value === '${repo}other'`, 'the new link opens')
  await clickText('Fetch')
  await until("document.querySelector('.consent-env-list input')?.value === ''", 'old values are not carried over')
  await setValue('.consent-env-list input', 'fixture value')
  await click('.consent-actions .btn-quiet')
  await asksToDiscard('Cancel')
  await click('[role=alertdialog][open] .btn-danger')
  await until("!document.querySelector('dialog[open]')")
  assert.ok(calls.includes('discard') && !calls.includes('confirm'))
  await clickText('Clear filters')
  await click('[aria-label="Refresh Studio Tools"]')
  await until("!!document.querySelector('.team-catalog [role=alert]')")
  await click('[aria-label="Studio Tools actions"]')
  await click('.overflow-menu-item.is-danger')
  await until("!!document.querySelector('dialog[open] .btn-danger')")
  await click('dialog[open] .btn-quiet')
  assert.equal(catalogs.length, 1)
  await clickText('Add catalog')
  await setValue('.team-add input', repo + 'missing')
  await click('.team-add [type=submit]')
  await until("document.querySelector('.team-add [role=alert]')?.textContent.includes('Missing catalog')")
  await click('.team-add .btn-quiet')
  await clickText('Create catalog')
  await setValue('.catalog-starter input.field-input', 'Design team')
  await clickText('Preview catalog')
  await until("document.querySelector('.catalog-preview')?.textContent.includes('Design team')")
  await clickText('Back to selection')
  await click('.catalog-starter .name-prompt-actions button')
  await require('./check-collections-gaps.cjs')({ root, win, js, until, click, clickText, capture, setValue, fits, press, asksToDiscard })

  // A profile with only a few colors stays readable in the dark preview: the
  // card text and the card it sits on are not both dark.
  const sparse = store.save({ name: 'Three Colors', direction: '', tokens: { color: { brand: color('#3955dc'), surface: color('#edf1ff'), ink: color('#151c43') } } })
  await js(`location.hash = '#/design/${sparse.id}?preview=dark'`)
  await until("document.querySelector('.dp-nav strong')?.textContent === 'Three Colors' && document.querySelector('[aria-label=\"Preview mode\"] button:last-child').getAttribute('aria-pressed') === 'true'")
  await capture('preview-few-colors')
  assert.deepEqual(await js("(() => { const card = getComputedStyle(document.querySelector('.dp-card')); return [card.backgroundColor, card.color] })()"), ['rgb(255, 255, 255)', 'rgb(21, 28, 67)'])

  // An update whose setup failed: one main button, and it is not Close.
  const { writeUpdateJournal } = require('../dist-electron/shared/update-journal')
  const project = path.join(root, 'brand-kit')
  fs.mkdirSync(project)
  const library = new LibraryStore(root)
  library.save({ ...library.get('kit'), projectPath: project })
  writeUpdateJournal(root, { id: 'fixture', toolId: 'kit', projectPath: project, beforeManifest: null, phase: 'setup_failed', completedSetup: [],
    input: { mode: 'fast_forward', target: 'origin/main', expectedRef: 'a', expectedTargetRef: 'b', expectedWorkingTree: 'c' } })
  await js("location.hash = '#/tools/kit'")
  await click('[aria-label="More actions"]')
  await clickText('Check for updates')
  await until("document.querySelector('dialog[open] .warning-card')?.textContent.includes('a setup command failed')")
  await capture('update-setup-failed')
  assert.deepEqual(await js("[...document.querySelectorAll('dialog[open] .btn-primary')].map((el) => el.textContent.trim())"), ['Resume remaining update steps'])
  assert.equal(await js("[...document.querySelectorAll('dialog[open] button')].at(-1).textContent.trim()"), 'Close')

  assert.equal(errors.length, 0, errors.join('\n'))
  console.log('OK: gallery, mode overrides, autosave, JSON edits, filters, install consent, catalog recovery and narrow layouts')
}

app.on('browser-window-created', (_event, win) => {
  win.webContents.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message) })
  win.webContents.once('did-finish-load', () => run(win).then(() => finish(0)).catch((error) => { console.error(error); finish(1) }))
})
function finish(code) {
  app.once('quit', () => { fs.rmSync(root, { recursive: true, force: true }) })
  // The verdict for scripts/run-electron-smoke.mjs, which bounds a hung exit.
  console.log(`SMOKE_RESULT ${code === 0 ? 'pass' : 'fail'}`)
  app.exit(code)
}
require('../dist-electron/electron/main')
app.whenReady().then(() => {
  const handlers = {
    'catalog:list': () => catalogs,
    'catalog:remove': () => { catalogs = []; return true },
    'catalog:add': () => ({ ok: false, message: 'Missing catalog' }),
    'catalog:refresh': () => ({ ok: false, message: 'Refresh failed' }),
    'catalog:prepareStarter': (_event, name) => ({ content: JSON.stringify({ name, tools: [] }), warnings: [] }),
    'share:stage': (_event, source) => (calls.push('stage'), { ok: true, stage: {
      stageId: 'fixture', source, destination: root, setupSteps: [], warnings: [],
      manifest: { name: 'Image Auditor', env: { REPORT_NAME: 'Shown on each report' }, capabilities: [], agentAccess: [], launchCommand: 'npm run preview' },
    } }),
    'share:discard': () => { calls.push('discard') },
    'share:confirm': () => { calls.push('confirm'); throw Error('Unexpected approval') },
  }
  for (const [channel, handler] of Object.entries(handlers)) { ipcMain.removeHandler(channel); ipcMain.handle(channel, handler) }
})
setTimeout(() => { console.error('Design and team UI smoke timed out'); finish(1) }, 60000).unref()
