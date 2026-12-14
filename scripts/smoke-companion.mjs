/**
 * Companion server smoke (Phase A): bind policy, the device store, pairing,
 * auth, rate limiting, the live stream, and the sample fixture started from
 * a "phone".
 *
 * Runs under Node against dist-electron/shared (no Electron). The live part
 * needs a non-loopback IPv4 interface — the server refuses loopback by
 * design — and the system openssl for the certificate; without either it
 * reports what it skipped and still passes the policy checks.
 *
 * Run: npm run smoke:companion
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import https from 'node:https'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-smoke-companion-'))
process.env.SHELF_DATA_ROOT = root

const {
  listCompanionInterfaces, validateBindAddress, resolveBindAddress, isTailscaleAddress, validateCompanionPort,
} = require('../dist-electron/shared/companion-net.js')
const { CompanionDeviceStore, hashDeviceToken } = require('../dist-electron/shared/companion-store.js')
const { CompanionServer, toCompanionTool, mintPairingCode } = require('../dist-electron/shared/companion-server.js')
const { ensureCompanionCertificate, certificateProblem, certificateCoversAddress, replaceCompanionCertificate } = require('../dist-electron/shared/companion-cert.js')
const { LibraryStore } = require('../dist-electron/shared/library-store.js')
const { ProcessManager } = require('../dist-electron/shared/process-manager.js')
const { ReceiptStore } = require('../dist-electron/shared/receipt-store.js')
const { COMPANION_WS_PROTOCOL } = require('../dist-electron/shared/companion-contracts.js')
const WebSocket = require('ws')

const { ensureVapidKeys, generateVapidKeys, parsePushSubscription, encryptPushPayload, vapidAuthorization, isAllowedPushEndpoint } = require('../dist-electron/shared/web-push.js')

// ---- web push (pure) ---------------------------------------------------------
{
  // RFC 8291 section 5 / appendix A: the published example, byte for byte.
  const sealed = encryptPushPayload(
    { endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } },
    Buffer.from('When I grow up, I want to be a watermelon'),
    { senderPrivateKey: Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'), salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url') },
  )
  assert.equal(
    sealed.toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    'payload encryption matches the RFC 8291 example',
  )
  // Private scalars with a leading zero byte must still be 32 bytes, or the key file fails its own check.
  for (let i = 0; i < 400; i++) assert.equal(Buffer.from(generateVapidKeys().privateKey, 'base64url').length, 32)
  const keys = generateVapidKeys()
  const header = vapidAuthorization('https://web.push.apple.com/abc', keys, Date.UTC(2026, 0, 1))
  const [, jwt, k] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(header)
  assert.equal(k, keys.publicKey)
  const [head, claims, signature] = jwt.split('.')
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { typ: 'JWT', alg: 'ES256' })
  const claim = JSON.parse(Buffer.from(claims, 'base64url'))
  assert.equal(claim.aud, 'https://web.push.apple.com')
  assert.equal(claim.exp, Date.UTC(2026, 0, 1) / 1000 + 12 * 3600)
  assert.match(claim.sub, /^https:\/\//)
  const point = Buffer.from(keys.publicKey, 'base64url')
  const publicKey = (await import('node:crypto')).createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } })
  assert.equal(
    (await import('node:crypto')).verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')),
    true,
    'the VAPID token verifies with the public key the phone subscribed with',
  )
  for (const ok of ['https://web.push.apple.com/a', 'https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x']) {
    assert.equal(isAllowedPushEndpoint(ok), true, ok)
  }
  for (const bad of ['http://web.push.apple.com/a', 'https://web.push.apple.com.evil.example/a', 'https://user:pw@web.push.apple.com/a', 'https://192.168.1.5/push', 'not a url']) {
    assert.equal(isAllowedPushEndpoint(bad), false, bad)
  }
  console.log('OK: web push encryption matches the published example; only known push services are accepted')
}

// ---- bind policy (pure) ------------------------------------------------------
{
  const fake = [
    { name: 'en0', address: '192.168.1.20', tailscale: false },
    { name: 'utun4', address: '100.101.4.7', tailscale: true },
  ]
  assert.equal(isTailscaleAddress('100.101.4.7'), true)
  assert.equal(isTailscaleAddress('100.63.0.1'), false)
  assert.equal(isTailscaleAddress('192.168.1.20'), false)
  for (const bad of ['0.0.0.0', '::', '', '127.0.0.1', 'localhost', '::1', '10.9.9.9']) {
    const check = validateBindAddress(bad, fake)
    assert.equal(check.ok, false, `refuses ${JSON.stringify(bad)}`)
  }
  assert.deepEqual(validateBindAddress('192.168.1.20', fake), { ok: true, address: '192.168.1.20' })
  assert.deepEqual(resolveBindAddress('tailscale', fake), { ok: true, address: '100.101.4.7' })
  assert.equal(resolveBindAddress('tailscale', [fake[0]]).ok, false, 'tailscale pref without a utun is an error, never a fallback')
  assert.equal(validateCompanionPort(48620), 48620)
  assert.equal(validateCompanionPort(80), null)
  assert.equal(validateCompanionPort('48620'), null)
  const table = {
    lo0: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    en0: [{ address: '192.168.1.20', family: 'IPv4', internal: false }, { address: 'fe80::1', family: 'IPv6', internal: false }],
    utun4: [{ address: '100.101.4.7', family: 'IPv4', internal: false }],
    utun1: [{ address: '10.8.0.2', family: 'IPv4', internal: false }],
  }
  const listed = listCompanionInterfaces(table)
  assert.deepEqual(listed.map((i) => i.address), ['100.101.4.7', '192.168.1.20', '10.8.0.2'], 'tailscale first, loopback and IPv6 dropped')
  assert.equal(listed[0].tailscale, true)
  assert.equal(listed[2].tailscale, false, 'a non-CGNAT utun is a plain VPN, not Tailscale')
  console.log('OK: bind policy refuses loopback, wildcard, unknown; prefers Tailscale')
}

// ---- device store --------------------------------------------------------------
{
  const store = new CompanionDeviceStore(root)
  assert.deepEqual(store.list(), [])
  const token = 'a'.repeat(43)
  const view = store.create('  Carlos\u0007 iPhone  ', token)
  assert.equal(view.name, 'Carlos iPhone', 'control characters stripped, trimmed')
  assert.equal('tokenHash' in view, false, 'the view never carries the hash')
  const file = JSON.parse(fs.readFileSync(path.join(root, 'companion', 'devices.json'), 'utf8'))
  assert.equal(file.devices[0].tokenHash, hashDeviceToken(token))
  assert.equal(JSON.stringify(file).includes(token), false, 'the token itself is never written')
  assert.equal(store.authenticate(token)?.id, view.id)
  assert.equal(store.authenticate('b'.repeat(43)), null)
  assert.equal(store.authenticate('short'), null)
  assert.equal(store.rename(view.id, 'Work phone').name, 'Work phone')
  assert.equal(store.revoke(view.id), true)
  assert.equal(store.authenticate(token), null, 'revoked token no longer authenticates')
  assert.equal(store.revoke(view.id), false)
  // Corrupt file → backup + reset.
  fs.writeFileSync(path.join(root, 'companion', 'devices.json'), '{not json')
  const recovered = new CompanionDeviceStore(root)
  assert.deepEqual(recovered.list(), [])
  assert.ok(fs.readdirSync(path.join(root, 'companion')).some((f) => f.startsWith('devices.corrupt-backup-')), 'corrupt file kept as a backup')
  const mode = fs.statSync(path.join(root, 'companion', 'devices.json')).mode & 0o777
  assert.equal(mode, 0o600, 'devices.json is private to the user')
  console.log('OK: device store hashes tokens, revokes, and recovers from corruption')
}

// ---- tool view -----------------------------------------------------------------
{
  const now = new Date().toISOString()
  const view = toCompanionTool({
    id: 't1', name: 'Secret Tool', launchCommand: 'API_KEY=sk-live-123 node server.js', tags: [], capabilities: [], agentAccess: [],
    favorite: false, env: { API_KEY: 'sk-live-123' }, notes: 'password hunter2', port: 3000, projectPath: '/tmp/x', createdAt: now, updatedAt: now,
  })
  const text = JSON.stringify(view)
  assert.equal(text.includes('sk-live'), false, 'launch command and env never reach the phone')
  assert.equal(text.includes('hunter2'), false, 'notes never reach the phone')
  assert.equal(view.hasProject, true)
  assert.equal(mintPairingCode().length, 8)
  assert.notEqual(mintPairingCode(), mintPairingCode())
  console.log('OK: the phone-facing tool view strips env, commands, and notes')
}

// ---- live server -------------------------------------------------------------------
const interfaces = listCompanionInterfaces()
if (interfaces.length === 0) {
  console.log('SKIP: no non-loopback IPv4 interface on this machine; live server checks not run')
  finish()
} else {
  await live(interfaces[0]).then(finish, (err) => { console.error(err); process.exitCode = 1; finish() })
}

async function live(iface) {
  const address = iface.address
  let cert = ensureCompanionCertificate(root, [address])
  assert.match(cert.fingerprint, /^[0-9a-f]{64}$/)
  assert.equal(fs.statSync(cert.keyPath).mode & 0o777, 0o600, 'private key is 0600')
  const again = ensureCompanionCertificate(root, [address])
  assert.equal(again.fingerprint, cert.fingerprint, 'a good certificate is never regenerated')
  assert.equal(certificateCoversAddress(cert.cert, address), true)
  assert.equal(certificateCoversAddress(cert.cert, '192.0.2.123'), false)
  const staleAddressRoot = fs.mkdtempSync(path.join(root, 'address-change-'))
  const original = ensureCompanionCertificate(staleAddressRoot, ['192.0.2.123'])
  const retained = ensureCompanionCertificate(staleAddressRoot, [address])
  assert.equal(retained.fingerprint, original.fingerprint, 'address changes do not silently replace trusted certificates')
  assert.equal(certificateCoversAddress(retained.cert, address), false)
  const renewed = replaceCompanionCertificate(staleAddressRoot, [address])
  assert.notEqual(renewed.fingerprint, original.fingerprint)
  assert.equal(certificateCoversAddress(renewed.cert, address), true)
  const backups = fs.readdirSync(path.dirname(renewed.certPath)).filter((name) => name.includes('.replaced-'))
  assert.equal(backups.length, 2, 'explicit replacement preserves the old key and certificate')
  assert.equal(fs.statSync(renewed.keyPath).mode & 0o777, 0o600)
  // A crash between the key and certificate renames must recover a usable pair.
  fs.writeFileSync(renewed.keyPath, cert.key)
  const repaired = ensureCompanionCertificate(staleAddressRoot, [address])
  const { createPrivateKey, X509Certificate } = require('node:crypto')
  assert.equal(new X509Certificate(repaired.cert).checkPrivateKey(createPrivateKey(repaired.key)), true)
  assert.ok(fs.readdirSync(path.dirname(repaired.certPath)).some((name) => name.includes('.key-mismatch-')))
  {
    const { X509Certificate } = await import('node:crypto')
    const parsed = new X509Certificate(cert.cert)
    const days = (Date.parse(parsed.validTo) - Date.parse(parsed.validFrom)) / 86_400_000
    assert.ok(days <= 825, `iOS refuses server certificates over 825 days (got ${days})`)
    assert.equal(parsed.ca, true, 'iOS only trusts a self-signed server certificate that is a CA')
    assert.match(parsed.subjectAltName || '', /IP Address:/, 'SAN carries the Mac address')
    assert.equal(certificateProblem(cert.cert), null)
    // A pre-fix certificate (10 years, CA:FALSE) is replaced on the next load.
    fs.writeFileSync(cert.certPath, oldStyleCert(cert.keyPath))
    const replaced = ensureCompanionCertificate(root, [address])
    assert.notEqual(replaced.fingerprint, cert.fingerprint, 'a certificate iOS cannot trust is regenerated')
    assert.ok(fs.readdirSync(path.dirname(cert.certPath)).some((f) => /companion-cert\.pem\.(too-long|not-ca)-/.test(f)), 'the old certificate is set aside, not deleted')
    assert.equal(certificateProblem(replaced.cert), null)
    cert = replaced
  }

  const library = new LibraryStore()
  const receipts = new ReceiptStore()
  const processes = new ProcessManager(library, {
    receipts,
    defaultOrigin: () => ({ kind: 'gui' }),
    onEvent: (channel, payload) => server.broadcast(channel, payload),
  })
  const devices = new CompanionDeviceStore(root)
  let clientCount = 0
  const host = {
    appVersion: '0.0.0-smoke',
    listTools: () => library.list(),
    listCollections: () => library.listCollections(),
    getStates: () => processes.getStates(),
    peekStates: () => processes.peekStates(),
    health: async () => [],
    board: () => [],
    start: (id, device) => processes.start(id, { origin: { kind: 'companion', client: device.name }, openUrlWhenReady: false }),
    stop: (id) => processes.stop(id),
    restart: (id, device) => processes.restart(id, { origin: { kind: 'companion', client: device.name }, openUrlWhenReady: false }),
    logs: (id, runId) => processes.getLogs(id, runId),
    errorReport: async () => 'report',
    receipts: (id) => receipts.list({ toolId: id, limit: 50 }),
    startCollection: async () => ({ collectionId: 'x', name: 'x', results: [] }),
    stopCollection: async () => ({ collectionId: 'x', name: 'x', results: [] }),
    keepAwakeActive: () => false,
    toolIcon: () => null,
    previewReady: () => false,
    previewGrant: async () => { throw new Error('no preview in this smoke') },
    listDrafts: () => drafts.map((d) => ({ ...d })),
    acceptDraft: async (id, updatedAt, device) => {
      const draft = drafts.find((d) => d.id === id)
      if (!draft) throw new Error('That draft is no longer waiting.')
      if (updatedAt && draft.updatedAt !== updatedAt) throw new Error('This draft changed after it was shown. Review it again before accepting.')
      drafts.splice(drafts.indexOf(draft), 1)
      decisions.push({ id, by: device.name, accepted: true })
      return { outcome: 'saved', message: 'Saved.' }
    },
    rejectDraft: (id, updatedAt, device) => {
      const at = drafts.findIndex((d) => d.id === id)
      if (updatedAt && drafts[at]?.updatedAt !== updatedAt) throw new Error('Draft changed')
      if (at >= 0) drafts.splice(at, 1)
      decisions.push({ id, by: device.name, accepted: false })
      return { outcome: 'rejected', message: 'Rejected. Nothing was saved.' }
    },
    // Phone alerts, as electron/companion.ts wires them.
    pushInfo: (device) => ({
      enabled: alertsOn,
      key: alertsOn ? vapid.publicKey : null,
      subscribed: devices.pushTargets().some((target) => target.id === device.id),
    }),
    pushSubscribe: (device, subscription) => {
      if (!alertsOn) throw new Error('Phone notifications are off.')
      devices.setPush(device.id, parsePushSubscription(subscription))
    },
    pushUnsubscribe: (device) => { devices.setPush(device.id, null) },
  }
  let alertsOn = false
  const vapid = ensureVapidKeys(path.join(root, 'companion'))
  const drafts = [
    { id: 'd1', name: 'Agent Draft', projectPath: '/tmp/agent-draft', launchCommand: 'TOKEN=*** npm start', port: 5250, envKeys: ['TOKEN'], client: 'smoke-agent', remotePreview: true, updatedAt: '2026-10-29T00:00:00.000Z' },
    { id: 'd2', name: 'Second Draft', projectPath: '/tmp/second', launchCommand: 'npm start', envKeys: [], updatedAt: '2026-10-29T00:00:01.000Z' },
  ]
  const decisions = []
  const server = new CompanionServer({
    host, devices,
    tls: { key: cert.key, cert: cert.cert, fingerprint: cert.fingerprint },
    onClientsChanged: (n) => { clientCount = n },
  })

  await assert.rejects(server.listen('127.0.0.1', 0), /loopback/, 'listen refuses loopback')
  await assert.rejects(server.listen('0.0.0.0', 0), /loopback|all-interface/, 'listen refuses 0.0.0.0')

  const info = await server.listen(address, 0)
  assert.equal(info.address, address)
  console.log(`OK: companion listening on ${info.url} (smoke, ephemeral port)`)

  const request = (method, p, { token, body, headers = {} } = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body)
    const req = https.request({
      host: address, port: info.port, method, path: p, rejectUnauthorized: false,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(payload ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}),
        ...headers,
      },
    }, (res) => {
      let text = ''
      res.on('data', (c) => { text += c })
      res.on('end', () => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null, headers: res.headers }))
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })

  // Plain HTTP on the TLS port never gets a response.
  await new Promise((resolve, reject) => {
    const socket = net.connect(info.port, address, () => {
      socket.write(`GET /api/overview HTTP/1.1\r\nHost: ${address}\r\n\r\n`)
    })
    let data = ''
    socket.on('data', (c) => { data += c })
    socket.on('close', () => { assert.equal(data.includes('HTTP/1.1 200'), false, 'plain HTTP must not be served'); resolve() })
    socket.on('error', () => resolve())
    setTimeout(() => { socket.destroy(); reject(new Error('plain HTTP socket stayed open')) }, 3000).unref()
  })
  console.log('OK: plain HTTP is refused')

  // No token → 401 with a fixed body; the same body for a wrong token.
  const anon = await request('GET', '/api/overview')
  assert.equal((await request('GET', '//[', { headers: { connection: 'Upgrade', upgrade: 'websocket' } })).status, 400, 'malformed upgrade is rejected before authentication')
  assert.equal(anon.status, 401)
  const wrong = await request('GET', '/api/overview', { token: 'x'.repeat(43) })
  assert.equal(wrong.status, 401)
  assert.deepEqual(anon.body, wrong.body, 'missing and wrong tokens are indistinguishable')
  assert.equal(anon.headers['cache-control'], 'no-store')

  // Pairing: no live code → 400; wrong code → 400; the right code once.
  assert.equal(server.pairingState(), null)
  assert.equal((await request('POST', '/api/pair', { body: { code: 'ABCDEFGH' } })).status, 400, 'no pairing in progress')
  assert.throws(() => { const s2 = new CompanionServer({ host, devices, tls: { key: cert.key, cert: cert.cert, fingerprint: cert.fingerprint } }); s2.beginPairing() }, /Turn Companion on/, 'pairing needs a running server')
  const pairing = server.beginPairing()
  assert.ok(pairing.url.startsWith(`${info.url}/pair#`))
  assert.ok(pairing.url.endsWith(`.${cert.fingerprint}`), 'QR carries the certificate fingerprint')
  const code = pairing.url.split('#')[1].split('.')[0]
  assert.equal(code.length, 8)
  assert.equal((await request('POST', '/api/pair', { body: { code: 'ZZZZZZZZ' } })).status, 400, 'wrong code refused')
  assert.equal((await request('POST', '/api/pair', { body: { code: 'é'.repeat(8) } })).status, 400, 'non-ASCII code is rejected without a byte-length exception')
  assert.ok(server.pairingState(), 'a wrong guess does not consume the code')
  const paired = await request('POST', '/api/pair', { body: { code: code.toLowerCase(), name: 'Smoke iPhone' } })
  assert.equal(paired.status, 200)
  assert.equal(typeof paired.body.token, 'string')
  assert.equal(paired.body.device.name, 'Smoke iPhone')
  assert.equal(server.pairingState(), null, 'code is single use')
  assert.equal((await request('POST', '/api/pair', { body: { code } })).status, 400, 'reused code refused')
  const token = paired.body.token
  console.log('OK: pairing code is single-use and mints a device token')

  // Expiry: a 1 ms code is dead before it can be used.
  server.beginPairing(1)
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(server.pairingState(), null, 'expired pairing clears itself')
  assert.equal((await request('POST', '/api/pair', { body: { code } })).status, 400)

  // Authenticated overview matches the ProcessManager.
  const overview = await request('GET', '/api/overview', { token })
  assert.equal(overview.status, 200)
  assert.deepEqual(overview.body.states, await processes.getStates(), 'state stream matches ProcessManager.getStates()')
  assert.equal(overview.body.appVersion, '0.0.0-smoke')
  assert.equal(Array.isArray(overview.body.tools), true)
  const me = await request('GET', '/api/me', { token })
  assert.equal(me.body.id, paired.body.device.id)
  assert.equal('tokenHash' in me.body, false)

  // Agent registrations: the overview carries them; accept and reject go
  // through the host, and a stale card is refused rather than accepted blind.
  assert.equal(overview.body.drafts.length, 2, 'the overview carries waiting drafts')
  assert.equal(overview.body.drafts[0].remotePreview, true, 'the phone sees that preview was requested')
  assert.equal((await request('GET', '/api/drafts')).status, 401, 'drafts need a paired phone')
  const listed = await request('GET', '/api/drafts', { token })
  assert.equal(listed.body.map((d) => d.id).join(','), 'd1,d2')
  const stale = await request('POST', '/api/drafts/d1/accept', { token, body: { updatedAt: 'not-the-shown-revision' } })
  assert.equal(stale.status, 409, 'a draft that changed since it was shown is not accepted')
  assert.match(stale.body.error, /changed after it was shown/)
  const accepted = await request('POST', '/api/drafts/d1/accept', { token, body: { updatedAt: '2026-10-29T00:00:00.000Z' } })
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body))
  assert.equal(accepted.body.outcome, 'saved')
  const oldReject = await request('POST', '/api/drafts/d2/reject', { token, body: { updatedAt: 'stale' } })
  assert.equal(oldReject.status, 409)
  const rejected = await request('POST', '/api/drafts/d2/reject', { token, body: { updatedAt: listed.body[1].updatedAt } })
  assert.equal(rejected.body.outcome, 'rejected')
  assert.equal((await request('POST', '/api/drafts/d1/accept', { token, body: {} })).status, 404, 'a decided draft is gone')
  assert.deepEqual(decisions.map((d) => `${d.id}:${d.accepted ? 'accept' : 'reject'}:${d.by}`), ['d1:accept:Smoke iPhone', 'd2:reject:Smoke iPhone'], 'the host saw who decided')
  assert.equal((await request('GET', '/api/overview', { token })).body.drafts.length, 0)
  console.log('OK: a phone can accept or reject agent registrations; stale cards are refused')

  // Unknown tool → 404; unknown route → 404; wrong method → 405.
  assert.equal((await request('POST', '/api/tools/nope/start', { token })).status, 404)
  assert.equal((await request('GET', '/api/nothing', { token })).status, 404)
  assert.equal((await request('GET', '/api/pair', { token })).status, 405)

  // Live stream: hello carries states; the token rides as a subprotocol.
  const ws = new WebSocket(`wss://${address}:${info.port}/ws`, [COMPANION_WS_PROTOCOL, token], { rejectUnauthorized: false })
  const messages = []
  const hello = await new Promise((resolve, reject) => {
    ws.on('message', (data) => { const m = JSON.parse(String(data)); messages.push(m); if (m.type === 'hello') resolve(m) })
    ws.on('error', reject)
    setTimeout(() => reject(new Error('no hello')), 4000).unref()
  })
  assert.deepEqual(hello.states, await processes.getStates(), 'hello carries the probed state table')
  assert.equal(hello.device.id, paired.body.device.id)
  assert.equal(clientCount, 1, 'onClientsChanged fired')
  // A socket without the token is refused at upgrade.
  await new Promise((resolve) => {
    const bad = new WebSocket(`wss://${address}:${info.port}/ws`, [COMPANION_WS_PROTOCOL], { rejectUnauthorized: false })
    bad.on('open', () => { bad.close(); assert.fail('tokenless socket must not open') })
    bad.on('error', () => resolve())
    bad.on('unexpected-response', (_req, res) => { assert.equal(res.statusCode, 401); resolve() })
  })
  console.log('OK: live stream says hello to a paired phone and refuses an unpaired one')

  // Start the fixture from the "phone": receipt carries companion provenance, the stream reports it.
  const fixture = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../fixtures/sample-tool')
  const now = new Date().toISOString()
  const tool = library.save({
    id: `smoke-companion-${Date.now()}`, name: 'Sample Tool', tags: [], capabilities: [], agentAccess: [], favorite: false,
    projectPath: fixture, launchCommand: 'PORT=8766 node server.mjs', url: 'http://127.0.0.1:8766', port: 8766,
    createdAt: now, updatedAt: now,
  })
  const started = await request('POST', `/api/tools/${tool.id}/start`, { token })
  assert.equal(started.status, 200, JSON.stringify(started.body))
  assert.equal(started.body.status, 'running', started.body.message)
  assert.equal(started.body.startedBy?.kind, 'companion')
  assert.equal(started.body.startedBy?.client, 'Smoke iPhone')
  await new Promise((r) => setTimeout(r, 100))
  assert.ok(messages.some((m) => m.type === 'process:update' && m.state.toolId === tool.id && m.state.status === 'running'), 'process:update reached the phone')
  assert.ok(messages.some((m) => m.type === 'logs:line' && m.line.toolId === tool.id), 'log lines reach the phone')
  const logs = await request('GET', `/api/tools/${tool.id}/logs`, { token })
  assert.ok(logs.body.some((l) => l.text.includes('Sample tool listening')))
  const receiptsNow = await request('GET', `/api/tools/${tool.id}/receipts`, { token })
  assert.equal(receiptsNow.body[0]?.startedBy?.kind, 'companion', 'the receipt records the phone as the origin')
  const stopped = await request('POST', `/api/tools/${tool.id}/stop`, { token })
  assert.equal(stopped.body.status, 'stopped')
  console.log('OK: a phone can start and stop a tool; receipts say so')

  // Phone alerts: a subscription is stored on the Mac only, checked, and never shown back.
  {
    const phoneKeys = generateVapidKeys()
    const subscription = { endpoint: 'https://web.push.apple.com/QExampleToken', keys: { p256dh: phoneKeys.publicKey, auth: Buffer.alloc(16, 7).toString('base64url') } }
    assert.equal((await request('GET', '/api/push/key')).status, 401, 'push info needs a token')
    assert.deepEqual((await request('GET', '/api/push/key', { token })).body, { enabled: false, key: null, subscribed: false })
    assert.equal((await request('POST', '/api/push/subscribe', { token, body: subscription })).status, 400, 'refused while alerts are off on the Mac')
    alertsOn = true
    assert.equal((await request('GET', '/api/push/key', { token })).body.key, vapid.publicKey)
    assert.equal((await request('POST', '/api/push/subscribe', { token, body: { ...subscription, endpoint: 'https://evil.example/push' } })).status, 400, 'only known push services')
    assert.equal((await request('POST', '/api/push/subscribe', { token, body: { ...subscription, endpoint: 'https://web.push.apple.com.evil.example/x' } })).status, 400)
    assert.equal((await request('POST', '/api/push/subscribe', { token, body: { ...subscription, keys: { p256dh: 'AAAA', auth: 'AAAA' } } })).status, 400, 'keys are checked')
    assert.equal((await request('POST', '/api/push/subscribe', { token, body: subscription })).status, 200)
    assert.equal((await request('GET', '/api/push/key', { token })).body.subscribed, true)
    const me = await request('GET', '/api/me', { token })
    assert.equal(me.body.notifications, true)
    assert.equal(JSON.stringify(me.body).includes('QExampleToken'), false, 'the subscription never travels back to the phone')
    assert.equal(devices.pushTargets().length, 1)
    assert.equal((await request('DELETE', '/api/push/subscribe', { token })).status, 200)
    assert.equal(devices.pushTargets().length, 0)
    assert.equal((await request('POST', '/api/push/subscribe', { token, body: subscription })).status, 200)
    assert.equal((await request('PUT', '/api/push/subscribe', { token })).status, 405)
    console.log('OK: a phone can turn alerts on and off; the subscription is checked and kept on the Mac')
  }

  // Revoke: next request 401 and the live socket drops now.
  const closed = new Promise((resolve) => ws.on('close', (codeNum) => resolve(codeNum)))
  server.revokeDevice(paired.body.device.id)
  assert.equal(await closed, 4001, 'revoked phone loses its stream at once')
  assert.equal(devices.pushTargets().length, 0, 'revoking a phone drops its alert subscription')
  assert.equal((await request('GET', '/api/overview', { token })).status, 401, 'revoked token is refused on the next request')
  assert.equal(clientCount, 0)

  // Rate limit: a source that keeps failing gets 429.
  let limited = false
  for (let i = 0; i < 25; i += 1) {
    const r = await request('GET', '/api/overview', { token: 'y'.repeat(43) })
    if (r.status === 429) { limited = true; break }
  }
  assert.equal(limited, true, 'repeated auth failures are rate limited')
  console.log('OK: revoke takes effect at once; brute force is rate limited')

  // Static: without a built bundle the app route is a clear 404, never a directory listing.
  const page = await request('GET', '/')
  assert.equal(page.status, 404)
  const manifest = await request('GET', '/manifest.webmanifest')
  assert.equal(manifest.status, 200)
  assert.equal(manifest.body.display, 'standalone')

  // Static files are read whole, never streamed: in a packaged Shelf the
  // bundle is inside app.asar, where fs.createReadStream extracts to a temp
  // file that macOS purges after three days (ENOENT on the next phone load,
  // reported from 2.4.1). The source check is the regression guard; the
  // second server proves the whole-file path serves, 404s, and contains.
  const serverSource = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '../shared/companion-server.ts'), 'utf8')
  assert.equal(serverSource.includes('createReadStream('), false, 'companion-server must not stream files (asar temp-copy trap)')
  const staticRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-companion-static-'))
  fs.mkdirSync(path.join(staticRoot, 'companion'))
  fs.mkdirSync(path.join(staticRoot, 'assets'))
  fs.writeFileSync(path.join(staticRoot, 'companion', 'index.html'), '<!doctype html><title>Shelf Companion</title>')
  fs.writeFileSync(path.join(staticRoot, 'assets', 'app.js'), 'console.log("phone")')
  fs.writeFileSync(path.join(staticRoot, 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  const served = new CompanionServer({ host, devices, tls: { key: cert.key, cert: cert.cert, fingerprint: cert.fingerprint }, staticRoot, iconPngPath: path.join(staticRoot, 'icon.png') })
  const servedInfo = await served.listen(address, 0)
  const raw = (route) => new Promise((resolve, reject) => {
    https.get({ host: address, port: servedInfo.port, path: route, rejectUnauthorized: false }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    }).on('error', reject)
  })
  const index = await raw('/')
  assert.equal((await raw('//[')).status, 400, 'malformed target returns a controlled response')
  assert.equal(index.status, 200)
  assert.equal(index.headers['content-length'], String(index.body.length), 'whole-file response carries its length')
  assert.match(index.body.toString(), /Shelf Companion/)
  assert.equal((await raw('/tools/abc')).status, 200, 'every app route serves the index')
  const worker = await raw('/sw.js')
  assert.equal(worker.status, 200)
  assert.match(worker.headers['content-type'], /javascript/, 'the service worker is served as a script at the root')
  assert.equal(worker.headers['cache-control'], 'no-cache')
  assert.match(worker.body.toString(), /showNotification/)
  const asset = await raw('/assets/app.js')
  assert.equal(asset.status, 200)
  assert.match(asset.headers['content-type'], /javascript/)
  assert.equal((await raw('/assets/missing.js')).status, 404)
  assert.equal((await raw('/assets/..%2Fcompanion/index.html')).status, 404, 'no escape from assets')
  const png = await raw('/apple-touch-icon.png')
  assert.equal(png.status, 200)
  assert.equal(png.body.length, 4)
  await served.close()
  fs.rmSync(staticRoot, { recursive: true, force: true })
  console.log('OK: the phone bundle is served by whole-file reads with 404s for anything outside it')

  await server.close()
  assert.equal(server.listening, null)
  console.log('OK: companion server smoke passed')
}

/** A certificate the way Phase A minted it: ten years, CA:FALSE. */
function oldStyleCert(keyPath) {
  const { execFileSync } = require('node:child_process')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-old-cert-'))
  const cfg = path.join(dir, 'o.cnf')
  fs.writeFileSync(cfg, '[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=Shelf Companion\n[v3]\nbasicConstraints=CA:FALSE\nsubjectAltName=IP:127.0.0.1\n')
  const out = path.join(dir, 'c.pem')
  execFileSync('/usr/bin/openssl', ['req', '-x509', '-new', '-key', keyPath, '-sha256', '-days', '3650', '-out', out, '-config', cfg], { stdio: 'ignore' })
  const pem = fs.readFileSync(out, 'utf8')
  fs.rmSync(dir, { recursive: true, force: true })
  return pem
}

function finish() {
  fs.rmSync(root, { recursive: true, force: true })
  if (process.exitCode) process.exit(process.exitCode)
}
