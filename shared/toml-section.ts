/**
 * Surgical TOML table helpers for Codex MCP config.
 * Avoids full parse/re-serialize so unrelated tables (and secrets) keep their formatting.
 */

/** Escape a value as a TOML basic string. */
export function tomlBasicString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

export function tomlStringArray(values: string[]): string {
  return `[${values.map(tomlBasicString).join(', ')}]`
}

const KEY_PART = /\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|([A-Za-z0-9_-]+))\s*/y

/**
 * The dotted path of a `[table]` or `[[array.of.tables]]` header, with quoted
 * keys and a trailing comment allowed. Null when the line is not a header; an
 * empty path when it starts like one but cannot be read.
 */
function parseTomlHeader(line: string): { path: string[]; array: boolean } | null {
  const open = line.match(/^\s*(\[\[?)/)
  if (!open) return null
  const array = open[1] === '[['
  const unreadable = { path: [], array }
  const path: string[] = []
  let at = open[0].length
  for (;;) {
    KEY_PART.lastIndex = at
    const part = KEY_PART.exec(line)
    if (!part) return unreadable
    path.push(part[1] !== undefined ? part[1].replace(/\\(["\\])/g, '$1') : part[2] ?? part[3])
    at = KEY_PART.lastIndex
    if (line[at] !== '.') break
    at += 1
  }
  const close = array ? ']]' : ']'
  if (!line.startsWith(close, at) || !/^\s*(#.*)?$/.test(line.slice(at + close.length))) return unreadable
  return { path, array }
}

/**
 * Pair each line with its table header, if it is one. A line inside a
 * multi-line string or array can look exactly like a header and is not.
 */
function scanTomlLines(toml: string): { lines: { line: string; header: ReturnType<typeof parseTomlHeader> }[]; closed: boolean } {
  let quote: string | null = null
  let depth = 0
  const lines = toml.split('\n').map((line) => {
    if (!quote && depth === 0) {
      const header = parseTomlHeader(line)
      if (header) return { line, header }
    }
    for (let i = 0; i < line.length; i++) {
      const char = line[i]
      if (quote) {
        if (char === '\\' && quote[0] === '"') i += 1
        else if (line.startsWith(quote, i)) {
          i += quote.length - 1
          quote = null
        }
      } else if (char === '#') break
      else if (char === '"' || char === "'") {
        quote = line.startsWith(char.repeat(3), i) ? char.repeat(3) : char
        i += quote.length - 1
      } else if (char === '[' || char === '{') depth += 1
      else if (char === ']' || char === '}') depth = Math.max(0, depth - 1)
    }
    // Only triple-quoted strings continue on the next line.
    if (quote?.length === 1) quote = null
    return { line, header: null }
  })
  return { lines, closed: !quote && depth === 0 }
}

/**
 * Remove a table and all of its dotted children (e.g. mcp_servers.shelf + .env).
 * Leaves every other line untouched, comments above the next table included.
 */
export function removeTomlTables(toml: string, tableName: string): string {
  const { lines, closed } = scanTomlLines(toml)
  // Past an unclosed string or list there is no telling where a table ends.
  if (!closed) throw new Error('config.toml has an unclosed string or list. Fix it, then try again. Shelf changed nothing.')
  const target = tableName.split('.')
  const out: string[] = []
  let skipping = false
  let comments: string[] = []
  const keepComments = () => {
    const first = comments.findIndex((line) => line.trim())
    if (first >= 0) out.push(...comments.slice(first))
    comments = []
  }
  for (const { line, header } of lines) {
    if (header) {
      const wasSkipping = skipping
      skipping = target.every((part, i) => header.path[i] === part)
      if (wasSkipping && !skipping) keepComments()
      comments = []
    } else if (skipping) {
      if (/^\s*(#|$)/.test(line)) comments.push(line)
      else comments = []
    }
    if (!skipping) out.push(line)
  }
  if (skipping) keepComments()
  while (out.length > 0 && !out[out.length - 1].trim()) out.pop()
  return out.join('\n')
}

/** Append (or replace) a top-level table body. */
export function upsertTomlTable(
  toml: string,
  tableName: string,
  bodyLines: string[],
): string {
  const base = removeTomlTables(toml || '', tableName)
  const block = [`[${tableName}]`, ...bodyLines, ''].join('\n')
  if (!base.trim()) return block
  return `${base}\n\n${block}`
}

/** Return lines inside `[tableName]` until the next `[…]` header (exclusive). */
export function readTomlTableLines(toml: string, tableName: string): string[] | null {
  let collecting = false
  const body: string[] = []
  for (const { line, header } of scanTomlLines(toml).lines) {
    if (header) {
      if (collecting) break
      collecting = !header.array && header.path.join('\0') === tableName.split('.').join('\0')
      continue
    }
    if (collecting) body.push(line)
  }
  return collecting || body.length ? body : null
}

/** Parse a TOML basic/literal string (quoted). */
export function parseTomlQuotedString(raw: string): string | undefined {
  const trimmed = raw.trim()
  const basic = trimmed.match(/^"(.*)"$/s)
  if (basic) {
    return basic[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\')
  }
  const literal = trimmed.match(/^'(.*)'$/s)
  if (literal) return literal[1]
  return undefined
}

/** Read `key = "…"` from table body lines. */
export function readTomlStringKey(lines: string[], key: string): string | undefined {
  const re = new RegExp(`^\\s*${key}\\s*=\\s*(.+?)\\s*$`)
  for (const line of lines) {
    const m = line.match(re)
    if (!m) continue
    const quoted = parseTomlQuotedString(m[1])
    if (quoted != null) return quoted
  }
  return undefined
}

/** Read `key = ["a", "b"]` from table body lines. */
export function readTomlStringArrayKey(lines: string[], key: string): string[] | undefined {
  const re = new RegExp(`^\\s*${key}\\s*=\\s*\\[(.*)\\]\\s*$`)
  for (const line of lines) {
    const m = line.match(re)
    if (!m) continue
    const inner = m[1].trim()
    if (!inner) return []
    const values: string[] = []
    // Split on commas that sit outside quotes (stdio MCP args are simple paths).
    const parts = inner.split(',').map((p) => p.trim()).filter(Boolean)
    for (const part of parts) {
      const v = parseTomlQuotedString(part)
      if (v == null) return undefined
      values.push(v)
    }
    return values
  }
  return undefined
}
