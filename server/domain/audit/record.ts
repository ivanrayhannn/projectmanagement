import { isIP } from 'node:net'
import type { Db, Tx } from '../../db/client'
import { getDb } from '../../db/client'
import { auditLogs } from '../../db/schema'
import type { AuditAction, AuditEntityType } from './actions'

// Writes one audit_logs row per action on the web (docs/figcraft-db.md, "Log audit"). Routes call
// recordAudit with the person, their session and the request; the IP and browser come from the request.

/** Headers a request carries; a Request, a NextRequest or a plain Headers all work. */
type WithHeaders = { headers: Headers }

/**
 * Whether x-forwarded-for / x-real-ip may be believed: only when TRUST_PROXY=1, i.e. the API runs
 * behind a proxy of ours that overwrites those headers. Without one, any client can write them.
 */
export const trustProxy = () => process.env.TRUST_PROXY === '1'

/**
 * The client's address. Behind a trusted proxy (TRUST_PROXY=1): the first x-forwarded-for entry,
 * else x-real-ip. Otherwise the connection's own address, which Next.js route handlers do not
 * expose, so null (shown as unknown). Null as well when no header holds a valid IPv4 or IPv6
 * address, so a bad header can never break the insert into the inet column.
 */
export function clientIp(req: WithHeaders): string | null {
  if (!trustProxy()) return null
  const candidates = [req.headers.get('x-forwarded-for')?.split(',')[0], req.headers.get('x-real-ip')]
  for (const raw of candidates) {
    const value = raw?.trim()
    if (!value) continue
    const bare = value.startsWith('[') ? value.slice(1, value.indexOf(']')) : /^\d+\.\d+\.\d+\.\d+:\d+$/.test(value) ? value.split(':')[0] : value
    if (isIP(bare)) return bare
  }
  return null
}

/** The browser's user agent, cut to 512 characters. */
export const userAgentOf = (req: WithHeaders) => req.headers.get('user-agent')?.slice(0, 512) || null

// Keys never written to details, at any depth: a slip in a route must not put a secret in the log.
const SECRET_KEY = /pass|token|secret|cookie|authorization/i

/** details without secret-looking keys; values that are not plain data become strings. */
export function scrubDetails(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrubDetails)
  if (value instanceof Date) return value.toISOString()
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) if (!SECRET_KEY.test(key) && item !== undefined) out[key] = scrubDetails(item)
    return out
  }
  return value
}

export type AuditInput = {
  /** Database or open transaction; defaults to the server's pool. */
  db?: Db | Tx
  /** Person who did it; null for a failed sign-in with an unknown email or an anonymous request. */
  actor: string | null
  /** Session id that did it, if any. */
  session?: string | null
  action: AuditAction
  entity?: { type: AuditEntityType; id: string } | null
  result?: 'success' | 'failure' | 'denied'
  details?: Record<string, unknown>
  /** The request, for the IP and user agent. */
  req?: WithHeaders | null
}

/** Appends one entry to audit_logs and returns its id. */
export async function recordAudit(input: AuditInput): Promise<number> {
  const db = input.db ?? getDb()
  const [row] = await db
    .insert(auditLogs)
    .values({
      actorUserId: input.actor,
      sessionId: input.session ?? null,
      action: input.action,
      entityType: input.entity?.type ?? null,
      entityId: input.entity?.id ?? null,
      result: input.result ?? 'success',
      ip: input.req ? clientIp(input.req) : null,
      userAgent: input.req ? userAgentOf(input.req) : null,
      details: (scrubDetails(input.details ?? {}) as Record<string, unknown>) ?? {},
    })
    .returning({ id: auditLogs.id })
  return row.id
}
