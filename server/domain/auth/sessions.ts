import { createHash, randomBytes } from 'node:crypto'
import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { sessions, users } from '../../db/schema'

// Sign-in sessions (table sessions). The browser keeps a random 32-byte token in an httpOnly
// cookie; the database keeps only its SHA-256, so a copy of the table cannot be replayed. A
// session lasts 7 days from the last activity: each request at least 5 minutes after the previous
// recorded one moves last_seen_at and expires_at forward (fewer writes than one per request).

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const SESSION_TOUCH_MS = 5 * 60 * 1000

export const newToken = () => randomBytes(32).toString('base64url')
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export type SessionUser = {
  id: string
  name: string
  email: string
  globalRole: (typeof users.$inferSelect)['globalRole']
  mustChangePassword: boolean
}

export type ActiveSession = {
  id: string
  user: SessionUser
  expiresAt: Date
  /** True when this request moved the expiry forward, so the cookie should be sent again. */
  renewed: boolean
}

/** Starts a session for the person and returns the raw token for the cookie (never stored). */
export async function createSession(db: Db | Tx, userId: string, meta: { ip: string | null; userAgent: string | null }, now = new Date()) {
  const token = newToken()
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS)
  const [row] = await db
    .insert(sessions)
    .values({ userId, tokenHash: hashToken(token), createdAt: now, lastSeenAt: now, expiresAt, ip: meta.ip, userAgent: meta.userAgent })
    .returning({ id: sessions.id })
  return { id: row.id, token, expiresAt }
}

/**
 * The live session for a cookie token: not revoked, not expired, of an active person. Null for any
 * other token. Renews the expiry when the last recorded activity is 5 minutes old or more.
 */
export async function resolveSession(db: Db, token: string | undefined | null, now = new Date()): Promise<ActiveSession | null> {
  if (!token || token.length > 128) return null
  const [row] = await db
    .select({
      id: sessions.id,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
      user: { id: users.id, name: users.name, email: users.email, globalRole: users.globalRole, mustChangePassword: users.mustChangePassword },
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, now), eq(users.isActive, true)))
  if (!row) return null
  if (now.getTime() - row.lastSeenAt.getTime() < SESSION_TOUCH_MS) return { id: row.id, user: row.user, expiresAt: row.expiresAt, renewed: false }
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS)
  await db.update(sessions).set({ lastSeenAt: now, expiresAt }).where(eq(sessions.id, row.id))
  return { id: row.id, user: row.user, expiresAt, renewed: true }
}

const live = (now: Date) => and(isNull(sessions.revokedAt), gt(sessions.expiresAt, now))

/** Ends one session of the person; false when it is not theirs or already ended. */
export async function revokeSession(db: Db | Tx, userId: string, sessionId: string, now = new Date()) {
  const rows = await db
    .update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), live(now)))
    .returning({ id: sessions.id })
  return rows.length > 0
}

/** Ends every live session of the person, except one when given; returns how many ended. */
export async function revokeAllSessions(db: Db | Tx, userId: string, options: { except?: string } = {}, now = new Date()) {
  const rows = await db
    .update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.userId, userId), live(now), options.except ? ne(sessions.id, options.except) : undefined))
    .returning({ id: sessions.id })
  return rows.length
}

/** A short "Chrome di Windows" style name for a user agent. */
export function describeBrowser(userAgent: string | null): string {
  if (!userAgent) return 'Tidak diketahui'
  const ua = userAgent
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\/|CriOS\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : null
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad|iOS/.test(ua)
        ? 'iOS'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : null
  if (browser && os) return `${browser} di ${os}`
  return browser ?? os ?? ua.slice(0, 60)
}

/** The person's live sessions, latest activity first, with the current one marked. */
export async function listSessions(db: Db, userId: string, currentId: string, now = new Date()) {
  const rows = await db
    .select({
      id: sessions.id,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
      ip: sql<string | null>`host(${sessions.ip})`,
      userAgent: sessions.userAgent,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), live(now)))
    .orderBy(desc(sessions.lastSeenAt))
  return rows.map(r => ({ ...r, browser: describeBrowser(r.userAgent), current: r.id === currentId }))
}
