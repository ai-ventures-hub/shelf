import type { AgentAccess, Tool } from './contracts'

const MASK = '***'
const TEXT_FIELDS = ['name', 'description', 'projectPath', 'launchCommand', 'stopCommand', 'url', 'notes', 'iconPath'] as const
const LIST_FIELDS = ['tags', 'capabilities'] as const

type Fields = Partial<Pick<Tool, (typeof TEXT_FIELDS)[number] | (typeof LIST_FIELDS)[number]>> & {
  agentAccess?: (Omit<AgentAccess, 'id' | 'setupRequired'> & { id?: string; setupRequired?: boolean })[]
}

/**
 * Agents read tools with secrets shown as "***" and routinely send what they
 * read back. Put the stored value back wherever a field still matches what
 * was shown. Text that mixes the mask with an edit names no real value, so
 * its field is refused instead of being saved as the literal mask.
 */
export function restoreMaskedFields<T extends Fields>(incoming: T, shown: Tool, stored: Tool): { fields: T; refused?: string } {
  const fields: T = { ...incoming }
  let refused: string | undefined
  const restore = (label: string, sent: string, pairs: [shown: string | undefined, stored: string | undefined][]): string => {
    if (!sent.includes(MASK)) return sent
    // An unmasked match first: a stored value may itself contain asterisks.
    const match = pairs.find(([a, b]) => a === sent && b === sent) || pairs.find(([a]) => a?.trim() === sent.trim())
    if (match?.[1] !== undefined) return match[1]
    // Nothing is held back in this field, so the asterisks are the agent's own.
    if (pairs.length && pairs.every(([a, b]) => a === b)) return sent
    if (pairs.length) refused ??= label
    return sent
  }
  for (const key of TEXT_FIELDS) {
    const sent = incoming[key]
    if (typeof sent === 'string') Object.assign(fields, { [key]: restore(key, sent, [[shown[key], stored[key]]]) })
  }
  for (const key of LIST_FIELDS) {
    const pairs = stored[key].map((value, i): [string, string] => [shown[key][i], value])
    if (incoming[key]) Object.assign(fields, { [key]: incoming[key].map((sent) => restore(key, sent, pairs)) })
  }
  if (incoming.agentAccess) {
    fields.agentAccess = incoming.agentAccess.map((access) => {
      const all = stored.agentAccess.map((item, i) => ({ shown: shown.agentAccess[i], stored: item }))
      const own = access.id ? all.filter((item) => item.stored.id === access.id) : all
      const known = own.length ? own : all
      return {
        ...access,
        entrypoint: restore('agentAccess', access.entrypoint, known.map((item) => [item.shown.entrypoint, item.stored.entrypoint])),
        ...(access.notes ? { notes: restore('agentAccess', access.notes, known.map((item) => [item.shown.notes, item.stored.notes])) } : {}),
      }
    })
  }
  return { fields, refused }
}
