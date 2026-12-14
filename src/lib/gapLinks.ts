import type { CapabilityGap } from '../types'

export function gapReviewPath(id: string) {
  return `/gaps?gap=${encodeURIComponent(id)}`
}

export function gapStarterPath(gap: CapabilityGap) {
  const requirements = gap.capabilities.map(capability => `- ${capability}`).join('\n')
  const idea = requirements ? `${gap.task}\n\nRequired capabilities\n${requirements}` : gap.task
  return `/tools/start?${new URLSearchParams({ idea })}`
}
