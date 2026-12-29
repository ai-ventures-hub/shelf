/**
 * Regressions from the December 29, 2026 audit of 2.7.0. Each check stands
 * alone, so one failure does not hide the others. Temporary data roots only.
 * Requires: npx tsc -p tsconfig.electron.json && npm run mcp:build
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { buildSync } from 'esbuild'

const require = createRequire(import.meta.url)
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = (name) => require(`../dist-electron/shared/${name}.js`)
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-audit-dec-')))
const temp = (name) => fs.mkdtempSync(path.join(root, `${name}-`))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const { LibraryStore } = dist('library-store')
const { ReceiptStore } = dist('receipt-store')
const { RunLogStore } = dist('run-log-store')

const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=Smoke', '-c', 'user.email=smoke@example.test', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const write = (dir, files) => {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), text)
  }
}
const addTool = (store, fields) => store.save({ id: '', tags: [], capabilities: [], agentAccess: [], favorite: false, createdAt: '', updatedAt: '', ...fields })
const freePort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)) })
})
const until = async (test, label, ms = 15_000) => {
  const deadline = Date.now() + ms
  for (;;) {
    const value = await test()
    if (value) return value
    if (Date.now() > deadline) throw new Error(`Timed out: ${label}`)
    await sleep(100)
  }
}
/** Renderer modules are TypeScript for the browser; bundle one to load it here. */
const renderer = (file) => {
  const code = buildSync({ entryPoints: [path.join(repo, 'src/lib', file)], bundle: true, format: 'cjs', platform: 'node', write: false }).outputFiles[0].text
  const module = { exports: {} }
  new Function('module', 'exports', 'require', code)(module, module.exports, require)
  return module.exports
}
async function connectMcp(dataRoot) {
  const transport = new StdioClientTransport({ command: process.execPath, args: [path.join(repo, 'dist-mcp/mcp/server.js')], env: { ...process.env, SHELF_DATA_ROOT: dataRoot }, stderr: 'ignore' })
  const client = new Client({ name: 'audit-smoke', version: '1.0.0' })
  await client.connect(transport)
  return { client, pid: transport.pid, call: (name, args) => client.callTool({ name, arguments: args }) }
}
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const groups = new Set()
const failures = []
async function check(name, run) {
  try { await run(); console.log(`OK: ${name}`) }
  catch (err) { failures.push(name); console.error(`FAIL: ${name}\n  ${String(err?.message || err).split('\n').slice(0, 12).join('\n  ')}`) }
}

const SECRET = 'zqhead-"quoted"\\secret-4417'
// Logs on every request, half of a secret-bearing line at a time.
const SERVER = `
const http = require('http')
process.stdout.write('ready\\n')
let n = 0
http.createServer((req, res) => {
  n++
  process.stdout.write('request ' + n + ' key ' + process.env.API_KEY.slice(0, 9))
  setTimeout(() => { process.stdout.write(process.env.API_KEY.slice(9) + ' end\\n'); console.error('warn ' + n); res.end('ok') }, req.url === '/slow' ? 4000 : 20)
}).listen(Number(process.env.PORT), '127.0.0.1')`

