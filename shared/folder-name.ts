/** Strip C0/C1 control characters (keeps \n and \t when `multiline`). */
export function stripControl(value: string, multiline = false): string {
  return multiline
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, '')
    : value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
}

/**
 * Folder-safe form of a manifest name for `~/Shelf Tools/<name>`: no path
 * separators, no dot-leading segments, no traversal — a name can never pick
 * the destination's parent.
 */
export function folderNameFor(name: string): string {
  const cleaned = stripControl(name)
    // Conservative charset: the name also appears in paths we hand to git
    // and to the shell's cwd, so keep it boring — letters, digits, space,
    // dot, underscore, hyphen. Everything else collapses to a hyphen.
    .replace(/[^\p{L}\p{N} ._-]+/gu, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/-{2,}/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.\-]+|[\s.\-]+$/g, '')
    .trim()
  const safe = cleaned || 'shared-tool'
  return safe.length > 64 ? safe.slice(0, 64).replace(/[\s.\-]+$/, '') || 'shared-tool' : safe
}
