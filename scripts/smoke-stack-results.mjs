/**
 * How a collection's start or stop is described. The page itself is covered by
 * smoke-design-team-ui (check-collections-gaps).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const module = { exports: {} }
const code = buildSync({ entryPoints: [path.join(repo, 'src/lib/stackRuns.ts')], bundle: true, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'lucide-react'], write: false }).outputFiles[0].text
const { createRequire } = await import('node:module')
new Function('module', 'exports', 'require', code)(module, module.exports, createRequire(import.meta.url))
const { summarizeStack, stackProblems, openProblems, problemReason } = module.exports

const item = (toolId, outcome, message) => ({ toolId, name: toolId, outcome, message })
const start = { collectionId: 'c', name: 'C', results: [item('api', 'started'), item('db', 'already_running'), item('web', 'failed', 'Port 3000 is busy.'), item('job', 'skipped', 'Stopped after an earlier step.')] }
assert.equal(summarizeStack('start', start), '1 started · 1 already running · 1 failed · 1 not started')
assert.equal(summarizeStack('stop', { ...start, results: [item('api', 'stopped'), item('db', 'skipped_external')] }), '1 stopped · 1 left running (not started by Shelf)')
assert.equal(summarizeStack('start', { ...start, results: [] }), 'Nothing to do.')
assert.deepEqual(stackProblems(start).map((entry) => entry.toolId), ['web', 'job'])

// A tool that got there on its own since then is no longer a problem.
const open = (action, result, states) => openProblems(action, result, states).map((entry) => entry.toolId)
assert.deepEqual(open('start', start, { web: { status: 'error' } }), ['web', 'job'])
assert.deepEqual(open('start', start, { web: { status: 'running' } }), ['job'])
assert.deepEqual(open('start', start, { web: { status: 'running' }, job: { status: 'running' } }), [])
const stop = { ...start, results: [item('api', 'failed')] }
assert.deepEqual(open('stop', stop, { api: { status: 'running' } }), ['api'])
assert.deepEqual(open('stop', stop, { api: { status: 'stopped' } }), [])

assert.equal(problemReason(item('web', 'blocked', 'Missing env: API_KEY, TOKEN')), 'Needs a value for API_KEY, TOKEN')
assert.equal(problemReason({ ...item('web', 'failed'), state: { status: 'error', message: 'Exited with code 3.' } }), 'Exited with code 3.')
assert.equal(problemReason(item('web', 'failed')), 'No reason was reported.')
console.log('OK: collection results name the problems that still stand')
