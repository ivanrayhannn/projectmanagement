import { and, eq } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { designFiles, fileShares } from '../../db/schema'

// Who may do what with a design file (docs/figcraft-db.md, "Hak akses file desain").
//
//   owner  : everything
//   editor : open, save versions, download, Figpulu data, see versions, restore a version
//   viewer : open, download, see versions, read Figpulu data
//   others : nothing, admins included (files are private; admins see the activity in the audit log)
//
// Renaming, deleting, restoring from the bin and sharing are the owner's alone.

export type FileRole = 'owner' | 'editor' | 'viewer'
/** read: open, download, versions, Figpulu read. write: save, restore a version, Figpulu write. manage: owner only. */
export type FileNeed = 'read' | 'write' | 'manage'

const ALLOWED: Record<FileNeed, readonly FileRole[]> = {
  read: ['owner', 'editor', 'viewer'],
  write: ['owner', 'editor'],
  manage: ['owner'],
}

export const roleAllows = (role: FileRole, need: FileNeed) => ALLOWED[need].includes(role)

export type FileRow = typeof designFiles.$inferSelect

/** The file and the person's role on it, or null when they have none (or it does not exist). */
export async function fileAccess(db: Db | Tx, fileId: string, userId: string): Promise<{ file: FileRow; role: FileRole } | null> {
  const [row] = await db
    .select({ file: designFiles, shareRole: fileShares.role })
    .from(designFiles)
    .leftJoin(fileShares, and(eq(fileShares.fileId, designFiles.id), eq(fileShares.userId, userId)))
    .where(eq(designFiles.id, fileId))
  if (!row) return null
  if (row.file.ownerId === userId) return { file: row.file, role: 'owner' }
  if (row.shareRole) return { file: row.file, role: row.shareRole }
  return null
}

export const permissionsOf = (role: FileRole) => ({ canEdit: roleAllows(role, 'write'), canManage: roleAllows(role, 'manage') })
