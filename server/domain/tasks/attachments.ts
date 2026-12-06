import { randomUUID } from 'node:crypto'
import { and, asc, eq } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { attachments, tasks, users } from '../../db/schema'
import { logActivity } from '../activity/log'
import { checkContent, checkMeta, extensionOf, FORMATS } from '../files/fileRules'
import type { FileStore } from '../files/fileStore'
import { taskForEdit } from './access'

// Files attached to an issue (src/components/records/Attachments.jsx): each upload is checked with
// the file rules (name, type, size, duplicate name, first bytes), stored under its own key, and
// logged "Attached …" / "Removed …". The bytes are written before the row and removed if the row
// cannot be saved, so a listed file always exists.

type Person = { id: string; name: string }
export type Attachment = { id: string; fileName: string; kind: string; size: number; mimeType: string | null; uploadedBy: Person; createdAt: string }

const present = (row: { id: string; fileName: string; fileSize: number; mimeType: string | null; createdAt: Date }, uploadedBy: Person): Attachment => ({
  id: row.id,
  fileName: row.fileName,
  kind: extensionOf(row.fileName).toUpperCase(),
  size: row.fileSize,
  mimeType: row.mimeType,
  uploadedBy,
  createdAt: row.createdAt.toISOString(),
})

/** The issue's files, oldest first; null for an unknown task. */
export async function listAttachments(db: Db, taskId: string) {
  const [task] = await db.select({ id: tasks.id, code: tasks.code }).from(tasks).where(eq(tasks.id, taskId))
  if (!task) return null
  const rows = await db
    .select({ a: attachments, by: { id: users.id, name: users.name } })
    .from(attachments)
    .innerJoin(users, eq(users.id, attachments.uploadedBy))
    .where(eq(attachments.taskId, taskId))
    .orderBy(asc(attachments.createdAt), asc(attachments.id))
  return { data: { task, total: rows.length, items: rows.map(r => present(r.a, r.by)) } }
}

export type UploadResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'ok'; data: Attachment }

/** Checks and stores one uploaded file on the issue. */
export async function addAttachment(db: Db, store: FileStore, taskId: string, upload: { uploadedBy: string; file: File }): Promise<UploadResult> {
  const { file } = upload
  const ext = extensionOf(file.name)
  const id = randomUUID()
  let key: string | null = null
  try {
    return await db.transaction(async (tx): Promise<UploadResult> => {
      const access = await taskForEdit(tx, taskId, upload.uploadedBy, 'uploadedBy')
      if (access.kind === 'not_found') return access
      if (access.kind === 'refused') return { kind: 'invalid', errors: { [access.field]: access.message } }
      const { task } = access

      const held = await tx.select({ name: attachments.fileName }).from(attachments).where(eq(attachments.taskId, task.id))
      const refused = checkMeta(file, new Set(held.map(h => h.name.toLowerCase())))
      if (refused) return { kind: 'invalid', errors: { file: refused } }
      const bytes = new Uint8Array(await file.arrayBuffer())
      const wrong = checkContent(ext, bytes.subarray(0, 16))
      if (wrong) return { kind: 'invalid', errors: { file: wrong } }

      key = `${task.projectId}/${id}`
      await store.put(key, bytes)
      const [row] = await tx
        .insert(attachments)
        .values({ id, projectId: task.projectId, taskId: task.id, fileName: file.name, fileUrl: key, fileSize: bytes.byteLength, mimeType: FORMATS[ext].mime, uploadedBy: upload.uploadedBy })
        .returning()
      const [by] = await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, upload.uploadedBy))
      await logActivity(tx, [
        { projectId: task.projectId, entityType: 'task', entityId: task.id, action: 'attachment', summary: `Attached ${file.name}`, actorId: upload.uploadedBy, after: { id, fileName: file.name, size: bytes.byteLength } },
      ])
      return { kind: 'ok', data: present(row, by) }
    })
  } catch (error) {
    // The row was not saved: the stored bytes go too.
    if (key) await store.remove(key).catch(() => undefined)
    throw error
  }
}

/** The stored file of an issue's attachment, for download; null when there is none. */
export async function readAttachment(db: Db, store: FileStore, taskId: string, attachmentId: string) {
  const [row] = await db
    .select({ fileName: attachments.fileName, fileUrl: attachments.fileUrl, mimeType: attachments.mimeType })
    .from(attachments)
    .where(and(eq(attachments.id, attachmentId), eq(attachments.taskId, taskId)))
  if (!row) return null
  const bytes = await store.get(row.fileUrl)
  return bytes ? { bytes, fileName: row.fileName, mimeType: row.mimeType ?? 'application/octet-stream' } : null
}

export type RemoveResult = { kind: 'not_found' } | { kind: 'invalid'; errors: Record<string, string> } | { kind: 'ok'; data: { id: string; fileName: string } }

/** Removes an attachment and its stored file, logged "Removed …". */
export async function removeAttachment(db: Db, store: FileStore, taskId: string, attachmentId: string, changedBy: string): Promise<RemoveResult> {
  const result = await db.transaction(async (tx) => {
    const access = await taskForEdit(tx, taskId, changedBy)
    if (access.kind === 'not_found') return { kind: 'not_found' as const }
    if (access.kind === 'refused') return { kind: 'invalid' as const, errors: { [access.field]: access.message } }
    const { task } = access
    const [row] = await tx
      .delete(attachments)
      .where(and(eq(attachments.id, attachmentId), eq(attachments.taskId, task.id)))
      .returning({ id: attachments.id, fileName: attachments.fileName, fileUrl: attachments.fileUrl })
    if (!row) return { kind: 'not_found' as const }
    await logActivity(tx, [
      { projectId: task.projectId, entityType: 'task', entityId: task.id, action: 'attachment', summary: `Removed ${row.fileName}`, actorId: changedBy, before: { id: row.id, fileName: row.fileName } },
    ])
    return { kind: 'ok' as const, row }
  })
  if (result.kind !== 'ok') return result
  // After the commit: a file left behind by a failed removal is unreachable, never a dangling row.
  await store.remove(result.row.fileUrl).catch(error => console.error('Removing an attachment file failed', error))
  return { kind: 'ok', data: { id: result.row.id, fileName: result.row.fileName } }
}
