import { formatMarkedAt } from '../handoff/HandoffBadge'

export const formatTime = formatMarkedAt

export function snippet(text: string, max = 90): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}
