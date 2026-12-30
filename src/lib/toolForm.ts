/**
 * Pure helpers for Add/Edit tool form state.
 */
import type { Tool } from '../types'

export const TOOL_FORM_ADVANCED_KEY = 'shelf.toolForm.advancedOpen'

export function emptyTool(defaults?: {
  iconLucide?: string
  iconColor?: string
  iconBackground?: string
}): Tool {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    name: '',
    description: '',
    tags: [],
    capabilities: [],
    agentAccess: [],
    favorite: false,
    launchCommand: '',
    iconLucide: defaults?.iconLucide,
    iconColor: defaults?.iconColor,
    iconBackground: defaults?.iconBackground,
    createdAt: now,
    updatedAt: now,
  }
}

export function parseTags(text: string): string[] {
  return text.split(',').map((tag) => tag.trim()).filter(Boolean)
}

/**
 * One phrase per line (the field's hint). Commas belong to the phrase:
 * "Collect client, production and development details" is one task.
 */
export function parseCapabilities(text: string): string[] {
  return text.split('\n').map((capability) => capability.trim()).filter(Boolean)
}

/** Quoted only when plain `KEY=value` would not read back the same. */
function envValueToText(value: string): string {
  if (!/[\r\n]|^["'\s]|\s$/.test(value)) return value
  const escapes: Record<string, string> = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r' }
  return `"${value.replace(/[\\"\n\r]/g, (char) => escapes[char])}"`
}

export function envToText(env?: Record<string, string>): string {
  if (!env) return ''
  return Object.entries(env)
    .map(([k, v]) => `${k}=${envValueToText(v)}`)
    .join('\n')
}

const ENV_LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=(.*)$/
/** A whole quoted value, which may span lines, with an optional comment after it. */
const QUOTED_VALUE = /^\s*(?:"((?:[^"\\]|\\[\s\S])*)"|'([^']*)')\s*(?:#.*)?$/

export interface ParsedEnv {
  env: Record<string, string> | undefined
  /** 1-based numbers of lines that are not a variable, a comment or blank. */
  invalidLines: number[]
}

/** Read `.env`-style text: comments, `export`, and quoted or multi-line values. */
export function parseEnvText(text: string): ParsedEnv {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const entries: Array<[string, string]> = []
  const invalidLines: number[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd()
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    const match = line.match(ENV_LINE)
    if (!match) {
      invalidLines.push(i + 1)
      continue
    }
    const [, key, raw] = match
    const quote = raw.trimStart()[0]
    let value = raw
    if (quote === '"' || quote === "'") {
      let end = i
      let quoted = raw.match(QUOTED_VALUE)
      // No closing quote on this line: a pasted certificate or key runs on.
      const closes = quote === '"' ? /^\s*"(?:[^"\\]|\\[\s\S])*"/ : /^\s*'[^']*'/
      for (let joined = raw; !quoted && !closes.test(joined) && end + 1 < lines.length;) {
        end += 1
        joined += `\n${lines[end]}`
        quoted = joined.match(QUOTED_VALUE)
      }
      if (quoted) {
        i = end
        value = quoted[2] ?? quoted[1].replace(/\\([nr"\\])/g, (_all, char: string) =>
          ({ n: '\n', r: '\r' })[char] ?? char)
      } else if (!closes.test(raw)) {
        invalidLines.push(i + 1)
        continue
      }
    }
    entries.push([key, value])
  }
  return { env: entries.length ? Object.fromEntries(entries) : undefined, invalidLines }
}

export function hasLaunchOptions(tool: Tool): boolean {
  return Boolean(tool.stopCommand?.trim() || tool.autoRestart || tool.remotePreview)
}
