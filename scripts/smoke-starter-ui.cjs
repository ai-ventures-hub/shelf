/** Start a new tool, end to end in the real renderer, in an isolated Electron
 * profile. Survey delivery, the folder dialog and agent launch use fixture IPC. Nothing opens
 * Terminal, and files land in a temporary folder. Run after build.
 * SHELF_UI_CAPTURE_DIR optionally retains screenshots for visual review.
 */
const { app, ipcMain } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-starter-ui-'))
const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-starter-ui-tools-')))
process.env.SHELF_DATA_ROOT = root
app.setPath('userData', path.join(root, 'electron'))
app.setAsDefaultProtocolClient = () => true
app.setLoginItemSettings = () => {}
const { DEFAULT_UI_PREFS } = require('../dist-electron/shared/types')
const { DesignProfileStore } = require('../dist-electron/shared/design-profile-store')
fs.writeFileSync(path.join(root, 'prefs.json'), JSON.stringify({ ...DEFAULT_UI_PREFS, appearance: process.env.SHELF_UI_APPEARANCE || 'dark', uiMode: 'simple', globalShortcutEnabled: false, menuBarEnabled: false, closeToMenuBar: false, launchAtLogin: false, windowBounds: { width: 1280, height: 860 } }))
new DesignProfileStore(root).save({
  name: 'Acme', isDefault: true,
  tokens: { color: { brand: { $value: '#c2410c', $type: 'color' }, surface: { $value: '#12100d', $type: 'color' }, ink: { $value: '#f5f3ee', $type: 'color' } } },
  direction: 'Warm and direct.',
})
const project = path.join(parent, 'palette-studio')
fs.mkdirSync(project)
fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({
  name: 'palette-studio', scripts: { dev: 'vite' }, devDependencies: { vite: '*' },
}))
const calls = []
const submissions = []
const errors = []
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run(win) {
  const js = code => win.webContents.executeJavaScript(code, true).catch((cause) => {
    throw new Error(`Renderer check failed on ${win.webContents.getURL()}: ${code}`, { cause })
  })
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
  const clickText = (text) => js(`(() => { const b = [...document.querySelectorAll('button, a')].find((el) => el.textContent.trim().startsWith(${JSON.stringify(text)})); if (!b) throw Error('No control: ' + ${JSON.stringify(text)}); b.click() })()`)

  const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const fits = async () => assert.ok(await js("document.documentElement.scrollWidth <= innerWidth"))
  await until("!!document.querySelector('.onboarding-step')")
  await capture('welcome')
  await setValue('.onboarding-step input', 'Sample name')
  await setValue('.onboarding-step input[type=email]', 'invalid')
  await clickText('Continue')
  await until("!!document.querySelector('#email-error') && document.activeElement.type==='email'")
  await setValue('.onboarding-step input[type=email]', 'sample@example.test')
  if (process.env.SHELF_UI_SKIP_SURVEY) {
    await clickText('Skip survey')
    await until("!!document.querySelector('.sidebar')")
    assert.equal(submissions.length, 0)
    assert.ok(await js("!!document.querySelector('.sidebar a[href=\"#/gaps\"]')"))
  } else {
    await clickText('Skip contact')
    await clickText('Back')
    assert.equal(await js("Array.from(document.querySelectorAll('.onboarding-step input')).every(el => !el.value)"), true)
    await clickText('Continue')
    await click('.onboarding-options input')
    await clickText('Continue')
    await click('.onboarding-options input[value="AI-powered builder"]')
    await clickText('Continue')
    await click('.onboarding-options input[value="Codex"]')
    await click('.onboarding-options input[value="Cursor"]')
    await capture('agents')
    await click('.onboarding-options label:last-child input')
    assert.equal(await js("document.querySelectorAll('.onboarding-options input:checked').length"), 1)
    await click('.onboarding-options input[value="Codex"]')
    await clickText('Continue')
    win.setSize(900, 600)
    await until('innerWidth <= 900')
    await fits()
    await capture('survey-narrow')
    await clickText('Back')
    assert.equal(await js("document.querySelector('.onboarding-options input:checked').value"), 'Codex')
    await clickText('Continue')
    await click('.onboarding-options input[value="GitHub"]')
    await clickText('Skip and finish')
    await until("!!document.querySelector('.sidebar')")
    assert.equal(submissions.length, 1)
    assert.equal(submissions[0].email, undefined)
    assert.equal(submissions[0].name, undefined)
    assert.equal(submissions[0].skippedContact, true)
    assert.equal(submissions[0].answers.heardFrom, undefined)
    assert.deepEqual(submissions[0].answers.agents, ['Codex'])
    assert.equal(await js("!!document.querySelector('.sidebar a[href=\"#/gaps\"]')"), false)
    win.setSize(1280, 860)
    await until('innerWidth >= 1200')
  }
  console.log('OK: onboarding, email validation and survey privacy')
  // Entry point from Add tool, then the form.
  await until(`!!document.querySelector('.page-title')`, 'the shell renders')
  await until("document.title === document.querySelector('.content h1')?.textContent.trim() + ' · Shelf'", 'window title after onboarding')
  await js(`location.hash = '#/tools/new'`)
  await until("!!document.querySelector('.project-drop')", 'Add tool page renders')
  await until(`[...document.querySelectorAll('a')].some((a) => a.textContent.includes('Start a new tool'))`, 'Add tool links to Start a new tool')
  // Folder review keeps installs opt-in. Only save the local test fixture.
  await capture('add-tool')
  await clickText('Choose project folder')
  await until("!!document.querySelector('.setup-review')", 'project inspection')
  assert.equal(await js("document.querySelector('.project-review .btn-primary').disabled"), true)
  await js("document.querySelector('.setup-review input').click()")
  assert.equal(await js("document.querySelector('.project-review .btn-primary').disabled"), false)
  await js("document.querySelector('.setup-review input').click()")
  await setValue('.project-review input.field-input', 'Palette Studio')
  await capture('review-project')
  await clickText('Add without running')
  await until("document.querySelector('h1')?.textContent === 'Palette Studio'")
  assert.equal(fs.existsSync(path.join(project, 'node_modules')), false)
  await js("location.hash = '#/tools/new'")
  await until("!!document.querySelector('.project-drop')")
  await clickText('Choose project folder')
  await until("document.body.innerText.includes('Open existing tool')")

  // Save a manual tool, including a required agent field hidden by its disclosure.
  await clickText('Configure manually')
  await until("!!document.querySelector('#launchCommand')")
  await capture('manual')
  await setValue('#name', 'Image Prepper')
  await setValue('#description', 'Resize and compress client photos for the web.')
  await setValue('#launchCommand', 'npm run dev')
  await setValue('#url', 'http://localhost:4512')
  await setValue('#port', '4512')
  await setValue('#tags', 'Images, Web')
  await js("document.querySelector('.editor-favorite').click()")
  const toggle = (id) => js(`document.getElementById('${id}').closest('details').querySelector('summary').click()`)
  await toggle('env')
  await setValue('#env', 'NODE_ENV=development\nIMAGE_FORMAT=webp')
  await toggle('env')
  await toggle('capabilities')
  await setValue('#capabilities', 'Resize, crop and compress photos')
  await clickText('Add MCP')
  await toggle('capabilities')
  await clickText('Add to library')
  await until("document.activeElement.id.startsWith('access-entrypoint-')", 'invalid interface revealed')
  await setValue('[id^=access-entrypoint-]', 'node ./mcp/server.js')
  await clickText('Add to library')
  await until("document.querySelector('h1')?.textContent === 'Image Prepper'")
  await clickText('Edit tool')
  await until("document.getElementById('name')?.value === 'Image Prepper'")
  assert.equal(await js("document.querySelector('.editor-favorite').getAttribute('aria-pressed')"), 'true')
  assert.equal(await js("document.querySelector('#capabilities').value"), 'Resize, crop and compress photos')
  assert.equal(await js("document.querySelector('#env').value"), 'NODE_ENV=development\nIMAGE_FORMAT=webp')
  await capture('edit-tool')
  await setValue('#projectPath', project)
  await clickText('Scan')
  await until("!!document.querySelector('.suggest-card dl')")
  assert.equal(await js("document.getElementById('name').value"), 'Image Prepper', 'scanning preserves the current fields')
  await clickText('Dismiss')
  await setValue('#projectPath', '')
  await js("location.hash += '?focus=env'")
  await until("document.activeElement.id === 'env'", 'direct environment link')
  await setValue('#env', 'IMAGE_FORMAT=avif')
  await clickText('Cancel')
  await until("!!document.querySelector('#unsaved-title')")
  await clickText('Stay here')
  await until("!document.querySelector('dialog[open]')")
  await toggle('capabilities')
  const accessMethod = '[aria-label="Access method"]'
  const gatewayOption = "document.querySelector('#capabilities').closest('details').textContent.includes('Allow MCP and HTTP calls')"
  await setValue(accessMethod, 'cli')
  await until('!' + gatewayOption, 'CLI commands bypass the gateway')
  await setValue(accessMethod, 'mcp')
  await until(gatewayOption, 'MCP access can be controlled in the editor')
  win.setSize(900, 600)
  await until('window.innerWidth <= 900')
  await js("document.querySelector('.access-editor').scrollIntoView({block:'center'})")
  assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true)
  assert.ok(await js("document.querySelector('.editor-bar .btn-primary').getBoundingClientRect().top >= 0"))
  await capture('edit-access-narrow')
  await clickText('Save changes')
  await until("document.querySelector('h1')?.textContent === 'Image Prepper'")
  const { LibraryStore } = require('../dist-electron/shared/library-store')
  const edited = new LibraryStore(root).list().find((tool) => tool.name === 'Image Prepper')
  assert.deepEqual(edited.env, { IMAGE_FORMAT: 'avif' })
  assert.equal(edited.agentAccess[0].entrypoint, 'node ./mcp/server.js')
  assert.deepEqual(edited.tags, ['Images', 'Web'])

  // Editing another field must not reparse or flatten existing env values.
  const library = new LibraryStore(root)
  const env = { BANNER: 'first line\nsecond line  ', MODE: 'test' }
  library.patch(edited.id, { env })
  win.webContents.send('data:external-change', 'library.json')
  await clickText('Edit tool')
  await until("document.querySelector('#env')?.value.includes('second line')")
  await setValue('#description', 'Updated description')
  await clickText('Save changes')
  await until("document.querySelector('h1')?.textContent === 'Image Prepper'")
  assert.deepEqual(library.get(edited.id).env, env)
  await clickText('Edit tool')
  await until("document.querySelector('#name')?.value === 'Image Prepper'")
  await setValue('#name', 'Unsaved name')
  library.delete(edited.id)
  win.webContents.send('data:external-change', 'library.json')
  await until("document.querySelector('.editor-bar .btn-primary')?.disabled && document.body.innerText.includes('removed elsewhere')")
  assert.equal(await js("document.querySelector('#name').value"), 'Unsaved name')
  await js("location.hash = '#/tools/new'")
  await until("!!document.querySelector('#unsaved-title')")
  await clickText('Discard changes')
  await until("!!document.querySelector('.project-drop')")
  win.setSize(1280, 860)
  await until("innerWidth >= 1200")
  console.log('OK: project review, setup consent, duplicate folders, manual save, editing, validation, environment links and narrow windows')
  await clickText('Start a new tool')
  await until(`document.querySelector('.page-title')?.textContent === 'Start a new tool'`)
  await until(`/^\\d+$/.test(document.querySelector('.starter-port input')?.value || '')`, 'a suggested port')
  const port = Number(await js(`document.querySelector('.starter-port input').value`))
  assert.ok(port >= 4400 && port <= 4999, `suggested port ${port}`)
  assert.equal(await js(`document.querySelector('button[type=submit]').disabled`), true, 'Create waits for a name and an idea')
  await capture('starter-empty')
  await setValue('.starter-port input', '80')
  assert.equal(await js("document.querySelector('.starter-port input').getAttribute('aria-invalid')"), 'true')
  await click('.starter-submit a')
  await until("!!document.querySelector('#unsaved-title')")
  await clickText('Stay here')
  await setValue('.starter-port input', String(port))
  await clickText('Photo Prepper')
  await until("document.querySelector('.starter-preview strong').textContent==='Photo Prepper'")
  await setValue('.starter-form input[maxlength="80"]', 'Photo/Prepper')
  assert.equal(await js("document.querySelector('.project-path code').textContent.endsWith('/Photo-Prepper')"), true)
  await setValue('textarea.field-textarea', 'Turn a folder of client photos into web-ready images.\nKeep originals untouched.')
  await setValue('input.field-input[maxlength="80"]', 'Photo Prepper')
  assert.match(await js(`document.querySelector('select.field-input').selectedOptions[0].textContent`), /Default \(Acme\)/)
  await clickText('Change folder')
  await until(`document.querySelector('.project-path code')?.textContent === ${JSON.stringify(`${parent}/Photo Prepper`)}`, 'folder preview follows the chosen folder')
  // Real primitives, not browser defaults (the 1.4.1 unstyled-field lesson).
  const styles = await js(`(() => {
    const cs = (el) => getComputedStyle(el)
    const input = cs(document.querySelector('input.field-input[maxlength="80"]'))
    const area = cs(document.querySelector('textarea.field-textarea'))
    const primary = cs(document.querySelector('button[type=submit]'))
    return { inputRadius: input.borderTopLeftRadius, inputBorder: input.borderTopStyle, areaRadius: area.borderTopLeftRadius, primaryBg: primary.backgroundColor, primaryHeight: primary.height }
  })()`)
  assert.notEqual(styles.inputRadius, '0px'); assert.notEqual(styles.areaRadius, '0px')
  assert.equal(styles.inputBorder, 'solid')
  assert.notEqual(styles.primaryBg, 'rgba(0, 0, 0, 0)')
  assert.equal(await js("getComputedStyle(document.querySelector('.starter-preview > div')).backgroundColor"), 'rgb(18, 16, 13)')
  await capture('starter-form')
  win.setSize(900, 600)
  await until('innerWidth <= 900')
  await fits()
  await capture('starter-narrow')
  win.setSize(1280, 860)
  await until('innerWidth >= 1200')

  await clickText('Create tool')
  await until(`document.querySelector('.page-title')?.textContent.includes('is ready for your agent')`, 'result page')
  const folder = path.join(parent, 'Photo Prepper')
  for (const file of ['AGENTS.md', 'CLAUDE.md', 'DESIGN.md', 'server.mjs', 'public/tokens.css'])
    assert.ok(fs.existsSync(path.join(folder, file)), `${file} exists`)
  assert.ok(fs.readFileSync(path.join(folder, 'public/tokens.css'), 'utf8').includes('--color-brand: #c2410c'))
  const saved = new LibraryStore(root).list().find((tool) => tool.name === 'Photo Prepper')
  assert.ok(saved && saved.projectPath === folder && saved.port === port, 'registered with the shown folder and port')
  assert.match(await js(`document.querySelector('.starter-done').textContent`), /Added to your library/)
  await capture('starter-result')

  // Agent hand-off goes through IPC (stubbed here); Copy prompt reports back.
  const agentButton = await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Build with'))?.textContent || ''`)
  if (agentButton) {
    await clickText('Build with')
    await until(`!!document.querySelector('.starter-notice')`, 'agent notice')
    assert.ok(calls.some(([name, id]) => name === 'openAgent' && id === saved.id))
  }
  await clickText('Copy prompt')
  await until(`/Prompt copied|Copy this prompt/.test(document.querySelector('.starter-notice')?.textContent || '')`, 'copy notice')
  // Allow the desktop library watcher to flush its 400 ms notification
  // before the temporary profile is deleted during Electron shutdown.
  await pause(500)
  assert.equal(errors.length, 0, errors.join('\n'))
  console.log(`OK: Start a new tool creates, registers, and hands off in the real renderer${agentButton ? ` (${agentButton.trim()})` : ''}`)
}

