import fs from 'node:fs'
import path from 'node:path'
import { atomicWriteFileSync, withFileLockSync } from './atomic-file'

/** Where a config really lives. Dotfile setups link it from another folder. */
function resolveLinkedFile(file: string): string {
  try { return fs.realpathSync(file) } catch { /* missing, or a link to a missing file */ }
  try { return path.resolve(path.dirname(file), fs.readlinkSync(file)) } catch { return file }
}

/** Preserve unrelated settings, reject stale edits, and keep config/backup owner-only. */
export function replaceClientConfig(configPath: string, nextText: string, expectedText: string): string | undefined {
  // Replacing the link itself would leave the linked file behind, out of date.
  const target = resolveLinkedFile(configPath)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  return withFileLockSync(target, () => {
    const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : ''
    if (current !== expectedText) throw new Error('Client settings changed while Shelf was editing them. Retry to preserve the newer settings.')
    let backupPath: string | undefined
    if (current && current.trim() !== nextText.trim()) {
      // Beside the link, not its target: that folder may be a shared repository.
      backupPath = `${configPath}.shelf-backup`
      atomicWriteFileSync(backupPath, current)
    }
    const latest = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : ''
    if (latest !== expectedText) throw new Error('Client settings changed before the write. Shelf kept the newer settings; retry.')
    atomicWriteFileSync(target, nextText.endsWith('\n') ? nextText : `${nextText}\n`)
    return backupPath
  })
}