try {
  await check('1. tools an agent launched keep running and logging after its session ends', async () => {
    const dataRoot = temp('relay')
    const project = temp('relay-tool')
    write(project, { 'server.js': SERVER, 'fail.js': `console.log('starting'); console.error('Error: listen EADDRINUSE: address already in use'); process.exit(1)` })
    const store = new LibraryStore(dataRoot)
    const port = await freePort()
    const saved = addTool(store, { name: 'Relayed', projectPath: project, launchCommand: 'node server.js', port, env: { API_KEY: SECRET } })
    const broken = addTool(store, { name: 'Broken', projectPath: project, launchCommand: 'node fail.js', port: await freePort() })
    const session = await connectMcp(dataRoot)
    await session.call('shelf_launch_tool', { id: saved.id })
    const receipt = new ReceiptStore(dataRoot).list({ toolId: saved.id })[0]
    assert.equal(receipt.outcome, 'running')
    groups.add(receipt.pid)
    const failed = JSON.stringify(await session.call('shelf_launch_tool', { id: broken.id }))
    assert.match(failed, /EADDRINUSE|port_in_use/, 'output printed just before an exit still explains the failure')

    const get = () => fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(3_000) }).then((res) => res.status, () => 'dead')
    assert.equal(await get(), 200)
    // Closing takes about two seconds, so the session ends halfway through this line's value.
    const slow = fetch(`http://127.0.0.1:${port}/slow`).then((res) => res.status, () => 'dead')
    await sleep(300)
    await session.client.close()
    await until(() => !alive(session.pid), 'the MCP server exits')
    assert.equal(await slow, 200)
    for (let i = 0; i < 5; i++) assert.equal(await get(), 200, `request ${i + 1} after the session ended`)

    const logs = new RunLogStore(dataRoot)
    const text = await until(() => { const all = logs.read(saved.id).map((line) => line.text).join('\n'); return /warn 7/.test(all) && /request 7/.test(all) && all }, 'later output is stored')
    assert.match(text, /request 1 key/)
    assert.match(text, /request 2 key \*\*\* end/, 'a line cut by the session ending is stored whole and masked')
    assert.match(text, /request 4 key \*\*\* end/)
    const raw = fs.readdirSync(path.join(dataRoot, 'logs'), { recursive: true }).filter((name) => name.endsWith('.jsonl')).map((name) => fs.readFileSync(path.join(dataRoot, 'logs', name), 'utf8')).join('')
    assert.ok(!raw.includes('secret-4417') && !raw.includes('zqhead'), 'no part of the value reaches the log file')

    process.kill(-receipt.pid, 'SIGTERM')
    const file = path.join(dataRoot, 'receipts.json')
    const ended = await until(() => JSON.parse(fs.readFileSync(file, 'utf8')).receipts.find((item) => item.id === receipt.id && item.endedAt), 'the receipt closes when the tool ends')
    assert.equal(ended.outcome, 'interrupted')
  })

  await check('1b. another Shelf process can still stop such a tool, and the relay goes with it', async () => {
    const dataRoot = temp('relay-stop')
    const project = temp('relay-stop-tool')
    write(project, { 'server.js': SERVER })
    const store = new LibraryStore(dataRoot)
    const saved = addTool(store, { name: 'Relayed', projectPath: project, launchCommand: 'node server.js', port: await freePort(), env: { API_KEY: SECRET } })
    const session = await connectMcp(dataRoot)
    await session.call('shelf_launch_tool', { id: saved.id })
    const receipt = new ReceiptStore(dataRoot).list({ toolId: saved.id })[0]
    groups.add(receipt.pid)
    const relays = () => execFileSync('ps', ['-axo', 'command='], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split('\n').filter((line) => line.includes('output-relay.js') && line.includes(dataRoot)).length
    assert.equal(relays(), 1)
    await session.client.close()
    const { ProcessManager } = dist('process-manager')
    const app = new ProcessManager(store, { receipts: new ReceiptStore(dataRoot) })
    assert.equal((await app.getState(saved.id)).status, 'running')
    assert.equal((await app.stop(saved.id)).status, 'stopped')
    await until(() => relays() === 0, 'the relay exits')
    assert.equal(new ReceiptStore(dataRoot).get(receipt.id).outcome, 'stopped', 'a stop is not rewritten as an interruption')
  })

  await check('2. a reassigned port moves the agent interfaces declared on it', async () => {
    const dataRoot = temp('ports')
    const project = temp('ports-tool')
    write(project, { 'server.js': SERVER })
    const busy = http.createServer((_req, res) => res.end('someone else'))
    await new Promise((resolve) => busy.listen(0, '127.0.0.1', resolve))
    const old = busy.address().port
    const store = new LibraryStore(dataRoot)
    const access = (kind, entrypoint, transport) => ({ id: `${kind}-${entrypoint}`, kind, entrypoint, transport, setupRequired: false })
    const { ProcessManager } = dist('process-manager')
    const processes = new ProcessManager(store, { receipts: new ReceiptStore(dataRoot) })
    try {
      const saved = addTool(store, { name: 'Moved', projectPath: project, launchCommand: 'node server.js', port: old, url: `http://127.0.0.1:${old}/`, env: { API_KEY: 'moved-value' }, agentAccess: [
        access('http-api', `http://127.0.0.1:${old}/api`), access('mcp', `http://localhost:${old}/mcp`, 'streamable-http'),
        access('http-api', 'http://127.0.0.1:1/other'), access('cli', `tool --port ${old}`),
      ] })
      const state = await processes.start(saved.id, { onPortConflict: 'reassign', openUrlWhenReady: false })
      assert.equal(state.status, 'running')
      const moved = store.get(saved.id)
      assert.notEqual(moved.port, old)
      assert.deepEqual(moved.agentAccess.map((item) => item.entrypoint), [
        `http://127.0.0.1:${moved.port}/api`, `http://localhost:${moved.port}/mcp`, 'http://127.0.0.1:1/other', `tool --port ${old}`,
      ])

      const session = await connectMcp(dataRoot)
      try {
        const upsert = JSON.parse((await session.call('shelf_upsert_tool', { id: addTool(store, { name: 'Fixed', projectPath: temp('fixed-tool'), launchCommand: 'node server.js', port: old, agentAccess: [access('http-api', `http://127.0.0.1:${old}/api`)] }).id, name: 'Fixed', autoFixPort: true })).content[0].text)
        assert.equal(upsert.portFixed, true)
        assert.equal(store.get(upsert.tool.id).agentAccess[0].entrypoint, `http://127.0.0.1:${upsert.tool.port}/api`)
      } finally { await session.client.close() }
    } finally {
      await processes.stopAll('Smoke done.', { scope: 'local' })
      busy.close()
    }
  })

  await check('3. secrets with quotes, backslashes or line breaks are masked for agents, and JSON stays readable', async () => {
    const dataRoot = temp('mask')
    const values = { QUOTED_KEY: 'pa"ss\\word-771', PEM_KEY: '-----BEGIN X-----\nabc771def\n-----END X-----' }
    const api = http.createServer((req, res) => {
      res.setHeader('content-type', req.url === '/text' ? 'text/plain' : 'application/json')
      res.end(req.url === '/text' ? `key is ${values.QUOTED_KEY}` : JSON.stringify({ key: values.QUOTED_KEY, pem: values.PEM_KEY, cmd: 'NODE_OPTIONS=x', big: 0, last: 'kept' }).replace('"big":0', '"big":12345678901234567890'))
    })
    await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve))
    const store = new LibraryStore(dataRoot)
    const { ProcessManager } = dist('process-manager')
    const receipts = new ReceiptStore(dataRoot)
    const processes = new ProcessManager(store, { receipts })
    const project = temp('mask-tool')
    // The tool proxies to this process, so its answers are under the test's control.
    write(project, { 'server.js': `const http=require('http');http.createServer((q,s)=>http.get({port:${api.address().port},host:'127.0.0.1',path:q.url},r=>{s.writeHead(r.statusCode,r.headers);r.pipe(s)})).listen(Number(process.env.PORT),'127.0.0.1')` })
    const port = await freePort()
    const saved = addTool(store, { name: 'Leaky', projectPath: project, launchCommand: 'node server.js', port, env: values, agentAccess: [{ id: 'api', kind: 'http-api', entrypoint: `http://127.0.0.1:${port}/`, setupRequired: false }] })
    await processes.start(saved.id, { openUrlWhenReady: false })
    const session = await connectMcp(dataRoot)
    try {
      const body = async (route) => JSON.parse((await session.call('shelf_request_tool', { id: saved.id, path: route })).content[1].text).body
      assert.equal(await body('/text'), 'key is ***')
      const json = await body('/json')
      assert.ok(!json.includes('771'), 'no secret in the JSON body')
      assert.deepEqual(JSON.parse(json), { key: '***', pem: '***', cmd: 'NODE_OPTIONS=***', big: 12345678901234567890, last: 'kept' })
      assert.ok(json.includes('12345678901234567890'), 'large numbers keep their digits')
    } finally {
      await session.client.close()
      await processes.stopAll('Smoke done.', { scope: 'local' })
      api.close()
    }
  })

  await check('4. an update never overwrites a local file git ignores or does not track', async () => {
    const { applyToolUpdate } = dist('tool-share')
    // [label, files upstream adds, files only this copy has, blocking path]
    const cases = [
      ['ignored file', { 'local.db': 'theirs' }, { 'local.db': 'mine' }, 'local.db'],
      ['file where a folder is needed', { 'data/a.json': 'theirs' }, { data: 'mine' }, 'data'],
      ['folder where a file is needed', { cache: 'theirs' }, { 'cache/x': 'mine' }, 'cache/x'],
    ]
    for (const mode of ['fast_forward', 'take_theirs']) {
      for (const [label, theirs, mine, blocker] of cases) {
        const base = temp('update')
        const upstream = path.join(base, 'upstream'), copy = path.join(base, 'copy')
        fs.mkdirSync(upstream)
        git(upstream, 'init', '-b', 'main')
        write(upstream, { 'a.txt': '1', '.gitignore': 'local.db\ndata\ncache\n' })
        git(upstream, 'add', '-A'); git(upstream, 'commit', '-m', 'one')
        execFileSync('git', ['clone', '-q', upstream, copy])
        write(upstream, { 'a.txt': '2', ...theirs })
        git(upstream, 'add', '-A', '-f'); git(upstream, 'commit', '-m', 'two')
        git(copy, 'fetch', '-q')
        write(copy, mine)
        const store = new LibraryStore(temp('update-data'))
        const saved = addTool(store, { name: 'Shared', projectPath: copy, launchCommand: 'true', source: { kind: 'git', addedAt: new Date().toISOString() } })
        const { workingTreeFingerprint } = dist('tool-share-update-check')
        const input = { mode, target: 'origin/main', expectedRef: git(copy, 'rev-parse', 'HEAD'), expectedTargetRef: git(copy, 'rev-parse', 'origin/main'), expectedWorkingTree: await workingTreeFingerprint(copy) }
        const blocked = await applyToolUpdate(saved, input, { store })
        for (const [name, text] of Object.entries(mine)) assert.equal(fs.readFileSync(path.join(copy, name), 'utf8'), text, `${mode}: ${label} keeps the local copy`)
        assert.equal(blocked.ok, false, `${mode}: ${label}`)
        assert.ok(blocked.message.includes(`: ${blocker}.`), blocked.message)
        // Moving the file out of the way is all it takes.
        fs.rmSync(path.join(copy, blocker.split('/')[0]), { recursive: true })
        const applied = await applyToolUpdate(store.get(saved.id), input, { store })
        assert.equal(applied.ok, true, applied.message)
        assert.equal(fs.readFileSync(path.join(copy, 'a.txt'), 'utf8'), '2')
      }
    }
  })

  await check('5. connecting Codex leaves every other table, comment and link alone', async () => {
    const { connectCodexMcp, disconnectCodexMcp, getCodexMcpStatus } = dist('codex-mcp')
    const { removeTomlTables } = dist('toml-section')
    const serverPath = path.join(repo, 'dist-mcp/mcp/server.js')
    const dir = temp('codex')
    const others = [
      '# keep: about hooks', '[[hooks]]', 'run = "one"', '', '[[hooks]]', 'run = "two"', '',
      '[projects."/Users/x/app[1]"]', 'trust_level = "trusted"', '',
      '  [ mcp_servers . "other" ] # indented', 'command = "echo"', 'args = [', '  ["nested"],', '  ["last"]', ']',
      'note = """', '[mcp_servers.shelf]', '"""',
    ]
    const source = ['model = "x"', '', '[mcp_servers.shelf] # mine', 'command = "old"', 'args = [', '  "/old/server.js",', ']', '', '[mcp_servers.shelf.env]', 'A = "1"', '', ...others, ''].join('\n')
    const real = path.join(dir, 'dotfiles.toml'), configPath = path.join(dir, 'config.toml')
    fs.writeFileSync(real, source)
    fs.symlinkSync(real, configPath)
    const status = (await connectCodexMcp({ serverPath, configPath })).status
    assert.equal(status.matches, true)
    const connected = fs.readFileSync(configPath, 'utf8')
    assert.ok(connected.includes(others.join('\n')), 'other tables are untouched')
    assert.ok(!connected.includes('/old/server.js') && !connected.includes('A = "1"'))
    assert.equal(connected.match(/^\s*\[mcp_servers\.shelf\]/gm).length, 2, 'one table, plus the one quoted inside a string')
    assert.ok(fs.lstatSync(configPath).isSymbolicLink(), 'a linked config stays a link')
    assert.equal(fs.readFileSync(real, 'utf8'), connected)
    await disconnectCodexMcp({ serverPath, configPath })
    assert.equal(fs.readFileSync(configPath, 'utf8').trim(), ['model = "x"', '', ...others].join('\n'))
    assert.equal((await getCodexMcpStatus({ serverPath, configPath })).connected, false)
    assert.throws(() => removeTomlTables('[mcp_servers.shelf]\nargs = [\n[other]\na = 1\n', 'mcp_servers.shelf'), /unclosed/)
  })

  await check('6. sharing leaves out logins, tokens and files the repository ignores', async () => {
    const { exportToolManifest } = dist('tool-share')
    const { bundleFolder } = dist('zip')
    const { readManifest } = dist('tool-manifest')
    const token = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'
    const project = temp('share')
    git(project, 'init', '-b', 'main')
    git(project, 'remote', 'add', 'origin', `https://bob:${token}@github.com/acme/tool.git`)
    const base = { id: 't', name: 'Shared', tags: [], capabilities: [], agentAccess: [], favorite: false, launchCommand: 'npm start', projectPath: project, createdAt: '', updatedAt: '' }
    const exported = await exportToolManifest({ ...base, port: 8888, url: 'http://bob:pw@localhost:8888/lab?token=abc123xyz#/board' }, { appVersion: '0' })
    assert.equal(exported.link, `shelf://add?repo=${encodeURIComponent('https://github.com/acme/tool.git')}`)
    assert.ok(!JSON.stringify(exported).includes(token) && !JSON.stringify(exported).includes('bob'))
    assert.match(exported.linkNote, /login/)
    assert.equal(readManifest(project).manifest.url, 'http://localhost:8888/lab#/board')
    assert.ok(!fs.readFileSync(exported.manifestPath, 'utf8').includes('abc123xyz'))
    git(project, 'remote', 'set-url', 'origin', '/Users/bob/private/tool.git')
    const local = await exportToolManifest(base, { appVersion: '0' })
    assert.equal(local.link, undefined)
    assert.match(local.linkNote, /remote/)

    const names = (folder) => { let list; bundleFolder(folder, { onFiles: (files) => { list = files.map((file) => file.name).sort() } }); return list }
    const mono = temp('mono')
    git(mono, 'init', '-b', 'main')
    write(mono, { '.gitignore': 'credentials.json\nscratch/\n', 'apps/one/index.js': '1', 'apps/one/credentials.json': 'x', 'apps/one/.envrc': 'export K=x', 'apps/new/index.js': '1', 'apps/new/credentials.json': 'x', 'scratch/own/index.js': '1', 'scratch/own/.gitignore': 'private.txt', 'scratch/own/private.txt': 'x' })
    git(mono, 'add', '-f', 'apps/one/index.js', 'apps/one/.envrc'); git(mono, 'commit', '-m', 'one')
    assert.deepEqual(names(path.join(mono, 'apps/one')), ['index.js'], 'committed subfolder')
    assert.deepEqual(names(path.join(mono, 'apps/new')), ['index.js'], 'subfolder nobody has committed')
    assert.deepEqual(names(path.join(mono, 'scratch/own')), ['.gitignore', 'index.js'], 'a project inside an ignored folder still bundles')
  })

  await check('7. a pasted .env file is read as written, and values survive a round trip', () => {
    const { envToText, parseEnvText } = renderer('toolForm.ts')
    const pasted = ['# staging', 'API_KEY=abc', '', '  # note', 'export FOO=bar', 'URL=http://x/?a=b#c', 'QUOTED="a b" # why', "SINGLE='x\\n'", 'JSON={"a":1}', 'EMPTY=', 'CERT="-----BEGIN', 'abc==', '-----END"', 'LAST=1'].join('\r\n')
    assert.deepEqual(parseEnvText(pasted), { env: { API_KEY: 'abc', FOO: 'bar', URL: 'http://x/?a=b#c', QUOTED: 'a b', SINGLE: 'x\\n', JSON: '{"a":1}', EMPTY: '', CERT: '-----BEGIN\nabc==\n-----END', LAST: '1' }, invalidLines: [] })
    assert.deepEqual(parseEnvText('A=1\nnot a variable\nB=2\nC="open'), { env: { A: '1', B: '2' }, invalidLines: [2, 4] })
    const values = { PEM: 'a\nb\\n"c"\n', CR: 'a\r\nb', QUOTE: '"x"', TICK: "'tis", TRAIL: 'x ', LEAD: ' x', SLASH: 'C:\\new', HASH: 'a #b', JSON: '{"a":"b"}', 'npm.dotted-key': '1' }
    assert.deepEqual(parseEnvText(envToText(values)), { env: values, invalidLines: [] })
    assert.equal(envToText({ A: '1', B: 'x y' }), 'A=1\nB=x y', 'ordinary values are shown as before')
    assert.equal(parseEnvText('\n# only a comment\n').env, undefined)
  })

  await check('8. an unfinished color is never stored', () => {
    const { colorFromDraft } = renderer('color.ts')
    for (const [typed, stored] of [['#1e9', '#11ee99'], ['1E90FF', '#1e90ff'], ['#1e90f', null], ['#1', null], ['#11223380', '#11223380'], ['rgb(1 2 3)', 'rgb(1 2 3)'], ['', '']]) {
      assert.equal(colorFromDraft(typed), stored, typed)
    }
  })
} finally {
  for (const pid of groups) try { process.kill(-pid, 'SIGKILL') } catch { /* already gone */ }
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
if (failures.length) {
  console.error(`\n${failures.length} audit regression(s) failed.`)
  process.exit(1)
}
console.log('\nOK: December 2026 audit regressions passed')
process.exit(0)
