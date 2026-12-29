import { and, eq } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { figpuluLabelEdits, figpuluPrototypes } from '../../db/schema'
import { AuditAction } from '../audit/actions'
import { recordAudit } from '../audit/record'
import type { AuditCtx } from './files'

// Figpulu overlays on a design file, one JSON per person and file: label edits and the prototype
// ({ v: 2, ... }). Readers get their own; someone who never saved one (a viewer, say) gets the
// owner's, so a shared file shows the owner's labels and flows.

/** Largest overlay accepted (bytes of JSON). */
export const MAX_FIGPULU_BYTES = 1024 * 1024

export type FigpuluKind = 'labels' | 'prototype'

const tables = { labels: figpuluLabelEdits, prototype: figpuluPrototypes }

const isPlainObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

/** Null when the value may be stored, else the message for the person. */
export function figpuluShapeError(kind: FigpuluKind, value: unknown): string | null {
  if (!isPlainObject(value)) return 'Data harus berupa objek JSON.'
  if (kind === 'prototype' && value.v !== 2) return 'Data prototipe harus berformat Figpulu versi 2 ({ "v": 2, ... }).'
  return null
}

export async function readFigpulu(db: Db, kind: FigpuluKind, fileId: string, userId: string, ownerId: string) {
  const table = tables[kind]
  const read = async (who: string) => (await db.select({ data: table.data, updatedAt: table.updatedAt }).from(table).where(and(eq(table.fileId, fileId), eq(table.userId, who))))[0]
  const own = await read(userId)
  if (own) return { data: own.data, updatedAt: own.updatedAt, userId, own: true }
  if (ownerId !== userId) {
    const owners = await read(ownerId)
    if (owners) return { data: owners.data, updatedAt: owners.updatedAt, userId: ownerId, own: false }
  }
  return { data: null, updatedAt: null, userId: null, own: false }
}

export async function writeFigpulu(db: Db, kind: FigpuluKind, fileId: string, data: Record<string, unknown>, bytes: number, ctx: AuditCtx) {
  const table = tables[kind]
  return db.transaction(async tx => {
    const [row] = await tx
      .insert(table)
      .values({ fileId, userId: ctx.actor, data })
      .onConflictDoUpdate({ target: [table.fileId, table.userId], set: { data, updatedAt: new Date() } })
      .returning({ updatedAt: table.updatedAt })
    const action = kind === 'labels' ? AuditAction.FigpuluLabelsSaved : AuditAction.FigpuluPrototypeSaved
    await recordAudit({ db: tx, ...ctx, action, entity: { type: 'design_file', id: fileId }, details: { size: bytes } })
    return { data, updatedAt: row.updatedAt, userId: ctx.actor, own: true }
  })
}
