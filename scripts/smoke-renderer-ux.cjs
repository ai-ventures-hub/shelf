/** Renderer UX regression checks in an isolated Electron profile. Run after build.
 * Same isolation as smoke-compact-ui.cjs: a temp SHELF_DATA_ROOT and userData,
 * protocol/login-item registration stubbed, and process actions, logs, drafts,
 * and external navigation answered by fixture IPC. No tools actually execute.
 * SHELF_UI_CAPTURE_DIR optionally retains screenshots for visual review.
 */
const { app, ipcMain } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-renderer-ux-'))
process.env.SHELF_DATA_ROOT = root
app.setPath('userData', path.join(root, 'electron'))
app.setAsDefaultProtocolClient = () => true
app.setLoginItemSettings = () => {}
const { LibraryStore } = require('../dist-electron/shared/library-store')
const { DEFAULT_UI_PREFS } = require('../dist-electron/shared/types')
fs.writeFileSync(path.join(root, 'prefs.json'), JSON.stringify({ ...DEFAULT_UI_PREFS, gatewayBlockedToolIds: ['prior-block'], viewMode: 'grid', appearance: 'dark', uiMode: 'developer', globalShortcutEnabled: false, menuBarEnabled: false, closeToMenuBar: false, launchAtLogin: false, onboardingCompletedVersion: '2.0.0', windowBounds: { width: 1440, height: 900 } }))
const store = new LibraryStore(root)
const URL = 'http://127.0.0.1:4412'
store.save({ id: 'ux-0', name: 'Alpha Server', iconLucide: 'Server', iconBackground: '#7895ff', projectPath: root, launchCommand: 'echo fixture', url: URL, port: 4412, description: 'Serves a local page.', tags: [] })
store.save({ id: 'ux-1', name: 'Beta Script', agentAccess: [{ id: 'local-api', kind: 'http-api', entrypoint: URL, setupRequired: false }], projectPath: root, launchCommand: 'echo fixture', description: 'Runs once and exits.', tags: [] })
store.save({ id: 'ux-2', name: 'Gamma Broken', agentAccess: [{ id: 'command', kind: 'cli', entrypoint: 'echo', setupRequired: true }], projectPath: root, launchCommand: 'echo fixture', description: 'Fails to launch.', tags: [] })

