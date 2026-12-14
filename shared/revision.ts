/** Keep file-backed revisions distinct even for writes in the same millisecond. */
export function nextRevision(previous?: string): string {
  const time = Date.parse(previous ?? '')
  return new Date(Math.max(Date.now(), Number.isFinite(time) ? time + 1 : 0)).toISOString()
}