app.on('browser-window-created', (_event, win) => {
  win.webContents.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message) })
  win.webContents.once('did-finish-load', () => run(win).then(() => finish(0)).catch((error) => { console.error(error); finish(1) }))
})
function finish(code) {
  app.once('quit', () => { fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(parent, { recursive: true, force: true }) })
  // The verdict for scripts/run-electron-smoke.mjs, which bounds a hung exit.
  console.log(`SMOKE_RESULT ${code === 0 ? 'pass' : 'fail'}`)
  app.exit(code)
}
require('../dist-electron/electron/main')
app.whenReady().then(() => {
  const handlers = {
    'onboarding:submit': (_event, input) => { submissions.push(input); return { appVersion: '9.9.9' } },
    'tools:pickFolder': () => project,
    'starter:chooseFolder': () => parent,
    'starter:openAgent': (_e, id, agent) => { calls.push(['openAgent', id, agent]); return { prompt: 'Read AGENTS.md and build the tool it describes. Keep the start command working after every change.' } },
    'system:openUrl': (_e, url) => { calls.push(['open', url]) },
  }
  for (const [channel, handler] of Object.entries(handlers)) { ipcMain.removeHandler(channel); ipcMain.handle(channel, handler) }
})
setTimeout(() => { console.error('Starter UI smoke timed out'); finish(1) }, 60000).unref()
