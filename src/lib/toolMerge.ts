/**
 * Combine the open edit form with a version of the tool saved elsewhere (an
 * agent, the phone, a port Shelf detected). Settings only one side changed are
 * merged; settings both sides changed keep the user's value and are returned
 * as conflicts for the user to settle.
 */
import type { Tool } from '../types'
import { envToText, parseCapabilities, parseEnvText, parseTags } from './toolForm'

/** The form as the user sees it: these three fields are edited as text. */
export interface ToolDraft {
  form: Tool
  tagsText: string
  capabilitiesText: string
  envText: string
}

export interface ToolMerge extends ToolDraft {
  /** Labels of settings taken from the other version. */
  updated: string[]
  /** Ids of settings both sides changed; see describeConflict. */
  conflicts: string[]
}

/** Settings that only make sense together are settled together. */
const SETTINGS: Array<{ id: string; label: string; keys: Array<keyof Tool> }> = [
  { id: 'name', label: 'Name', keys: ['name'] },
  { id: 'description', label: 'Description', keys: ['description'] },
  { id: 'favorite', label: 'Favorite', keys: ['favorite'] },
  { id: 'projectPath', label: 'Project folder', keys: ['projectPath'] },
  { id: 'launchCommand', label: 'Launch command', keys: ['launchCommand'] },
  { id: 'address', label: 'Local URL and port', keys: ['url', 'port'] },
  { id: 'stopCommand', label: 'Stop command', keys: ['stopCommand'] },
  { id: 'autoRestart', label: 'Auto-restart', keys: ['autoRestart'] },
  { id: 'remotePreview', label: 'Remote preview', keys: ['remotePreview'] },
  { id: 'icon', label: 'Icon', keys: ['iconPath', 'iconLucide'] },
  { id: 'iconBackground', label: 'Icon background', keys: ['iconBackground'] },
  { id: 'iconColor', label: 'Icon color', keys: ['iconColor'] },
  { id: 'agentAccess', label: 'Agent interfaces', keys: ['agentAccess'] },
  { id: 'notes', label: 'Notes', keys: ['notes'] },
]
/** Merged from the text fields. */
export const TEXT_KEYS: Array<keyof Tool> = ['tags', 'capabilities', 'env']
/** Kept by Shelf, not edited in the form; always the newest. */
export const RECORD_KEYS: Array<keyof Tool> = ['id', 'createdAt', 'updatedAt', 'lastLaunchedAt', 'capabilitiesUpdatedAt', 'source']
export const SETTING_KEYS = SETTINGS.flatMap((setting) => setting.keys)

const ENV = 'env'
const ENV_KEY = 'env.'

export function draftOf(tool: Tool): ToolDraft {
  return {
    form: tool,
    tagsText: tool.tags.join(', '),
    capabilitiesText: tool.capabilities.join('\n'),
    envText: envToText(tool.env),
  }
}

/** Compared as saved: trimmed, and a cleared field is one that was never set. */
const settled = (value: unknown) => (typeof value === 'string' ? value.trim() : value) || undefined
const same = (a: unknown, b: unknown) => JSON.stringify(settled(a)) === JSON.stringify(settled(b))
const sameKeys = (a: Tool, b: Tool, keys: Array<keyof Tool>) => keys.every((key) => same(a[key], b[key]))
const pick = (tool: Tool, keys: Array<keyof Tool>) => Object.fromEntries(keys.map((key) => [key, tool[key]]))

/** Both sides' additions and removals. A list never needs a decision. */
function mergeList(base: string[], mine: string[], latest: string[]): string[] {
  return [
    ...latest.filter((item) => mine.includes(item) || !base.includes(item)),
    ...mine.filter((item) => !base.includes(item) && !latest.includes(item)),
  ]
}