let states = [{ toolId: 'ux-0', status: 'running', startedBy: { kind: 'gui' } }]
let drafts = [{ id: 'draft-1', name: 'Delta Draft', projectPath: root, launchCommand: 'npm run dev', envKeys: [], updatedAt: new Date().toISOString(), createdAt: new Date().toISOString() }]
let boardFails = true
let activity = []
let draftReadFails = false
let openGaps = []
let cursorFailed = false
let cursorConnected = false
const clientStatus = (configPath, extra = {}) => ({
  connected: true, matches: true, configPath, nodeOk: true, serverOk: true, ...extra,
})
const counts = { logs: 0, gaps: 0, suggestions: 0, receipts: 0 }
const calls = []
const startAnswers = {}
const newProject = path.join(root, 'new-project')
let finishRegister
const previousRun = {
  id: 'previous', toolId: 'ux-0', toolName: 'Alpha Server', launchCommand: 'echo fixture',
  startedAt: new Date(Date.now() - 3600000).toISOString(), outcome: 'stopped',
  durationMs: 125000, startedBy: { kind: 'gui' }, message: 'Stopped by user.',
}
let companionStatus = {
  enabled: false, running: false, url: null, bindAddress: null, port: 48620,
  interfaces: [], tailscaleDetected: false, certFingerprint: 'fixture',
  certificateWarning: 'The saved certificate does not cover this address. Replace it and trust the new certificate on your phone.',
  keepAwakeActive: false, connectedClients: 0, error: null, devices: [], pairing: null,
}
const errors = []
const fixtureLines = Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, toolId: 'ux-0', stream: 'stdout', text: `boot line ${i}`, at: new Date().toISOString() }))
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run(win) {
  const js = code => win.webContents.executeJavaScript(code, true)
  async function until(code, label = code) {
    for (let i = 0; i < 100; i++) { if (await js(code)) return; await pause(50) }
    throw Error(`Timed out: ${label} on ${await js('location.hash')} with focus on ${await js('document.activeElement?.className')}`)
  }
  async function press(keyCode, modifiers = []) {
    app.focus({ steal: true })
    win.focus()
    win.webContents.focus()
    await pause(30)
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
    await pause(60)
  }
  async function capture(name) {
    if (!process.env.SHELF_UI_CAPTURE_DIR) return
    await pause(150)
    fs.mkdirSync(process.env.SHELF_UI_CAPTURE_DIR, { recursive: true })
    fs.writeFileSync(path.join(process.env.SHELF_UI_CAPTURE_DIR, `${name}.png`), (await win.webContents.capturePage()).toPNG())
  }
  // Click a control once it is there and enabled; a slow CI runner gets to the
  // next step before the page does.
  const click = selector => until(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if (!el || el.disabled) return false; el.click(); return true })()`, `click ${selector}`)
  async function called(...expected) {
    for (let i = 0; i < 100 && calls.at(-1)?.[0] !== expected[0]; i++) await pause(50)
    assert.deepEqual(calls.at(-1), expected)
  }
  const active = () => js(`(() => { const a=document.activeElement; return a ? (a.getAttribute('aria-label') || a.id || a.textContent.trim()).slice(0,80) : '' })()`)

  // Library: title, sidebar names with counts.
  await until(`document.querySelectorAll('.tool-card').length===3`)
  await until(`document.title==='Library · Shelf'`, 'library document title')
  assert.equal(await js(`document.querySelector('.sidebar a[href="#/"]').getAttribute('aria-label')`), 'All tools, 3 tools')
  await until(`document.querySelector('.sidebar a[href="#/drafts"]')?.getAttribute('aria-label')==='Waiting for you, 1 draft'`, 'waiting count')
  await capture('library-dark')

  // Filter popover: focus moves in, Escape closes and returns focus.
  await js(`[...document.querySelectorAll('.filter-anchor > button')][0].click()`)
  await until(`document.activeElement?.id==='status-filter'`, 'filter focus')
  await js(`(() => { const el=document.getElementById('status-filter'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,'stopped'); el.dispatchEvent(new Event('change',{bubbles:true})) })()`)
  await press('Escape')
  await until(`!document.querySelector('.filter-popover') && document.activeElement?.closest('.filter-anchor')?.tagName==='DIV'`, 'filter closes to its button')
  assert.equal(await js(`!!document.querySelector('.active-filters')`), true)

  // Views start clean, and a route change focuses and names the new page.
  await click('.sidebar a[href="#/running"]')
  await until(`location.hash==='#/running' && document.title==='Running · Shelf'`, 'running title')
  await until(`document.activeElement?.tagName==='H1' && document.activeElement.textContent==='Running'`, 'h1 focus on route change')
  assert.equal(await js(`!!document.querySelector('.active-filters')`), false, 'a Stopped filter must not carry into Running')
  assert.equal(await js(`document.querySelectorAll('.tool-card').length`), 1)
  await click('.sidebar a[href="#/"]')
  await until(`location.hash.startsWith('#/') && document.querySelectorAll('.tool-card').length===3`)

  // Overflow menu keyboard: visible text is in the name; arrows, Home/End, Escape.
  const addFrom = `[...document.querySelectorAll('.overflow-menu-trigger')].find(b=>b.textContent.includes('Add from'))`
  assert.match(await js(`${addFrom}.getAttribute('aria-label')`), /^Add from/)
  await js(`${addFrom}.focus()`)
  await press('Down')
  await until(`document.activeElement?.getAttribute('role')==='menuitem'`, 'menu focus on open')
  assert.match(await active(), /Shared link/)
  await press('End')
  assert.match(await active(), /Bundle/)
  await press('Home')
  assert.match(await active(), /Shared link/)
  await press('Up')
  assert.match(await active(), /Bundle/, 'ArrowUp wraps to the last item')
  await press('Escape')
  await until(`!document.querySelector('[role=menu]') && document.activeElement?.classList.contains('overflow-menu-trigger')`, 'menu closes to trigger')

  // Card action failures are reported on the card; buttons are not stuck.
  await click('[aria-label="Launch Gamma Broken"]')
  await until(`[...document.querySelectorAll('.tool-card-error')].some(e=>e.textContent.includes('Could not launch Gamma Broken'))`, 'launch failure shown')
  assert.equal(await js(`document.querySelector('[aria-label="Launch Gamma Broken"]').disabled`), false)

  // A script that exits on its own says so and links to its output.
  win.webContents.send('process:update', { toolId: 'ux-1', status: 'stopped', exitCode: 0, message: 'Process exited cleanly.' })
  await until(`[...document.querySelectorAll('.tool-card')].some(c=>c.textContent.includes('Finished · exit 0') && c.querySelector('a[href="#/tools/ux-1/runs"]'))`, 'finished line')
  await capture('library-finished-and-error')

  // Idle Library makes no periodic reads (was 3 calls every 5 s).
  const before = { ...counts }
  await pause(6000)
  assert.deepEqual({ gaps: counts.gaps, suggestions: counts.suggestions, receipts: counts.receipts }, { gaps: before.gaps, suggestions: before.suggestions, receipts: before.receipts })
  assert.equal(counts.receipts, 0, 'receipts are read only on Recent')
  win.webContents.send('data:external-change', 'capability-gaps.json')
  await until(`true`)
  await pause(200)
  assert.ok(counts.gaps > before.gaps, 'a gaps file change refreshes the sidebar count')

  // Review a failed launch and a draft without actually running or registering anything.
  const ago = minutes => new Date(Date.now() - minutes * 60000).toISOString()
  const proposal = {
    ...drafts[0], projectPath: '/Users/you/Shelf Tools/delta', client: 'Claude Code',
    description: 'Validate invoices before exporting a batch.', capabilities: ['Review invoices'],
    remotePreview: true, envKeys: ['EXPORT_FORMAT'], port: 4400, updatedAt: ago(12),
  }
  drafts = [proposal]
  openGaps = [{ id: 'gap-a', capabilities: ['convert documents'], task: 'Convert documents to PDF', lastRequestedAt: ago(53), occurrenceCount: 2, reason: 'No local tool matched.' }]
  win.webContents.send('data:external-change', 'tool-drafts.json')
  win.webContents.send('data:external-change', 'capability-gaps.json')
  win.webContents.send('process:update', { toolId: 'ux-1', status: 'error', code: 'port_in_use', port: 4401, detail: 'Address in use.' })
  await click('.sidebar a[href="#/needs-you"]')
  await until("document.querySelector('.draft-card')?.textContent.includes('EXPORT_FORMAT') && document.querySelector('#inbox-gaps-title')")
  assert.match(await js("document.querySelector('.draft-card').textContent"), /paired with Shelf/)
  await until("document.querySelector('.sidebar a[href*=needs-you]')?.getAttribute('aria-label') === 'Needs you, 3 items'")
  await capture('needs-you')
  win.setSize(900, 600)
  await until('innerWidth <= 900')
  assert.equal(await js("document.querySelector('.review-page').scrollWidth <= document.querySelector('.review-page').clientWidth"), true)
  await capture('needs-you-narrow')
  win.setSize(1440, 900)
  await until('innerWidth >= 1200')
  await click('.inbox-row .btn-primary')
  await until("!document.querySelector('#inbox-errors-title')")
  await called('start', 'ux-1', { onPortConflict: 'reassign' })
  win.webContents.send('process:update', { toolId: 'ux-1', status: 'stopped' })
  openGaps = []
  win.webContents.send('data:external-change', 'capability-gaps.json')
  drafts = [{ ...proposal, updatedAt: ago(1), launchCommand: 'npm run revised' }]
  await click('.draft-card .btn-primary')
  await until("document.querySelector('.draft-card')?.textContent.includes('npm run revised')")
  await called('accept', proposal.id, proposal.updatedAt)
  await click('.draft-card .btn-primary')
  await until("document.querySelector('.empty-state')?.textContent.includes('All clear')")
  assert.equal(calls.filter(c => c[0] === 'accept').length, 2)
  draftReadFails = true
  win.webContents.send('data:external-change', 'tool-drafts.json')
  await until("document.querySelector('.review-page [role=alert]')?.textContent.includes('Could not load drafts')")
  assert.equal(await js("!!document.querySelector('.empty-state')"), false, 'load failures never report all clear')
  draftReadFails = false
  drafts = [proposal]
  await click('.review-page [role=alert] button')
  await until("!!document.querySelector('.sidebar a[href*=drafts]')")
  await click('.sidebar a[href="#/drafts"]')
  await until("!!document.querySelector('.draft-card .btn-quiet')")
  await click('.draft-card .btn-quiet')
  await until("!!document.querySelector('dialog[open]')")
  await press('Escape')
  await until("!document.querySelector('dialog[open]')")
  assert.equal(drafts.length, 1)
  await click('.draft-card .btn-quiet')
  await until("!!document.querySelector('dialog[open] .btn-danger')")
  drafts = [{ ...proposal, updatedAt: ago(1), launchCommand: 'npm run revised' }]
  await click('dialog[open] .btn-danger')
  await until("document.querySelector('.draft-card')?.textContent.includes('npm run revised')", 'reject keeps a newer draft')
  await click('.draft-card .btn-quiet')
  await until("!!document.querySelector('dialog[open] .btn-danger')")
  await click('dialog[open] .btn-danger')
  await until(`!document.querySelector('.sidebar a[href="#/drafts"]')`, 'sidebar Waiting item disappears after reject')
  await js("document.querySelectorAll('.toast-dismiss').forEach(button => button.click())")

  // Activity: an error is an error, not "Nothing recorded yet", and retry works.
  await js(`location.hash='#/activity'`)
  await until(`[...document.querySelectorAll('.warning-card')].some(e=>e.textContent.includes('Could not read activity'))`, 'activity error')
  assert.equal(await js(`document.body.textContent.includes('Nothing recorded yet')`), false)
  boardFails = false
  await js(`[...document.querySelectorAll('.warning-card button')].find(b=>b.textContent==='Try again').click()`)
  await until(`document.body.textContent.includes('Nothing recorded yet') && !document.querySelector('.warning-card')`, 'activity retry')

  const { buildMorningBoard } = require('../dist-electron/shared/morning-board')
  activity = buildMorningBoard({
    receipts: [previousRun, { ...previousRun, id: 'failed', toolId: 'ux-2', toolName: 'Gamma Broken', outcome: 'failed', startedAt: ago(4), startedBy: { kind: 'mcp', client: 'Codex' } },
      { ...previousRun, id: 'old', toolId: 'deleted', toolName: 'Old project', startedAt: ago(1700) }],
    clients: [{ kind: 'claude-code', lastSeenAt: ago(9) }], gaps: [], profiles: [], drafts: [], verifications: [],
  })
  win.webContents.send('data:external-change', 'receipts.json')
  await until("document.querySelectorAll('.activity-row').length===4")
  assert.equal(await js("document.querySelectorAll('a.activity-row').length"), 3, 'no broken tool links')
  win.webContents.send('app:focus-search')
  await until("document.activeElement?.getAttribute('aria-label') === 'Search activity'")
  await js("document.activeElement.blur()")
  await capture('activity')
  win.setSize(900, 600)
  await until('innerWidth <= 900')
  await capture('activity-narrow')
  const filter = (selector, value) => js(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    const search = el.type === 'search'
    Object.getOwnPropertyDescriptor(search ? HTMLInputElement.prototype : HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)})
    el.dispatchEvent(new Event(search ? 'input' : 'change', { bubbles:true }))
  })()`)
  await filter('[aria-label="Event type"]', 'launch')
  await filter('[aria-label="Source"]', 'codex')
  await until("document.querySelectorAll('.activity-row').length === 1 && document.querySelector('.activity-row').textContent.includes('Gamma Broken')")
  await filter('[aria-label="Search activity"]', 'alpha')
  await until("document.body.textContent.includes('No matching activity')")
  await click('.review-page .toolbar button')
  await filter('[aria-label="Search activity"]', 'alpha')
  await until("document.querySelectorAll('.activity-row').length===1")
  await click('a.activity-row')
  await until("document.querySelector('.run-output-select select')?.value === 'previous'", 'activity selects the exact run')
  win.setSize(1440, 900)
  await js("location.hash='#/activity'")
  await until("!!document.querySelector('.activity-row')")
  console.log('OK: inbox recovery, draft revision and confirmation, stale data, activity filters and exact run links')

  // Run output: pushed lines append without re-reading or remounting rows.
  await js(`location.hash='#/tools/ux-0/runs'`)
  await until(`document.querySelectorAll('.log-panel .log-line').length===30`, 'initial log read')
  await until(`document.title==='Alpha Server · Shelf'`, 'tool title')
  const readsAfterLoad = counts.logs
  await js(`document.querySelector('.log-panel .log-line').dataset.mark='first'`)
  for (let i = 0; i < 40; i++) win.webContents.send('logs:line', { id: `p${i}`, toolId: 'ux-0', stream: i % 5 ? 'stdout' : 'stderr', text: `pushed ${i}`, at: new Date().toISOString() })
  await until(`document.querySelectorAll('.log-panel .log-line').length===70`, 'pushed lines appended')
  assert.equal(counts.logs, readsAfterLoad, 'log bursts must not re-read the run')
  assert.equal(await js(`!!document.querySelector('[data-mark="first"]')`), true, 'existing rows keep their DOM nodes')
  win.webContents.send('process:update', { toolId: 'ux-0', status: 'stopping' })
  win.webContents.send('process:update', { toolId: 'ux-0', status: 'running', startedBy: { kind: 'gui' } })
  await pause(200)
  assert.equal(await js(`document.querySelectorAll('.log-panel .log-line').length`), 70, 'a status change must not reset output')
  assert.equal(await js(`!!document.querySelector('[data-mark="first"]')`), true)
  for (let i = 40; i < 640; i++) win.webContents.send('logs:line', { id: `p${i}`, toolId: 'ux-0', stream: 'stdout', text: `pushed ${i}`, at: new Date().toISOString() })
  await until(`document.querySelector('.log-earlier')?.textContent.includes('170 lines')`, 'render cap with show-earlier control')
  assert.equal(await js(`document.querySelectorAll('.log-panel .log-line').length`), 500)
  await click('.log-earlier')
  await until(`document.querySelectorAll('.log-panel .log-line').length===670 && !document.querySelector('.log-earlier')`, 'show earlier output')
  await capture('runs-output')

  // Reading earlier output: rows on screen stay put while a busy tool prints
  // far more than the window renders or the buffer keeps.
  const push = (from, to, extra) => { for (let i = from; i < to; i++) win.webContents.send('logs:line', { id: `p${i}`, toolId: 'ux-0', stream: 'stdout', text: `pushed ${i}`, at: new Date().toISOString(), ...extra }) }
  const reading = () => js(`(() => {
    const el = document.querySelector('.log-panel'), box = el.getBoundingClientRect()
    const row = [...el.querySelectorAll('.log-line')].find((line) => line.getBoundingClientRect().top >= box.top)
    return { text: row.querySelector('span').textContent, top: Math.round(row.getBoundingClientRect().top - box.top), bottom: Math.round(el.scrollHeight - el.scrollTop - el.clientHeight) }
  })()`)
  const waiting = (text) => until(`document.querySelector('.log-new')?.textContent===${JSON.stringify(text)}`, `${text} waiting`)
  assert.ok((await reading()).bottom <= 24, 'live output starts at the end')
  await js(`document.querySelector('.log-panel').scrollTop = 4000`)
  await pause(100)
  const place = await reading()
  push(640, 641)
  await waiting('1 new line')
  push(641, 4640)
  await waiting('3,000+ new lines')
  assert.deepEqual({ ...await reading(), bottom: 0 }, { ...place, bottom: 0 }, 'the row being read does not move')
  await capture('runs-paused')
  await click('.log-new')
  await until(`!document.querySelector('.log-new') && [...document.querySelectorAll('.log-line')].at(-1).textContent.includes('pushed 4639')`, 'the button shows the newest output')
  assert.ok((await reading()).bottom <= 24, 'and goes to it')
  push(4640, 4650)
  await until(`[...document.querySelectorAll('.log-line')].at(-1).textContent.includes('pushed 4649')`)
  assert.ok((await reading()).bottom <= 24, 'following resumes')
  assert.equal(await js(`!!document.querySelector('.log-new')`), false)

  // With a filter on, only matching new lines are counted.
  const filterOutput = (value) => js(`(() => { const el = document.querySelector('.log-filter-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await filterOutput('pushed 46')
  await until(`document.querySelector('.log-match-summary')?.textContent.includes('Showing 50 of 3000')`)
  await js(`document.querySelector('.log-panel').scrollTop = 0`)
  await pause(100)
  push(9000, 9005)
  push(4690, 4692)
  await waiting('2 new lines')
  await filterOutput('')
  await until(`!document.querySelector('.log-match-summary')`)

  // Earlier output is added above without moving the row being read.
  await js(`document.querySelector('.log-panel').scrollTop = 0`)
  await pause(100)
  const firstRowTop = () => js(`Math.round(document.querySelector('.log-line[data-mark="top"]').getBoundingClientRect().top)`)
  await js(`document.querySelector('.log-line').dataset.mark = 'top'`)
  const topBefore = await firstRowTop()
  const rowsBefore = await js(`document.querySelectorAll('.log-line').length`)
  await click('.log-earlier')
  await pause(100)
  assert.equal(await js(`document.querySelectorAll('.log-line').length`), rowsBefore + 500)
  assert.equal(await firstRowTop(), topBefore, 'showing earlier output keeps the place')

  // With following off, new output waits; a new run always replaces old output.
  await click('.log-follow input')
  push(4650, 4660)
  await waiting('10 new lines')
  await click('.log-new')
  await until(`!document.querySelector('.log-new') && [...document.querySelectorAll('.log-line')].at(-1).textContent.includes('pushed 4659')`)
  push(4660, 4665, { runId: 'run-a' })
  await waiting('5 new lines')
  await click('.log-new')
  await until(`!document.querySelector('.log-new')`)
  push(4665, 4668, { runId: 'run-b' })
  await until(`[...document.querySelectorAll('.log-line')].at(-1).textContent.includes('pushed 4667')`, 'a new run is not held back')
  await click('.log-follow input')
  assert.ok((await reading()).bottom <= 24)

  // Overview: live tail; confirm dialog uses verbs and keeps the tool on cancel.
  await js(`location.hash='#/tools/ux-0'`)
  await until(`!!document.querySelector('.log-tail') && document.querySelectorAll('.log-tail .log-line').length===8`, 'overview tail')
  win.webContents.send('process:update', {
    toolId: 'ux-0', status: 'running', startedBy: { kind: 'mcp', client: 'Codex' },
    startedAt: new Date(Date.now() - 600000).toISOString(), pid: 12345, port: 4412,
  })
  await until(`document.querySelector('.runtime-facts')?.textContent.includes('Codex')`)
  assert.equal(await js(`document.querySelector('.status-pill')?.dataset.status`), 'running')
  assert.equal(await js(`document.body.textContent.includes('Stopped · never launched')`), false)
  assert.equal(await js(`document.querySelectorAll('.log-tail time').length`), 8)
  assert.equal(await js(`document.querySelector('.log-tail').tabIndex`), 0)
  await until(`!!document.querySelector('.recent-runs .receipt-row')`)
  await js(`document.querySelector('h1').focus()`)
  await capture('tool-running')
  win.setSize(900, 600)
  await pause(200)
  assert.equal(await js(`document.documentElement.scrollWidth <= innerWidth`), true, 'detail fits minimum window')
  await capture('tool-narrow')
  await click('.recent-runs .receipt-row button')
  await until(`location.hash==='#/tools/ux-0/runs?run=previous' && document.querySelector('.run-output-select select')?.value==='previous'`)
  assert.equal(await js(`!!document.querySelector('.log-follow')`), false, 'a saved run cannot follow live output')
  await click('.tool-sections a[href="#/tools/ux-0"]')
  await until(`!!document.querySelector('.runtime-facts')`)
  win.setSize(1440, 900)
  await pause(200)
  await click('[aria-label="More actions"]')
  await until(`document.activeElement?.getAttribute('role')==='menuitem'`)
  await js(`[...document.querySelectorAll('[role=menuitem]')].find(b=>b.textContent==='Remove').click()`)
  await until(`!!document.querySelector('dialog[open][role=alertdialog]')`, 'confirm dialog')
  assert.deepEqual(await js(`[...document.querySelectorAll('dialog[open] .name-prompt-actions button')].map(b=>b.textContent)`), ['Keep tool', 'Remove'])
  assert.equal(await js(`document.activeElement.textContent`), 'Keep tool', 'the safe choice has initial focus')
  assert.equal(await js(`document.querySelector('dialog[open] .btn-danger')?.textContent`), 'Remove')
  await capture('confirm-remove')
  await js(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Keep tool').click()`)
  await until(`!document.querySelector('dialog[open]')`)
  assert.equal(await js(`location.hash`), '#/tools/ux-0')
  assert.ok(store.get('ux-0'), 'cancel keeps the tool')

  // Quick Open: open a running tool in the browser; failures become toasts.
  win.webContents.send('app:quick-open')
  await until(`!!document.querySelector('.quick-open-input')`)
  await js(`(() => { const el=document.querySelector('.quick-open-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'browser'); el.dispatchEvent(new Event('input',{bubbles:true})) })()`)
  await until(`[...document.querySelectorAll('.quick-open-row')].some(r=>r.textContent.includes('Open Alpha Server in browser'))`, 'open-in-browser action')
  await js(`[...document.querySelectorAll('.quick-open-row')].find(r=>r.textContent.includes('Open Alpha Server in browser')).click()`)
  await until(`!document.querySelector('.quick-open-input')`)
  await called('open', URL)
  win.webContents.send('app:quick-open')
  await until(`!!document.querySelector('.quick-open-input')`)
  await js(`(() => { const el=document.querySelector('.quick-open-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Gamma'); el.dispatchEvent(new Event('input',{bubbles:true})) })()`)
  await until(`document.querySelector('.quick-open-row.is-active')?.textContent.includes('Gamma Broken')`)
  await js(`document.querySelector('.quick-open-input').focus()`)
  await press('Enter', ['meta'])
  await until(`[...document.querySelectorAll('.toast[data-tone=error]')].some(t=>t.textContent.includes('Could not launch Gamma Broken'))`, 'quick open failure toast')
  await capture('toast-error')

  // Confirmed removal deletes and returns to the library.
  await click('[aria-label="More actions"]')
  await until(`!!document.querySelector('[role=menu]')`)
  await js(`[...document.querySelectorAll('[role=menuitem]')].find(b=>b.textContent==='Remove').click()`)
  await until(`!!document.querySelector('dialog[open][role=alertdialog]')`)
  await js(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Remove').click()`)
  await until(`location.hash==='#/' && document.querySelectorAll('.tool-card').length===2`, 'confirmed removal')

  // Light theme renders the same views.
  await js(`window.shelf.updatePrefs({appearance:'light'})`)
  win.webContents.reload()
  await until(`document.documentElement.dataset.theme==='light' && document.querySelectorAll('.tool-card').length===2`)
  await capture('library-light')
  await js(`location.hash='#/tools/ux-2'`)
  await until(`!!document.querySelector('.runtime-facts')`)
  assert.equal(await js(`document.querySelector('.status-pill').dataset.status`), 'stopped')
  assert.equal(await js(`!!document.querySelector('.recent-runs')`), false)
  await capture('tool-stopped')
  // The snapshot has to agree with the push: a library refresh that finishes
  // later reads it, and on a slow CI runner that put the tool back to stopped.
  const failedState = {
    toolId: 'ux-2', status: 'error', code: 'port_in_use', message: 'Port 4412 is busy.',
    detail: 'Port 4412 is busy.', exitCode: 1, port: 4412,
  }
  states = [...states.filter(state => state.toolId !== 'ux-2'), failedState]
  win.webContents.send('process:update', failedState)
  await until(`!!document.querySelector('.warning-card .btn-primary') && !!document.querySelector('.log-tail')`)
  assert.equal(await js(`document.querySelector('.warning-card .btn-primary').textContent`), 'Launch on a free port')
  assert.equal(await js(`document.querySelectorAll('.remedy-detail').length`), 1)
  await capture('tool-error')

  // Settings and AI clients use only this profile and local fixture IPC.
  await js("location.hash='#/settings'")
  await until("!!document.querySelector('#idle-stop-minutes')")
  await capture('settings-light')
  await click('.sidebar a[href="#/activity"]')
  await until("document.querySelectorAll('.activity-row').length === 4")
  await capture('activity-light')
  await click('.sidebar a[href="#/settings"]')
  await until("!!document.querySelector('#idle-stop-minutes')")
  await click('.settings-group .setting-switch input')
  await until("document.querySelector('#idle-stop-minutes').disabled")
  await click('.settings-group .detail-link')
  await until("document.querySelector('.agent-permissions input')?.disabled")
  await click('.agent-permissions .detail-link')
  await until("!!document.querySelector('#idle-stop-minutes')")
  await click('.settings-group .setting-switch input')
  await until("!document.querySelector('#idle-stop-minutes').disabled")
  const section = async id => {
    await click(`.settings-page a[href="#/settings?section=${id}"]`)
    await until(`document.querySelector('.settings-page a[aria-current=page]')?.href.endsWith('section=${id}')`)
  }
  await section('appearance')
  await click('.appearance-card:last-child input')
  await until("document.documentElement.dataset.theme==='dark'")
  await capture('appearance')
  await section('shortcuts')
  assert.equal(await js("document.querySelector('#shortcut').disabled"), true)
  await capture('shortcuts')
  await section('updates')
  await section('advanced')
  await section('general')
  await capture('general')
  await click('.settings-group .detail-link')
  await until("document.querySelectorAll('.mcp-client-row[data-state=connected]').length===2")
  assert.equal(await js("document.querySelectorAll('.mcp-client-row[data-state=configured]').length"), 1)
  assert.equal(await js("document.querySelectorAll('.agent-permissions input').length"), 1, 'CLI-only tools are not gateway switches')
  await capture('connections')
  await click('.agent-permissions input')
  await until("!document.querySelector('.agent-permissions input').checked")
  const savedPrefs = () => JSON.parse(fs.readFileSync(path.join(root, 'prefs.json')))
  assert.deepEqual(savedPrefs().gatewayBlockedToolIds, ['prior-block', 'ux-1'])
  await click('.agent-permissions input')
  await until("document.querySelector('.agent-permissions input').checked")
  assert.deepEqual(savedPrefs().gatewayBlockedToolIds, ['prior-block'])
  cursorFailed = true
  await click('.mcp-overview-aside button')
  await until("!!document.querySelector('.mcp-client-row[data-state=error]')")
  assert.equal(await js("document.querySelectorAll('.mcp-client-row[data-state=connected]').length"), 2)
  cursorFailed = false
  await click('.mcp-client-row[data-state=error] .btn-primary')
  await until("!!document.querySelector('.mcp-client-row[data-state=disconnected]')")
  assert.equal(calls.some(c => c[0] === 'connect-cursor'), false, 'status retry is read-only')
  await click('.mcp-client-row[data-state=disconnected] .btn-primary')
  await until("!!document.querySelector('.mcp-client-row[data-state=restart]')")
  assert.equal(calls.filter(c => c[0] === 'connect-cursor').length, 1)
  await click('[aria-label="Cursor actions"]')
  await click('.mcp-client-row .overflow-menu-item.is-danger')
  await until("!!document.querySelector('dialog[open]')")
  await press('Escape')
  await until("!document.querySelector('dialog[open]')")
  assert.equal(calls.some(c => c[0] === 'disconnect-cursor'), false)
  await click('.mcp-advanced-toggle')
  await until("document.querySelector('.mcp-advanced-body').textContent.includes('.claude.json')")
  await click('.mcp-guide-tab:nth-child(3)')
  assert.ok(await js("document.querySelector('.mcp-advanced-guides pre').textContent.includes('mcp_servers.shelf')"))
  win.setSize(900, 600)
  await until("innerWidth <= 900")
  assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true)
  await capture('connections-narrow')
  await click('.agent-permissions .detail-link')
  await until("!!document.querySelector('.settings-columns')")
  assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true)
  await capture('settings-narrow')
  await click('[name="experience"]')
  await until("!document.querySelector('.settings-page a[href*=advanced]')")
  await click('.settings-group .detail-link')
  await until("document.querySelectorAll('.mcp-client-row').length===3")
  assert.equal(await js("!!document.querySelector('.mcp-advanced-toggle')"), false)
  console.log('OK: settings modes, theme selection, gateway scope, independent connection checks, read-only retry and disconnect confirmation')

  // Address-change recovery requires explicit confirmation and updates status.
  await js(`location.hash='#/settings?section=companion'`)
  await until(`!!document.querySelector('.warning-card[role=alert] button')`, 'certificate warning action')
  win.setSize(900, 600)
  await pause(150)
  assert.equal(await js(`document.documentElement.scrollWidth<=innerWidth`), true, 'certificate recovery fits the minimum window')
  await click('.warning-card[role=alert] button')
  await until(`!!document.querySelector('dialog[open]')`)
  await js(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Keep certificate').click()`)
  await until(`!document.querySelector('dialog[open]')`)
  assert.equal(calls.some(c => c[0] === 'replace-certificate'), false)
  await click('.warning-card[role=alert] button')
  await until(`!!document.querySelector('dialog[open]')`)
  await js(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Replace certificate').click()`)
  await until(`!document.querySelector('.warning-card[role=alert]')`, 'replacement clears the warning')
  assert.equal(calls.filter(c => c[0] === 'replace-certificate').length, 1)

  // Colors are typed one key at a time, and #1e9 is a color on the way to #1e90ff.
  await js(`location.hash='#/tools/ux-2/edit'`)
  await until(`!!document.querySelector('#iconColor') && !!document.querySelector('#env')`)
  await js(`document.querySelectorAll('.tool-editor details').forEach(d => { d.open = true })`)
  // Leaving a field sends no blur event while another app has the keyboard, so
  // the page is told it has focus whatever else is happening on this machine.
  win.webContents.debugger.attach('1.3')
  await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  const type = async (id, text) => {
    await js(`(() => { const el=document.getElementById('${id}'); el.focus(); el.select() })()`)
    win.webContents.focus()
    win.webContents.delete()
    // A busy machine can take a while to deliver the key.
    await until(`document.getElementById('${id}').value===''`, `${id} is cleared`)
    await pause(50)
    assert.equal(await js(`document.getElementById('${id}').value`), '', 'a cleared field stays empty while it is edited')
    for (const char of text) { win.webContents.insertText(char); await pause(20) }
  }
  const valueOf = id => js(`document.getElementById('${id}').value`)
  await type('iconColor', '#1e90ff')
  assert.equal(await valueOf('iconColor'), '#1e90ff')
  await type('iconBackground', '#1e9')
  assert.equal(await valueOf('iconBackground'), '#1e9', 'shorthand is not expanded mid-edit')
  await js(`document.activeElement.blur()`)
  await until(`document.getElementById('iconBackground').value==='#11ee99'`)
  win.webContents.debugger.detach()

  // A pasted .env file: a line that is not a variable blocks the save by number.
  await js(`(() => { const el=document.getElementById('env'); el.focus(); el.select() })()`)
  await win.webContents.insertText('API_KEY=abc\n# staging key\nexport FOO=bar\noops')
  await until(`document.getElementById('env').value.endsWith('oops')`)
  await click('.tool-editor button[type=submit]')
  await until(`document.querySelector('.tool-editor .warning-card')?.textContent.includes('line 4')`)
  await capture('env-invalid')
  assert.equal(store.get('ux-2').env, undefined)
  await js(`(() => { const el=document.getElementById('env'); el.focus(); el.setSelectionRange(el.value.length-5, el.value.length) })()`)
  win.webContents.delete()
  await until(`document.getElementById('env').value.endsWith('bar')`)
  await click('.tool-editor button[type=submit]')
  await until(`location.hash==='#/tools/ux-2'`, 'saved')
  const edited = store.get('ux-2')
  assert.deepEqual(edited.env, { API_KEY: 'abc', FOO: 'bar' })
  assert.deepEqual([edited.iconColor, edited.iconBackground], ['#1e90ff', '#11ee99'])
  console.log('OK: typed colors and pasted environment variables are saved as entered')

  // The tool is saved elsewhere while its form has edits.
  const elsewhere = changes => {
    store.save({ ...store.get('ux-2'), ...changes })
    win.webContents.send('data:external-change', 'library.json')
  }
  const fill = (id, value) => js(`(() => { const el=document.getElementById('${id}'); Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})) })()`)
  const saveDisabled = () => js(`document.querySelector('.tool-editor button[type=submit]').disabled`)
  await js(`location.hash='#/tools/ux-2/edit'`)
  await until(`!!document.querySelector('#description')`)
  await fill('description', 'My words')
  elsewhere({ port: 4555, url: 'http://localhost:4555' })
  await until(`document.querySelector('.edit-conflicts')?.textContent.includes('Local URL and port')`, 'a change to another setting is merged')
  assert.deepEqual([await valueOf('description'), await valueOf('port')], ['My words', '4555'])
  assert.equal(await saveDisabled(), false, 'nothing to decide, so it can be saved')
  await capture('edit-merged')
  elsewhere({ description: 'Their words', launchCommand: 'npm run theirs', notes: 'Their note' })
  await until(`document.querySelectorAll('.edit-conflicts li').length===1`, 'only the setting both changed is asked about')
  assert.deepEqual([await valueOf('description'), await valueOf('launchCommand')], ['My words', 'npm run theirs'])
  assert.equal(await saveDisabled(), true)
  await fill('name', 'My name')
  elsewhere({ name: 'Their name' })
  await until(`document.querySelectorAll('.edit-conflicts li').length===2`, 'an unsettled choice survives another change')
  win.setSize(1280, 860)
  await until('innerWidth >= 1200')
  await capture('edit-conflicts')
  win.setSize(900, 600)
  await until('innerWidth <= 900')
  await capture('edit-conflicts-narrow')
  assert.equal(await js(`(() => { const card=document.querySelector('.edit-conflicts').getBoundingClientRect(); return [...document.querySelectorAll('.edit-conflicts li')].every(li => li.getBoundingClientRect().bottom <= card.bottom) })()`), true, 'both choices are visible in the smallest window')
  assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true)
  win.setSize(1440, 900)
  await click('[aria-label="Use latest: Name"]')
  await until(`document.getElementById('name').value==='Their name' && document.querySelectorAll('.edit-conflicts li').length===1`)
  assert.equal(await js(`document.activeElement.classList.contains('edit-conflicts')`), true, 'focus stays with the choices')
  await click('[aria-label="Keep mine: Description"]')
  await until(`!document.querySelector('.edit-conflicts li') && !document.querySelector('.tool-editor button[type=submit]').disabled`)
  await click('.tool-editor button[type=submit]')
  await until(`location.hash==='#/tools/ux-2'`, 'saved after the choices')
  const settled = store.get('ux-2')
  assert.deepEqual([settled.name, settled.description, settled.launchCommand, settled.notes, settled.port], ['Their name', 'My words', 'npm run theirs', 'Their note', 4555])

  // A save that loses the race says so, then merges and can be repeated.
  await js(`location.hash='#/tools/ux-2/edit'`)
  await until(`!!document.querySelector('#description')`)
  await fill('description', 'Second words')
  await pause(100)
  store.save({ ...store.get('ux-2'), favorite: true })
  await click('.tool-editor button[type=submit]')
  await until(`location.hash==='#/tools/ux-2' || document.querySelector('.edit-conflicts')?.textContent.includes('Favorite')`, 'the refused save merges')
  if (await js(`location.hash`) !== '#/tools/ux-2') { await click('.tool-editor button[type=submit]'); await until(`location.hash==='#/tools/ux-2'`, 'saved on the second try') }
  assert.deepEqual([store.get('ux-2').description, store.get('ux-2').favorite], ['Second words', true])

  // Discarding still asks first.
  await js(`location.hash='#/tools/ux-2/edit'`)
  await until(`!!document.querySelector('#description')`)
  await fill('description', 'Third words')
  elsewhere({ description: 'Final words' })
  await until(`document.querySelectorAll('.edit-conflicts li').length===1`)
  await js(`[...document.querySelectorAll('.edit-conflicts button')].find(b=>b.textContent==='Discard my edits').click()`)
  await click('dialog[open] .btn-danger')
  await until(`document.getElementById('description').value==='Final words' && !document.querySelector('.edit-conflicts')`)
  store.save({ ...store.get('ux-2'), name: 'Gamma Broken', favorite: false, launchCommand: edited.launchCommand, port: edited.port, url: edited.url, notes: edited.notes, description: edited.description })
  win.webContents.send('data:external-change', 'library.json')
  await until(`document.getElementById('name').value==='Gamma Broken'`)
  console.log('OK: edits merge with changes saved elsewhere, and real conflicts are settled one by one')

  // Quick Open closes before the launch ends, and a failed launch resolves
  // with an error state, so the toast is the only sign of it.
  startAnswers['ux-2'] = () => ({ toolId: 'ux-2', status: 'error', message: 'Fixture port 4412 is busy.' })
  win.webContents.send('app:quick-open')
  await until(`!!document.querySelector('.quick-open-input')`)
  await js(`(() => { const el=document.querySelector('.quick-open-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Gamma'); el.dispatchEvent(new Event('input',{bubbles:true})) })()`)
  await until(`document.querySelector('.quick-open-row.is-active')?.textContent.includes('Gamma Broken')`)
  await js(`document.querySelector('.quick-open-input').focus()`)
  await press('Enter', ['meta'])
  await until(`[...document.querySelectorAll('.toast[data-tone=error]')].some(t=>t.textContent.includes('Could not launch Gamma Broken') && t.textContent.includes('Fixture port 4412 is busy'))`, 'a failed launch is reported')

  // A launch still running on one tool leaves the next tool's page usable.
  const launchButton = `[...document.querySelectorAll('.btn')].find(b=>/^(Launch|Retry launch)$/.test(b.textContent.trim()))`
  let finishLaunch
  startAnswers['ux-1'] = () => new Promise((resolve, reject) => { finishLaunch = () => reject(new Error('Beta could not start.')) })
  await js(`location.hash='#/tools/ux-1'`)
  await until(`document.querySelector('h1')?.textContent.includes('Beta Script') && ${launchButton} && !${launchButton}.disabled`)
  await js(`${launchButton}.click()`)
  await until(`${launchButton}.disabled`)
  for (let i = 0; i < 100 && !finishLaunch; i++) await pause(50)
  await js(`location.hash='#/tools/ux-2'`)
  await until(`document.querySelector('h1')?.textContent.includes('Gamma Broken') && !!${launchButton}`)
  assert.equal(await js(`${launchButton}.disabled`), false, 'the next tool can be launched')
  finishLaunch()
  await pause(300)
  assert.equal(await js(`document.body.innerText.includes('Beta could not start')`), false, 'and does not show the first one\'s error')

  // Selecting text past a dialog's edge keeps it open; a click outside closes it.
  await click('[aria-label="More actions"]')
  await until(`!!document.querySelector('[role=menu]')`)
  await js(`[...document.querySelectorAll('[role=menuitem]')].find(b=>b.textContent==='Remove').click()`)
  await until(`!!document.querySelector('dialog[open][role=alertdialog]')`)
  const inside = await js(`(() => { const r=document.querySelector('dialog[open] h2').getBoundingClientRect(); return {x:Math.round(r.x+4),y:Math.round(r.y+r.height/2)} })()`)
  const mouse = (type, at) => win.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, ...at })
  await js(`window.__clicks=0; document.querySelector('dialog[open]').addEventListener('click', e => { if (e.target===e.currentTarget) window.__clicks++ })`)
  mouse('mouseDown', inside); mouse('mouseMove', { x: 20, y: 20 }); mouse('mouseUp', { x: 20, y: 20 })
  await until(`window.__clicks===1`, 'releasing outside clicks the backdrop')
  await pause(200)
  assert.equal(await js(`!!document.querySelector('dialog[open]')`), true, 'a selection that ends outside keeps the dialog')
  mouse('mouseDown', { x: 20, y: 20 }); mouse('mouseUp', { x: 20, y: 20 })
  await until(`!document.querySelector('dialog[open]')`, 'a click outside closes the dialog')

  // Add and run: the library lists the new tool while its setup still runs.
  await js(`location.hash='#/tools/new'`)
  await until(`!!document.querySelector('.project-drop button')`)
  await click('.project-drop button')
  await until(`!!document.querySelector('.project-review')`)
  await js(`[...document.querySelectorAll('.project-review button')].find(b=>b.textContent.trim()==='Add and run').click()`)
  await until(`!!document.querySelector('.sidebar a[href="#/"]')?.getAttribute('aria-label')?.includes('3 tools')`, 'the library picked up the new tool')
  await pause(200)
  assert.equal(await js(`!!document.querySelector('.project-review') && !document.body.innerText.includes('already registered')`), true, 'progress stays on screen')
  finishRegister()
  await until(`location.hash==='#/tools/ux-new'`, 'the finished tool opens')
  console.log('OK: failed Quick Open launches, independent tool pages, text selection in dialogs, and Add and run progress')

  assert.equal(errors.length, 0, errors.join('\n'))
  console.log('OK: route focus and titles, filter and menu keyboard access, clean views, card failures, finished scripts, push refresh, shared drafts, activity errors, streamed output, confirm dialog, Quick Open actions and toasts')
}

