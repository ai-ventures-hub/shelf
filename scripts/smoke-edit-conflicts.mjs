/**
 * Merging an open edit form with a version of the tool saved elsewhere.
 * The editor itself is covered by smoke-renderer-ux.
 * Requires: npx tsc -p tsconfig.electron.json
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const require = createRequire(import.meta.url)
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const load = (file) => {
  const module = { exports: {} }
  const code = buildSync({ entryPoints: [path.join(repo, 'src/lib', file)], bundle: true, format: 'cjs', platform: 'node', write: false }).outputFiles[0].text
  new Function('module', 'exports', code)(module, module.exports)
  return module.exports
}
const { SETTING_KEYS, TEXT_KEYS, RECORD_KEYS, draftOf, mergeToolEdits, describeConflict, takeLatest } = load('toolMerge.ts')
const { toolSchema } = require('../dist-electron/shared/tool-validation.js')

const base = {
  id: 't', name: 'Tool', launchCommand: 'npm run dev', description: 'Old', tags: ['a', 'b'], capabilities: ['one, two'], agentAccess: [],
  favorite: false, port: 5173, url: 'http://localhost:5173', env: { A: '1', B: '2' }, createdAt: 'c', updatedAt: 'r1',
}
const later = (changes) => ({ ...base, updatedAt: 'r2', ...changes })
const edit = (form = {}, text = {}) => ({ ...draftOf(base), form: { ...base, ...form }, ...text })

// A field added to tools must be given a place in the merge.
assert.deepEqual([...SETTING_KEYS, ...TEXT_KEYS, ...RECORD_KEYS].sort(), Object.keys(toolSchema.shape).sort())

// Changes to different settings combine without a question.
let merged = mergeToolEdits(base, edit({ description: 'Mine' }), later({ favorite: true, port: 5180, url: 'http://localhost:5180' }))
assert.deepEqual([merged.form.description, merged.form.favorite, merged.form.port, merged.form.updatedAt], ['Mine', true, 5180, 'r2'])
assert.deepEqual(merged.conflicts, [])
assert.deepEqual(merged.updated, ['Favorite', 'Local URL and port'])

// Bookkeeping alone is taken without being mentioned.
merged = mergeToolEdits(base, edit({ name: 'Mine' }), later({ lastLaunchedAt: 'now' }))
assert.deepEqual([merged.form.name, merged.form.lastLaunchedAt, merged.updated, merged.conflicts], ['Mine', 'now', [], []])

// Both changed one setting: mine stays until the user decides.
let latest = later({ description: 'Theirs', name: 'Renamed' })
merged = mergeToolEdits(base, edit({ description: 'Mine' }), latest)
assert.deepEqual([merged.form.description, merged.form.name, merged.conflicts], ['Mine', 'Renamed', ['description']])
assert.deepEqual(describeConflict('description', merged, latest), { id: 'description', label: 'Description', mine: 'Mine', latest: 'Theirs' })
const settled = takeLatest('description', merged, latest)
assert.equal(settled.form.description, 'Theirs')
assert.equal(describeConflict('description', settled, latest), null)

// The same change on both sides, or a cleared field that was never set, is no conflict.
assert.deepEqual(mergeToolEdits(base, edit({ description: 'Same ' }), later({ description: 'Same' })).conflicts, [])
assert.deepEqual(mergeToolEdits(base, edit({ notes: '' }), later({ notes: 'Theirs' })).form.notes, 'Theirs')
// Clearing a field they rewrote is one.
latest = later({ description: 'Theirs' })
merged = mergeToolEdits(base, edit({ description: '' }), latest)
assert.equal(describeConflict(merged.conflicts[0], merged, latest).mine, '')

// A URL and a port from different versions would not match, so they are one choice.
latest = later({ port: 5180, url: 'http://localhost:5180' })
merged = mergeToolEdits(base, edit({ url: 'http://localhost:5173/app' }), latest)
assert.deepEqual([merged.conflicts, merged.form.port, merged.form.url], [['address'], 5173, 'http://localhost:5173/app'])
assert.deepEqual(pickAddress(takeLatest('address', merged, latest).form), [5180, 'http://localhost:5180'])
function pickAddress(tool) { return [tool.port, tool.url] }

// Lists take both sides' additions and removals; a comma belongs to its phrase.
merged = mergeToolEdits(base, edit({}, { tagsText: 'b, mine', capabilitiesText: 'one, two\nthree' }), later({ tags: ['a', 'b', 'theirs'], capabilities: ['one, two', 'four'] }))
assert.equal(merged.tagsText, 'b, theirs, mine')
assert.equal(merged.capabilitiesText, 'one, two\nfour\nthree')
assert.deepEqual(merged.conflicts, [])
// Text they did not touch stays as typed, unfinished or not.
assert.equal(mergeToolEdits(base, edit({}, { tagsText: 'a, b, ' }), later({ name: 'x' })).tagsText, 'a, b, ')

// Environment variables merge one by one.
latest = later({ env: { A: '1', B: 'theirs', C: 'new' } })
merged = mergeToolEdits(base, edit({}, { envText: 'A=mine\nB=2' }), latest)
assert.deepEqual([merged.envText, merged.conflicts], ['A=mine\nB=theirs\nC=new', []])
merged = mergeToolEdits(base, edit({}, { envText: 'A=1\nB=mine\nD=4' }), latest)
assert.deepEqual([merged.envText, merged.conflicts], ['A=1\nB=mine\nC=new\nD=4', ['env.B']])
assert.deepEqual(describeConflict('env.B', merged, latest), { id: 'env.B', label: 'Environment variable B', mine: 'mine', latest: 'theirs' })
assert.equal(takeLatest('env.B', merged, latest).envText, 'A=1\nC=new\nD=4\nB=theirs')
// Removed there, changed here.
latest = later({ env: { A: '1' } })
merged = mergeToolEdits(base, edit({}, { envText: 'A=1\nB=mine' }), latest)
assert.deepEqual([merged.conflicts, takeLatest('env.B', merged, latest).envText], [['env.B'], 'A=1'])
// A line that is not a variable yet cannot be merged, and is not lost.
merged = mergeToolEdits(base, edit({}, { envText: 'A=1\nB=2\noops' }), latest)
assert.deepEqual([merged.envText, merged.conflicts], ['A=1\nB=2\noops', ['env']])
// A comment typed in the box survives changes to other settings.
assert.equal(mergeToolEdits(base, edit({}, { envText: '# note\nA=1' }), later({ name: 'x' })).envText, '# note\nA=1')

console.log('OK: edits merge with changes saved elsewhere, and only real conflicts are asked about')