export function mergeToolEdits(base: Tool, draft: ToolDraft, latest: Tool): ToolMerge {
  const updated: string[] = []
  const conflicts: string[] = []
  const from = draftOf(base)
  const next = draftOf(latest)

  const form = { ...latest }
  for (const { id, label, keys } of SETTINGS) {
    if (sameKeys(draft.form, base, keys)) {
      if (!sameKeys(latest, base, keys)) updated.push(label)
      continue
    }
    Object.assign(form, pick(draft.form, keys))
    if (!sameKeys(latest, base, keys) && !sameKeys(latest, draft.form, keys)) conflicts.push(id)
  }

  const mergeText = (
    label: string,
    key: 'tagsText' | 'capabilitiesText',
    parse: (text: string) => string[],
    separator: string,
  ): string => {
    // Text only one side changed stays exactly as it was typed.
    if (next[key] === from[key]) return draft[key]
    const mine = parse(draft[key])
    if (same(mine, parse(next[key]))) return draft[key]
    updated.push(label)
    if (draft[key] === from[key]) return next[key]
    return mergeList(parse(from[key]), mine, parse(next[key])).join(separator)
  }
  const tagsText = mergeText('Tags', 'tagsText', parseTags, ', ')
  const capabilitiesText = mergeText('Capabilities', 'capabilitiesText', parseCapabilities, '\n')

  let envText = draft.envText
  if (!same(latest.env, base.env)) {
    const mine = parseEnvText(draft.envText)
    if (draft.envText === from.envText) {
      envText = next.envText
      updated.push('Environment variables')
    } else if (mine.invalidLines.length > 0) {
      // Unfinished text cannot be merged by variable.
      conflicts.push(ENV)
    } else {
      const was = base.env ?? {}, ours = mine.env ?? {}, theirs = latest.env ?? {}
      const merged: Record<string, string> = {}
      let took = false
      for (const key of new Set([...Object.keys(theirs), ...Object.keys(ours), ...Object.keys(was)])) {
        const takeTheirs = ours[key] === was[key] && theirs[key] !== was[key]
        const value = takeTheirs ? theirs[key] : ours[key]
        if (value !== undefined) merged[key] = value
        if (takeTheirs) took = true
        else if (theirs[key] !== was[key] && theirs[key] !== ours[key]) conflicts.push(ENV_KEY + key)
      }
      if (took) {
        updated.push('Environment variables')
        envText = envToText(merged)
      }
    }
  }
  return { form, tagsText, capabilitiesText, envText, updated, conflicts }
}

function display(tool: Tool, id: string): string {
  if (id === 'address') return [tool.url, tool.port && `port ${tool.port}`].filter(Boolean).join(' · ')
  if (id === 'icon') return tool.iconPath?.split('/').pop() || tool.iconLucide || ''
  if (id === 'agentAccess') return tool.agentAccess.map((access) => `${access.kind.toUpperCase()} · ${access.entrypoint}`).join(', ')
  return String(tool[id as keyof Tool] ?? '')
}

export interface ToolConflict {
  id: string
  label: string
  /** Empty when that side cleared the setting. */
  mine: string
  latest: string
}

/** How one conflict stands now, or null once the two versions agree. */
export function describeConflict(id: string, draft: ToolDraft, latest: Tool): ToolConflict | null {
  if (id === ENV) {
    const theirs = envToText(latest.env)
    return draft.envText === theirs ? null : { id, label: 'Environment variables', mine: draft.envText, latest: theirs }
  }
  if (id.startsWith(ENV_KEY)) {
    const key = id.slice(ENV_KEY.length)
    const mine = parseEnvText(draft.envText).env?.[key], theirs = latest.env?.[key]
    return mine === theirs ? null : { id, label: `Environment variable ${key}`, mine: mine ?? '', latest: theirs ?? '' }
  }
  const setting = SETTINGS.find((item) => item.id === id)
  if (!setting || sameKeys(draft.form, latest, setting.keys)) return null
  return { id, label: setting.label, mine: display(draft.form, id), latest: display(latest, id) }
}

/** Replace the user's version of one setting with the latest one. */
export function takeLatest(id: string, draft: ToolDraft, latest: Tool): ToolDraft {
  if (id === ENV) return { ...draft, envText: envToText(latest.env) }
  if (id.startsWith(ENV_KEY)) {
    const key = id.slice(ENV_KEY.length)
    const { env: { [key]: _mine, ...rest } = {} } = parseEnvText(draft.envText)
    const theirs = latest.env?.[key]
    return { ...draft, envText: envToText(theirs === undefined ? rest : { ...rest, [key]: theirs }) }
  }
  const setting = SETTINGS.find((item) => item.id === id)
  return setting ? { ...draft, form: { ...draft.form, ...pick(latest, setting.keys) } } : draft
}
