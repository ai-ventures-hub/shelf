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

export function envToText(env?: Record<string, string>): string {
  if (!env) return ''
  return Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')
}

export function textToEnv(text: string): Record<string, string> | undefined {
  // Join wrapped continuation lines (no `=`) onto the previous KEY=value entry.
  const entries: Array<[string, string]> = []
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trimEnd()
    if (!line.trim()) continue
    const idx = line.indexOf('=')
    const looksLikeKey = idx > 0 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(line.slice(0, idx).trim())
    if (looksLikeKey) {
      entries.push([line.slice(0, idx).trim(), line.slice(idx + 1)])
      continue
    }
    if (entries.length > 0) {
      entries[entries.length - 1][1] += line.trim()
    }
  }

  if (entries.length === 0) return undefined
  return Object.fromEntries(entries)
}

export function hasLaunchOptions(tool: Tool): boolean {
  return Boolean(tool.stopCommand?.trim() || tool.autoRestart || tool.remotePreview)
}
