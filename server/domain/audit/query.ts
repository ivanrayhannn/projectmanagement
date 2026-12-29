import { and, desc, eq, gte, inArray, lt, lte, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { auditLogs, designFiles, designFileVersions, fileShares, users } from '../../db/schema'
import { AUDIT_ENTITY_TYPES } from './actions'

// Reading the audit log (GET /api/studio/audit). An admin reads every entry. Anyone else reads the
// entries they did themselves, and the entries about a design file they own or that is shared with
// them (and about that file's versions), whoever did them.

export const AUDIT_PAGE_MAX = 200
export const AUDIT_CSV_MAX = 10000

const isoDate = (field: string) =>
  z
    .string()
    .refine(v => !Number.isNaN(Date.parse(v)), `${field} harus tanggal ISO 8601, mis. 2026-01-31 atau 2026-01-31T08:00:00Z.`)
    .transform(v => new Date(v))

export const auditQuery = z.strictObject({
  actor: z.uuid({ message: 'actor harus id user (UUID).' }).optional(),
  action: z
    .string()
    .regex(/^[a-z_.,]+$/, 'action berisi nama aksi, mis. auth.login, atau beberapa dipisah koma.')
    .transform(v => v.split(',').filter(Boolean))
    .optional(),
  entity_type: z.enum(AUDIT_ENTITY_TYPES, { message: `entity_type harus salah satu dari: ${AUDIT_ENTITY_TYPES.join(', ')}.` }).optional(),
  entity_id: z.string().min(1).max(200).optional(),
  result: z.enum(['success', 'failure', 'denied'], { message: 'result harus success, failure atau denied.' }).optional(),
  from: isoDate('from').optional(),
  to: isoDate('to').optional(),
  cursor: z.coerce.number({ message: 'cursor tidak valid.' }).int().positive('cursor tidak valid.').optional(),
  limit: z.coerce.number({ message: 'limit harus angka.' }).int().min(1, 'limit minimal 1.').max(AUDIT_PAGE_MAX, `limit maksimal ${AUDIT_PAGE_MAX}.`).default(50),
  format: z.enum(['json', 'csv'], { message: 'format harus json atau csv.' }).default('json'),
})
export type AuditQuery = z.infer<typeof auditQuery>

/** Entries a non-admin may read: their own, or about files they own or that are shared with them. */
export function visibleTo(userId: string): SQL {
  const ownedOrShared = sql`(
    select ${designFiles.id}::text from ${designFiles} where ${designFiles.ownerId} = ${userId}
    union
    select ${fileShares.fileId}::text from ${fileShares} where ${fileShares.userId} = ${userId}
  )`
  return or(
    eq(auditLogs.actorUserId, userId),
    and(eq(auditLogs.entityType, 'design_file'), sql`${auditLogs.entityId} in ${ownedOrShared}`),
    and(
      eq(auditLogs.entityType, 'design_file_version'),
      sql`${auditLogs.entityId} in (select ${designFileVersions.id}::text from ${designFileVersions} where ${designFileVersions.fileId}::text in ${ownedOrShared})`,
    ),
  )!
}

function filters(q: AuditQuery, viewer: { id: string; admin: boolean }): SQL | undefined {
  return and(
    viewer.admin ? undefined : visibleTo(viewer.id),
    q.actor ? eq(auditLogs.actorUserId, q.actor) : undefined,
    q.action?.length ? inArray(auditLogs.action, q.action) : undefined,
    q.entity_type ? eq(auditLogs.entityType, q.entity_type) : undefined,
    q.entity_id ? eq(auditLogs.entityId, q.entity_id) : undefined,
    q.result ? eq(auditLogs.result, q.result) : undefined,
    q.from ? gte(auditLogs.occurredAt, q.from) : undefined,
    q.to ? lte(auditLogs.occurredAt, q.to) : undefined,
  )
}

const columns = {
  id: auditLogs.id,
  occurredAt: auditLogs.occurredAt,
  actorId: auditLogs.actorUserId,
  actorName: users.name,
  actorEmail: users.email,
  sessionId: auditLogs.sessionId,
  action: auditLogs.action,
  entityType: auditLogs.entityType,
  entityId: auditLogs.entityId,
  result: auditLogs.result,
  ip: sql<string | null>`host(${auditLogs.ip})`,
  userAgent: auditLogs.userAgent,
  details: auditLogs.details,
  // The file's current name for entries about a design file (the reader may see the entry, so the name)
  entityName: designFiles.name,
}

/**
 * Entries newest first. The cursor is the id of the last entry of the previous page (ids only grow),
 * so pages stay stable while new entries arrive. nextCursor is null on the last page.
 */
export async function listAudit(db: Db, q: AuditQuery, viewer: { id: string; admin: boolean }, max = q.limit) {
  const rows = await db
    .select(columns)
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .leftJoin(designFiles, and(eq(auditLogs.entityType, 'design_file'), sql`${designFiles.id}::text = ${auditLogs.entityId}`))
    .where(and(filters(q, viewer), q.cursor ? lt(auditLogs.id, q.cursor) : undefined))
    .orderBy(desc(auditLogs.id))
    .limit(max + 1)
  const more = rows.length > max
  const data = more ? rows.slice(0, max) : rows
  return { data, nextCursor: more ? data[data.length - 1].id : null }
}

/** How many entries match the filters (all pages), for "N aktivitas" in the log screen. */
export async function countAudit(db: Db, q: AuditQuery, viewer: { id: string; admin: boolean }) {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(auditLogs).where(filters(q, viewer))
  return Number(row?.n ?? 0)
}

const CSV_HEADER = ['id', 'occurred_at', 'actor_id', 'actor_name', 'actor_email', 'session_id', 'action', 'entity_type', 'entity_id', 'result', 'ip', 'user_agent', 'details']

/** One CSV cell: quoted when needed, and a leading = + - @ neutralised so spreadsheets do not run it. */
function cell(value: unknown): string {
  let text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** The entries as CSV (RFC 4180, CRLF), with a UTF-8 BOM so Excel reads the accents. */
export function auditCsv(rows: Awaited<ReturnType<typeof listAudit>>['data']): string {
  const lines = [CSV_HEADER.join(',')]
  for (const r of rows)
    lines.push([r.id, r.occurredAt, r.actorId, r.actorName, r.actorEmail, r.sessionId, r.action, r.entityType, r.entityId, r.result, r.ip, r.userAgent, r.details].map(cell).join(','))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
