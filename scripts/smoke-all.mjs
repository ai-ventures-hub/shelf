/**
 * Pre-product gate: run process, path, electron, and MCP smokes in sequence.
 * Exit non-zero on first failure.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const smokeDataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-smoke-all-'))

function run(label, command, args) {
  return new Promise((resolve, reject) => {
    console.log(`\n==> ${label}`)
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    env.SHELF_DATA_ROOT = smokeDataRoot
    const child = spawn(command, args, {
      cwd: root,
      stdio: 'inherit',
      env,
    })
    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${label} failed with exit code ${code}`))
    })
  })
}

async function main() {
  console.log(`OK: isolated smoke data root ${smokeDataRoot}`)
  await run('bridge parity', 'node', ['scripts/smoke-bridge.mjs'])
  await run('process smoke', 'node', ['scripts/smoke-process.mjs'])
  await run('quick-open ranking', 'node', ['scripts/smoke-quick-open.mjs'])
  await run('electron compile', 'npx', ['tsc', '-p', 'tsconfig.electron.json'])
  await run('atomic file locks', 'node', ['scripts/smoke-atomic-file.mjs'])
  await run('renderer navigation boundaries', 'node', ['scripts/run-electron-smoke.mjs', 'scripts/smoke-navigation.cjs'])
  await run('phase 3 workflows', 'node', ['scripts/smoke-phase3.mjs'])
  await run('main error log', 'node', ['scripts/smoke-main-errors.mjs'])
  await run('desktop UI state and navigation', 'node', ['scripts/smoke-desktop-ui.mjs'])
  await run('renderer classes and contrast', 'node', ['scripts/smoke-css-classes.mjs'])
  await run('phase 2 boundaries', 'node', ['scripts/smoke-phase2.mjs'])
  await run('phase 1 regressions', 'node', ['scripts/smoke-phase1.mjs'])
  await run('recovery regressions', 'node', ['scripts/smoke-recovery.mjs'])
  await run('audit regressions', 'node', ['scripts/smoke-audit-fixes.mjs'])
  await run('port and lifecycle audit regressions', 'node', ['scripts/smoke-audit-ports.mjs'])
  await run('library safety', 'node', ['scripts/smoke-library-safety.mjs'])
  await run('prefs uiMode', 'node', ['scripts/smoke-prefs.mjs'])
  await run('capability intelligence', 'node', ['scripts/smoke-capabilities.mjs'])
  await run('design engine', 'node', ['scripts/smoke-design.mjs'])
  await run('design token extraction', 'node', ['scripts/smoke-design-extract.mjs'])
  await run('tool health', 'node', ['scripts/smoke-health.mjs'])
  await run('security hardening', 'node', ['scripts/smoke-hardening.mjs'])
  await run('smart import', 'node', ['scripts/smoke-import.mjs'])
  await run('receipts', 'node', ['scripts/smoke-receipts.mjs'])
  await run('receipt export', 'node', ['scripts/smoke-receipt-export.mjs'])
  await run('shelf url', 'node', ['scripts/smoke-shelf-url.mjs'])
  await run('launch diagnostics', 'node', ['scripts/smoke-diagnostics.mjs'])
  await run('project bootstrap', 'node', ['scripts/smoke-bootstrap.mjs'])
  await run('register project', 'node', ['scripts/smoke-register.mjs'])
  await run('morning board', 'node', ['scripts/smoke-morning.mjs'])
  await run('tool drafts', 'node', ['scripts/smoke-drafts.mjs'])
  await run('draft acceptance', 'node', ['scripts/smoke-draft-accept.mjs'])
  await run('tool starter', 'node', ['scripts/smoke-tool-starter.mjs'])
  await run('adopt-by-port', 'node', ['scripts/smoke-adopt.mjs'])
  await run('adopt deep/cross-process', 'node', ['scripts/smoke-adopt-deep.mjs'])
  await run('stack + provenance', 'node', ['scripts/smoke-stack.mjs'])
  await run('electron smoke', 'npx', ['electron', 'scripts/smoke-electron.cjs'])
  await run('mcp build', 'npm', ['run', 'mcp:build'])
  await run('claude connect', 'node', ['scripts/smoke-claude-connect.mjs'])
  await run('claude code connect', 'node', ['scripts/smoke-claude-code-connect.mjs'])
  await run('cursor connect', 'node', ['scripts/smoke-cursor-connect.mjs'])
  await run('codex connect', 'node', ['scripts/smoke-codex-connect.mjs'])
  await run('mcp path preference', 'node', ['scripts/smoke-mcp-path.mjs'])
  await run('phase 4 project context', 'node', ['scripts/smoke-phase4.mjs'])
  await run('verification workflows', 'node', ['scripts/smoke-verification.mjs'])
  await run('mcp smoke', 'node', ['scripts/smoke-mcp.mjs'])
  await run('gateway, checked readiness, idle stop', 'node', ['scripts/smoke-gateway.mjs'])
  await run('December 2026 audit regressions', 'node', ['scripts/smoke-audit-2026-12.mjs'])
  await run('smaller December 2026 audit regressions', 'node', ['scripts/smoke-audit-2026-12-small.mjs'])
  await run('collection start and stop results', 'node', ['scripts/smoke-stack-results.mjs'])
  await run('merging edits with changes saved elsewhere', 'node', ['scripts/smoke-edit-conflicts.mjs'])
  await run('mcp new-tool prompt', 'node', ['scripts/smoke-mcp-new-tool.mjs'])
  await run('companion preview proxy', 'node', ['scripts/smoke-companion-preview.mjs'])
  await run('tool sharing', 'node', ['scripts/smoke-sharing.mjs'])
  await run('team catalog', 'node', ['scripts/smoke-catalog.mjs'])
  await run('companion server', 'node', ['scripts/smoke-companion.mjs'])
  await run('design engine stress', 'node', ['scripts/smoke-design-stress.mjs'])
  console.log('\nOK: smoke:all passed')
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => {
    fs.rmSync(smokeDataRoot, { recursive: true, force: true })
  })
