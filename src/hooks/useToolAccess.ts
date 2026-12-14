import { useState } from 'react'
import type { AgentAccess } from '../types'
import { usePrefs } from './usePrefs'

export function usesGateway(entry: AgentAccess) {
  return entry.kind === 'mcp' || entry.kind === 'http-api'
}

/** Gateway permissions live in user preferences and apply immediately. */
export function useToolAccess() {
  const { prefs, updatePrefs, loading, error, refresh } = usePrefs()
  const [saving, setSaving] = useState(false)
  const blocked = prefs.gatewayBlockedToolIds || []
  const disabled = !prefs.gatewayEnabled || loading || Boolean(error) || saving

  async function setAllowed(toolId: string, allowed: boolean) {
    if (disabled) return
    setSaving(true)
    try {
      const others = blocked.filter((id) => id !== toolId)
      await updatePrefs({ gatewayBlockedToolIds: allowed ? others : [...others, toolId] })
    } finally {
      setSaving(false)
    }
  }

  return { blocked, setAllowed, disabled, loading, error, refresh, enabled: prefs.gatewayEnabled }
}