app.on('browser-window-created', (_event, win) => {
  win.webContents.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message) })
  win.webContents.once('did-finish-load', () => run(win).then(() => finish(0)).catch(error => { console.error(error); finish(1) }))
})
function finish(code) {
  app.once('quit', () => fs.rmSync(root, { recursive: true, force: true }))
  // The verdict for scripts/run-electron-smoke.mjs, which bounds a hung exit.
  console.log(`SMOKE_RESULT ${code === 0 ? 'pass' : 'fail'}`)
  app.exit(code)
}
require('../dist-electron/electron/main')
app.whenReady().then(() => {
  const handlers = {
    'system:mcpServerPath': () => '/Fixture/Shelf/server.js',
    'mcpClients:detect': () => ['claude', 'claude-code', 'cursor', 'codex'].map(kind => ({ kind, installed: kind !== 'claude-code' })),
    'claude:status': () => clientStatus('~/claude_desktop_config.json', { claudeLoaded: true, lastSeenAt: new Date(Date.now() - 120000).toISOString() }),
    'claudeCode:status': () => clientStatus('~/.claude.json', { lastSeenAt: new Date(Date.now() - 3600000).toISOString() }),
    'codex:status': () => clientStatus('~/.codex/config.toml', { lastSeenAt: new Date().toISOString() }),
    'cursor:status': () => {
      if (cursorFailed) throw Error('Fixture status unavailable')
      return clientStatus('~/.cursor/mcp.json', { connected: cursorConnected, matches: cursorConnected })
    },
    'cursor:connect': () => {
      calls.push(['connect-cursor'])
      cursorConnected = true
      return { status: clientStatus('~/.cursor/mcp.json') }
    },
    'cursor:disconnect': () => {
      calls.push(['disconnect-cursor'])
      cursorConnected = false
      return { status: clientStatus('~/.cursor/mcp.json', { connected: false, matches: false }) }
    },
    'tools:health': () => [],
    'process:states': () => states,
    'process:logs': () => { counts.logs++; return fixtureLines },
    'capabilityGaps:list': () => { counts.gaps++; return openGaps },
    'capabilityGaps:suggestions': () => { counts.suggestions++; return [] },
    'receipts:list': (_e, opts) => { counts.receipts++; return opts?.toolId === previousRun.toolId ? [previousRun] : [] },
    'drafts:list': () => {
      if (draftReadFails) throw Error('Draft read failed.')
      return drafts
    },
    'drafts:accept': (_e, id, revision) => {
      calls.push(['accept', id, revision])
      if (revision !== drafts.find(d => d.id === id)?.updatedAt) throw Error('Draft revision changed.')
      drafts = drafts.filter(d => d.id !== id)
      return { outcome: 'saved' }
    },
    'drafts:reject': (_e, id, revision) => {
      if (revision !== drafts.find(d => d.id === id)?.updatedAt) throw Error('Draft revision changed.')
      drafts = drafts.filter(d => d.id !== id)
    },
    'activity:board': () => { if (boardFails) throw new Error('Fixture board is unavailable.'); return activity },
    'process:start': (_e, id, options) => {
      calls.push(['start', id, options])
      if (startAnswers[id]) return startAnswers[id]()
      if (id === 'ux-2') throw new Error('Fixture launch refused.')
      return { toolId: id, status: 'running' }
    },
    'tools:pickFolder': () => newProject,
    'tools:registerProject': async (_e, folder, options) => {
      const result = { outcome: 'saved', autoRunnable: true, autoRunReason: '', setupNeeds: [], issues: [], created: true, suggestion: { projectPath: folder, name: 'New Project', launchCommand: 'echo fixture' } }
      if (options?.dryRun) return result
      const tool = store.save({ id: 'ux-new', name: 'New Project', projectPath: folder, launchCommand: 'echo fixture', tags: [] })
      await new Promise(resolve => { finishRegister = resolve })
      return { ...result, tool }
    },
    'process:stop': (_e, id) => { calls.push(['stop', id]); return { toolId: id, status: 'stopped' } },
    'system:openUrl': (_e, url) => { calls.push(['open', url]) },
    'companion:status': () => companionStatus,
    'companion:replaceCertificate': () => {
      calls.push(['replace-certificate'])
      companionStatus = { ...companionStatus, certificateWarning: null, certFingerprint: 'replacement-fixture' }
      return companionStatus
    },
  }
  for (const [channel, handler] of Object.entries(handlers)) { ipcMain.removeHandler(channel); ipcMain.handle(channel, handler) }
})
setTimeout(() => { console.error('Renderer UX smoke timed out'); finish(1) }, 90000).unref()
