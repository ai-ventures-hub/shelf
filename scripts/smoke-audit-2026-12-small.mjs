/**
 * Regressions for the smaller findings of the December 29, 2026 audit. Each
 * check stands alone. Temporary data roots and repositories only. The
 * interface findings are covered by smoke-renderer-ux and smoke-design-team-ui.
 * Requires: npx tsc -p tsconfig.electron.json && npm run mcp:build
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import Module, { createRequire } from 'node:module'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const require = createRequire(import.meta.url)
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = (name) => require(`../dist-electron/shared/${name}.js`)
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-audit-small-')))
const temp = (name) => fs.mkdtempSync(path.join(root, `${name}-`))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const { LibraryStore } = dist('library-store')
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const addTool = (store, fields) => store.save({ id: '', tags: [], capabilities: [], agentAccess: [], favorite: false, launchCommand: 'true', createdAt: '', updatedAt: '', ...fields })
const freePort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)) })
})
const listen = (server, port = 0) => new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server.address().port)))
const within = (work, ms, label) => Promise.race([work, sleep(ms).then(() => { throw new Error(`Timed out: ${label}`) })])
async function connectMcp(dataRoot, env = {}) {
  const transport = new StdioClientTransport({ command: process.execPath, args: [path.join(repo, 'dist-mcp/mcp/server.js')], env: { ...process.env, SHELF_DATA_ROOT: dataRoot, ...env }, stderr: 'ignore' })
  const client = new Client({ name: 'audit-smoke', version: '1.0.0' })
  await client.connect(transport)
  return { client, call: (name, args) => client.callTool({ name, arguments: args }) }
}
const failures = []
async function check(name, run) {
  try { await run(); console.log(`OK: ${name}`) }
  catch (err) { failures.push(name); console.error(`FAIL: ${name}\n  ${String(err?.message || err).split('\n').slice(0, 14).join('\n  ')}`) }
}

// Catalog URLs must be https, so git is told where those addresses really are.
fs.writeFileSync(path.join(root, 'gitconfig'), `[user]\n\tname = Smoke\n\temail = smoke@example.test\n[init]\n\tdefaultBranch = main\n[url "${root}/remotes/"]\n\tinsteadOf = https://ex.test/\n`)
fs.writeFileSync(path.join(root, 'git'), '#!/bin/sh\nexport GIT_ALLOW_PROTOCOL=file:https\nexec git "$@"\n', { mode: 0o755 })
process.env.GIT_CONFIG_GLOBAL = path.join(root, 'gitconfig')
process.env.GIT_CONFIG_NOSYSTEM = '1'
process.env.SHELF_GIT_BINARY = path.join(root, 'git')
fs.mkdirSync(path.join(root, 'remotes'))

// A real streamable-HTTP MCP server that keeps sessions in memory, as a tool would.
const MCP_SERVER = `
const http = require('node:http'), { randomUUID } = require('node:crypto')
const from = require('node:module').createRequire(process.env.REPO + '/package.json')
const { McpServer } = from('@modelcontextprotocol/sdk/server/mcp.js')
const { StreamableHTTPServerTransport } = from('@modelcontextprotocol/sdk/server/streamableHttp.js')
const sessions = new Map()
http.createServer(async (req, res) => {
  const id = req.headers['mcp-session-id']
  if (id && !sessions.has(id)) { res.writeHead(Number(process.env.UNKNOWN)); return res.end('No such session') }
  let transport = sessions.get(id)
  if (!transport) {
    transport = new StreamableHTTPServerTransport({ sessionIdGenerator: randomUUID, onsessioninitialized: (sid) => sessions.set(sid, transport) })
    const server = new McpServer({ name: 'fixture', version: '1' })
    server.registerTool('pid', { description: 'pid' }, async () => ({ content: [{ type: 'text', text: 'pid ' + process.pid }] }))
    await server.connect(transport)
  }
  await transport.handleRequest(req, res)
}).listen(Number(process.env.PORT), '127.0.0.1', () => console.log('ready'))`

try {
  await check('an MCP tool works again right after its server restarts', async () => {
    for (const unknown of [404, 400]) {
      const dataRoot = temp('session'), project = temp('session-tool')
      fs.writeFileSync(path.join(project, 'server.js'), MCP_SERVER)
      const port = await freePort()
      const store = new LibraryStore(dataRoot)
      const env = { REPO: repo, UNKNOWN: String(unknown) }
      const tool = addTool(store, { name: 'Sessions', projectPath: project, launchCommand: 'node server.js', port, env, agentAccess: [{ id: 'mcp', kind: 'mcp', transport: 'streamable-http', entrypoint: `http://127.0.0.1:${port}/mcp`, setupRequired: false }] })
      const { ProcessManager } = dist('process-manager')
      const processes = new ProcessManager(store, { receipts: new (dist('receipt-store').ReceiptStore)(dataRoot) })
      const session = await connectMcp(dataRoot)
      const pid = async () => {
        const result = await session.call('shelf_use_tool', { id: tool.id, name: 'pid', arguments: {} })
        return JSON.stringify(result.content).match(/pid (\d+)/)?.[1] || assert.fail(`${unknown}: ${JSON.stringify(result.content)}`)
      }
      try {
        assert.equal((await processes.start(tool.id, { openUrlWhenReady: false })).status, 'running')
        const first = await pid()
        assert.equal(await pid(), first)
        assert.equal((await processes.restart(tool.id)).status, 'running')
        assert.notEqual(await pid(), first, 'the restarted server answers')
      } finally {
        await session.client.close()
        await processes.stopAll('Smoke done.', { scope: 'local' })
      }
    }
  })

  await check('a request to an endpoint that never stops talking ends at the time limit', async () => {
    const { requestToolHttp } = dist('tool-connect')
    const server = http.createServer((req, res) => {
      if (req.url === '/silent') return
      if (req.url === '/quick') return res.end('done')
      const timer = setInterval(() => res.write('tick\n'), 50)
      res.on('close', () => clearInterval(timer))
    })
    const port = await listen(server)
    const access = { id: 'a', kind: 'http-api', entrypoint: `http://127.0.0.1:${port}/`, setupRequired: false }
    try {
      const stream = await within(requestToolHttp(access, { path: '/stream', timeoutMs: 600 }), 5_000, 'the streaming request returns')
      assert.equal(stream.status, 200)
      assert.equal(stream.truncated, true)
      assert.match(stream.body, /^tick\ntick\n/, 'what arrived is returned')
      await assert.rejects(within(requestToolHttp(access, { path: '/silent', timeoutMs: 300 }), 5_000, 'silent'), /did not answer in time/)
      assert.deepEqual(await requestToolHttp(access, { path: '/quick', timeoutMs: 5_000 }).then((r) => [r.body, r.truncated]), ['done', false])
    } finally { server.closeAllConnections(); server.close() }
  })

  await check('an agent that saves back what it read keeps every masked value', async () => {
    const dataRoot = temp('masked')
    const store = new LibraryStore(dataRoot)
    const fields = {
      name: 'Lab', projectPath: temp('masked-tool'), launchCommand: 'TOKEN=abcdef012345 node s.js', notes: 'password=hunter2hunter2', tags: ['dashboard', 'plain'],
      url: 'http://localhost:8888/lab?token=abcdef0123456789', env: { MODULE: 'dashboard' },
      agentAccess: [{ id: 'one', kind: 'cli', entrypoint: 'python3 dashboard.py list', setupRequired: false, notes: 'Runs dashboard' }, { id: 'two', kind: 'cli', entrypoint: 'ls *** here', setupRequired: false }],
    }
    const saved = addTool(store, fields)
    const session = await connectMcp(dataRoot)
    try {
      const shown = JSON.parse((await session.call('shelf_get_tool', { id: saved.id })).content[0].text).tool
      assert.ok(shown.url.includes('***') && shown.agentAccess[0].entrypoint.includes('***'), 'the fixture is masked')
      const { name, url, notes, tags, env, launchCommand, agentAccess } = shown
      const back = await session.call('shelf_upsert_tool', { id: saved.id, name, url, notes, tags: [...tags, 'new'], env, launchCommand, agentAccess, description: 'tweak', checkPort: false })
      assert.ok(!back.isError, JSON.stringify(back.content))
      const stored = store.get(saved.id)
      for (const key of ['name', 'launchCommand', 'notes', 'url', 'env', 'agentAccess']) assert.deepEqual(JSON.parse(JSON.stringify(stored[key])), fields[key], key)
      assert.deepEqual(stored.tags, ['dashboard', 'plain', 'new'])
      assert.equal(stored.description, 'tweak')
      // Without ids, as an agent may resend them.
      await session.call('shelf_upsert_tool', { id: saved.id, agentAccess: agentAccess.map(({ id: _id, ...rest }) => rest) })
      assert.deepEqual(store.get(saved.id).agentAccess.map((item) => item.entrypoint), fields.agentAccess.map((item) => item.entrypoint))
      for (const edit of [{ url: `${url}&x=1` }, { agentAccess: [{ ...agentAccess[0], entrypoint: `${agentAccess[0].entrypoint} --all` }] }]) {
        const refused = await session.call('shelf_upsert_tool', { id: saved.id, ...edit })
        assert.equal(refused.isError, true)
        assert.match(refused.content[0].text, /contains "\*\*\*"/)
      }
      assert.equal(store.get(saved.id).url, fields.url)
      await session.call('shelf_upsert_tool', { id: saved.id, url: 'http://localhost:9999/' })
      assert.equal(store.get(saved.id).url, 'http://localhost:9999/', 'a real new value is saved')
    } finally { await session.client.close() }
  })

  await check('tools do not inherit the switch that makes Electron run as Node', async () => {
    const dataRoot = temp('electron'), project = temp('electron-tool')
    const print = (name) => `node -e "require('fs').writeFileSync('${name}', String(process.env.ELECTRON_RUN_AS_NODE))"`
    const store = new LibraryStore(dataRoot)
    const plain = addTool(store, { name: 'Plain', projectPath: project, launchCommand: print('plain.txt') })
    const own = addTool(store, { name: 'Own', projectPath: project, launchCommand: print('own.txt'), env: { ELECTRON_RUN_AS_NODE: '1' } })
    const session = await connectMcp(dataRoot, { ELECTRON_RUN_AS_NODE: '1' })
    try {
      for (const tool of [plain, own]) await session.call('shelf_launch_tool', { id: tool.id })
      for (const [name, expected] of [['plain.txt', 'undefined'], ['own.txt', '1']]) {
        const file = path.join(project, name)
        for (let i = 0; i < 100 && !(fs.existsSync(file) && fs.readFileSync(file, 'utf8')); i++) await sleep(100)
        assert.equal(fs.readFileSync(file, 'utf8'), expected, name)
      }
    } finally { await session.client.close() }
  })

  await check('an update whose setup keeps failing can be finished without it', async () => {
    const { applyToolUpdate } = dist('tool-share')
    const { checkToolUpdates } = dist('tool-share-update-check')
    const bare = path.join(root, 'remotes/shared.git'), author = path.join(temp('author'), 'repo'), copy = path.join(temp('copy'), 'repo')
    execFileSync('git', ['init', '-q', '--bare', bare])
    execFileSync('git', ['clone', '-q', bare, author], { stdio: 'ignore' })
    const publish = (version, bootstrap) => {
      fs.writeFileSync(path.join(author, 'shelf.json'), JSON.stringify({ shelfManifest: 1, name: 'Shared', launchCommand: 'true', bootstrap }))
      fs.writeFileSync(path.join(author, 'version.txt'), version)
      git(author, 'add', '-A'); git(author, 'commit', '-qm', version); git(author, 'push', '-q', 'origin', 'HEAD:main')
    }
    publish('1', [])
    execFileSync('git', ['clone', '-q', 'https://ex.test/shared.git', copy], { stdio: 'ignore' })
    const store = new LibraryStore(temp('setup-data'))
    const saved = addTool(store, { name: 'Shared', projectPath: copy, source: { kind: 'git', addedAt: new Date().toISOString() } })
    const latest = () => checkToolUpdates(store.get(saved.id), store.getRoot())
    const apply = (state) => applyToolUpdate(store.get(saved.id), { mode: 'fast_forward', target: state.target, expectedRef: state.ref, expectedTargetRef: state.remoteRef, expectedWorkingTree: state.workingTree, runSetup: true, setupCommands: state.newBootstrap }, { store })
    publish('2', ['false'])
    const offered = await latest()
    assert.deepEqual([offered.state, offered.newBootstrap], ['updates_available', ['false']], JSON.stringify(offered))
    assert.equal((await apply(offered)).ok, false)
    publish('3', ['touch fixed.txt'])
    const stuck = await latest()
    assert.equal(stuck.state, 'recovery_required')
    assert.equal(stuck.setupOnly, true)
    assert.equal(stuck.message, 'The update is installed, but a setup command failed.')
    assert.equal((await applyToolUpdate(store.get(saved.id), { ...stuck.input, resumeOperationId: 'someone-else', skipSetup: true }, { store })).ok, false)
    const finished = await applyToolUpdate(store.get(saved.id), { ...stuck.input, skipSetup: true }, { store })
    assert.equal(finished.ok, true, finished.message)
    const next = await latest()
    assert.equal(next.state, 'updates_available', JSON.stringify(next))
    assert.equal((await apply(next)).ok, true)
    assert.ok(fs.existsSync(path.join(copy, 'fixed.txt')), 'the corrected setup ran')
  })

  await check('an unfinished update is described in plain words, with a restore point only when there is one', () => {
    const { describePendingUpdate } = dist('update-journal')
    for (const phase of ['prepared', 'files_applied', 'metadata_saved', 'setup_failed']) {
      const plain = describePendingUpdate({ phase })
      assert.match(plain, /^The [^_]+\.$/, phase)
      assert.doesNotMatch(plain, /saved in git|undefined/, phase)
      assert.match(describePendingUpdate({ phase, restoreRef: 'refs/shelf/backups/x' }), /saved in git as refs\/shelf\/backups\/x\.$/, phase)
    }
  })

  await check('the design preview picks undeclared colors that suit the declared ones', () => {
    const load = (file) => {
      const module = { exports: {} }
      const code = buildSync({ entryPoints: [path.join(repo, 'src/lib', file)], bundle: true, format: 'cjs', platform: 'node', write: false }).outputFiles[0].text
      new Function('module', 'exports', code)(module, module.exports)
      return module.exports
    }
    const { isDarkColor } = load('color.ts')
    for (const dark of ['#000', '#151c43', '#151c43ff', 'rgb(16, 18, 22)', 'rgb(5% 5% 5% / 50%)', 'hsl(230 50% 15%)', 'oklch(0.2 0.05 260)', 'oklch(20% 0.05 260)', 'lab(10 0 0)']) assert.equal(isDarkColor(dark), true, dark)
    for (const light of ['#fff', '#edf1ff', 'rgba(255,255,255,.5)', 'hsl(230, 50%, 95%)', 'oklch(95% 0.02 260)', 'lch(95 5 260)']) assert.equal(isDarkColor(light), false, light)
    for (const unknown of ['var(--x)', 'rebeccapurple', 'rgb(var(--x))', '']) assert.equal(isDarkColor(unknown), null, unknown)
    const { previewBaseColors } = load('designTokens.ts')
    for (const mode of ['light', 'dark']) {
      for (const declared of [{ bg: '#edf1ff', fg: '#151c43' }, { fg: '#151c43' }, { bg: '#edf1ff' }, { surface: '#ffffff' }, { bg: '#101216' }, { fg: '#edf1ff' }, { bg: '#101216', fg: '#edf1ff' }, {}]) {
        const { bg, fg, surface } = previewBaseColors(declared, mode)
        const label = `${mode} ${JSON.stringify(declared)}`
        assert.notEqual(isDarkColor(fg), isDarkColor(bg), `page text: ${label}`)
        assert.notEqual(isDarkColor(fg), isDarkColor(surface), `card text: ${label}`)
      }
    }
    assert.deepEqual(previewBaseColors({}, 'dark'), { bg: '#101216', fg: '#e8eaef', surface: '#181b21' })
    assert.deepEqual(previewBaseColors({}, 'light'), { bg: '#f7f7f8', fg: '#1b1d22', surface: '#ffffff' })
  })

  await check('publishing keeps teammates\' removals and edits, and an edit that was never pushed', async () => {
    const { addCatalog, publishToCatalog } = dist('team-catalog-sync')
    const { TeamCatalogStore } = dist('team-catalog-store')
    const entry = (name, description = 'orig') => ({ name, description, capabilities: [], repo: `https://ex.test/${name}.git` })
    const bare = path.join(root, 'remotes/team.git'), mate = path.join(temp('mate'), 'repo')
    execFileSync('git', ['init', '-q', '--bare', bare])
    execFileSync('git', ['clone', '-q', bare, mate], { stdio: 'ignore' })
    const put = (tools) => { fs.writeFileSync(path.join(mate, 'catalog.json'), JSON.stringify({ shelfCatalog: 1, name: 'Team', tools }, null, 2)); git(mate, 'add', '-A'); git(mate, 'commit', '-qm', 'edit'); git(mate, 'push', '-q', 'origin', 'HEAD:main') }
    put([entry('A'), entry('B'), entry('C')])
    const store = new TeamCatalogStore(temp('catalog-data'))
    const { catalog } = await addCatalog('https://ex.test/team.git', store)
    const hook = path.join(bare, 'hooks/pre-receive')
    fs.mkdirSync(path.dirname(hook), { recursive: true })
    fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    assert.equal((await publishToCatalog(catalog.id, entry('A', 'mine'), store)).pushed, false)
    fs.rmSync(hook)
    // The teammate adds a key to A, removes B and rewrites C.
    put([{ ...entry('A'), owner: 'sam' }, entry('C', 'theirs')])
    assert.equal((await publishToCatalog(catalog.id, entry('D'), store)).pushed, true)
    const rows = JSON.parse(git(bare, 'show', 'main:catalog.json')).tools
    assert.deepEqual(rows.map((row) => [row.name, row.description, row.owner]), [['A', 'mine', 'sam'], ['C', 'theirs', undefined], ['D', 'orig', undefined]])
    assert.equal(store.get(catalog.id).hasUnpushedEntry, undefined)
  })

  await check('a catalog repository cannot make Shelf write outside its copy', async () => {
    const { addCatalog, publishToCatalog } = dist('team-catalog-sync')
    const { TeamCatalogStore } = dist('team-catalog-store')
    const { writeRawCatalog, emptyRawCatalog } = dist('team-catalog')
    const bare = path.join(root, 'remotes/evil.git'), evil = path.join(temp('evil'), 'repo'), data = path.join(temp('evil-data'), 'data')
    execFileSync('git', ['init', '-q', '--bare', bare])
    execFileSync('git', ['clone', '-q', bare, evil], { stdio: 'ignore' })
    fs.symlinkSync('../../../planted.json', path.join(evil, 'catalog.json'))
    git(evil, 'add', '-A'); git(evil, 'commit', '-qm', 'x'); git(evil, 'push', '-q', 'origin', 'HEAD:main')
    const store = new TeamCatalogStore(data)
    const publish = async () => {
      const { catalog } = await addCatalog('https://ex.test/evil.git', store)
      return publishToCatalog(catalog.id, { name: 'D', description: '', capabilities: [], repo: 'https://ex.test/D.git' }, store)
    }
    const outcome = await publish().then(() => 'published', (err) => err.message)
    const outside = fs.readdirSync(root, { recursive: true }).filter((name) => String(name).endsWith('planted.json'))
    assert.deepEqual(outside, [])
    assert.match(outcome, /regular file/)
    assert.throws(() => writeRawCatalog(evil, emptyRawCatalog()), /regular file/)
  })

  const address = dist('companion-net').listCompanionInterfaces().find((item) => !item.tailscale)?.address
  if (!address) console.log('SKIP: phone checks need a network interface')
  else {
    await check('a stream the tool drops also ends on the phone', async () => {
      const { PreviewProxy } = dist('companion-preview')
      const cert = dist('companion-cert').ensureCompanionCertificate(temp('cert'), [address])
      const sockets = new Set()
      const backend = http.createServer((req, res) => {
        if (req.url === '/whole') return res.end('whole')
        res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: 1\n\n')
      })
      backend.on('connection', (socket) => sockets.add(socket))
      const port = await listen(backend)
      const proxy = new PreviewProxy({ bindAddress: address, tls: cert, basePort: 52000 + Math.floor(Math.random() * 5000) })
      try {
        await proxy.ensure({ toolId: 'a', port, backend: 'http' })
        const get = (url, headers) => new Promise((resolve, reject) => https.get(url, { rejectUnauthorized: false, headers }, resolve).on('error', reject))
        const ticket = await get(proxy.issueTicket('a', 'phone').url)
        ticket.resume()
        const headers = { cookie: ticket.headers['set-cookie'][0].split(';')[0] }
        const whole = await get(`${proxy.origin('a')}/whole`, headers)
        let text = ''
        for await (const chunk of whole) text += chunk
        assert.equal(text, 'whole')
        const stream = await get(`${proxy.origin('a')}/events`, headers)
        const ended = new Promise((resolve) => { stream.on('error', () => {}); stream.on('close', resolve) })
        await new Promise((resolve) => stream.once('data', resolve))
        stream.resume()
        for (const socket of sockets) socket.destroy()
        await within(ended, 3_000, 'the phone sees the stream end')
      } finally { await proxy.releaseAll(); backend.closeAllConnections(); backend.close() }
    })

    await check('turning on Stay awake covers a phone that is already connected', async () => {
      const blockers = new Set()
      const electron = {
        app: { getVersion: () => '0' }, BrowserWindow: { getFocusedWindow: () => null }, dialog: {}, powerMonitor: { on() {} },
        powerSaveBlocker: { start: () => { blockers.add(1); return 1 }, stop: (id) => blockers.delete(id), isStarted: (id) => blockers.has(id) },
      }
      const load = Module._load
      Module._load = function (name, ...rest) { return name === 'electron' ? electron : load.call(this, name, ...rest) }
      let manager
      const prefs = { companionEnabled: true, companionBindAddress: address, companionPort: await freePort(), companionKeepAwake: false }
      try {
        const { CompanionManager } = require('../dist-electron/electron/companion.js')
        const dataRoot = temp('awake')
        manager = new CompanionManager({ prefs: { get: () => prefs }, store: { list: () => [], get: () => null, getIconsDir: () => dataRoot }, processes: { peekStates: () => [], getStates: async () => [] }, toolDrafts: { list: () => [] }, sendToRenderer() {}, dataRoot, staticRoot: dataRoot, iconPngPath: '' })
        await manager.applyPrefs()
        assert.equal(manager.status().running, true, manager.status().error)
        manager.beginPairing()
        const { url, pairing } = manager.status()
        const body = JSON.stringify({ code: pairing.url.split('#')[1].split('.')[0] })
        const token = await new Promise((resolve, reject) => {
          const req = https.request(`${url}/api/pair`, { method: 'POST', rejectUnauthorized: false, headers: { 'content-type': 'application/json' } }, async (res) => { let text = ''; for await (const chunk of res) text += chunk; resolve(JSON.parse(text).token) })
          req.on('error', reject); req.end(body)
        })
        const { WebSocket } = require('ws')
        const phone = new WebSocket(`${url.replace('https', 'wss')}/ws`, [dist('companion-contracts').COMPANION_WS_PROTOCOL, token], { rejectUnauthorized: false })
        await new Promise((resolve, reject) => { phone.on('open', resolve); phone.on('error', reject) })
        for (let i = 0; i < 50 && manager.status().connectedClients !== 1; i++) await sleep(50)
        assert.equal(manager.status().connectedClients, 1)
        assert.equal(blockers.size, 0)
        prefs.companionKeepAwake = true
        await manager.applyPrefs()
        assert.equal(blockers.size, 1, 'the Mac is kept awake at once')
        prefs.companionKeepAwake = false
        await manager.applyPrefs()
        assert.equal(blockers.size, 0)
        phone.terminate()
      } finally {
        prefs.companionEnabled = false
        await manager?.applyPrefs()
        Module._load = load
      }
    })
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
if (failures.length) {
  console.error(`\n${failures.length} smaller audit regression(s) failed.`)
  process.exit(1)
}
console.log('\nOK: smaller December 2026 audit regressions passed')
process.exit(0)
