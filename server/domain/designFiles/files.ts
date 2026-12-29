import { and, desc, eq, isNotNull, isNull, ne, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import type { Db, Tx } from '../../db/client'
import { designFiles, designFileVersions, fileShares, importReports, users } from '../../db/schema'
import { AuditAction } from '../audit/actions'
import { recordAudit } from '../audit/record'
import type { FileRole } from './access'
import { emptyFigcraft } from './emptyTemplate'
import { sha256Hex, withDocumentName } from './figcraftZip'

// Design files and their versions (Studio API, /api/studio/files). Every change is a row in
// design_file_versions and an entry in audit_logs; the file content itself never goes in the log.

export type AuditCtx = { actor: string; session: string; req: { headers: Headers } }

export const fileNameSchema = z
  .string({ message: 'Nama file wajib diisi.' })
  .trim()
  .min(1, 'Nama file wajib diisi.')
  .max(200, 'Nama file paling panjang 200 karakter.')
  .refine(v => !/[\u0000-\u001f\u007f]/.test(v), 'Nama file tidak boleh berisi karakter kontrol.')

export const createFileBody = z.strictObject({ name: fileNameSchema })
export const renameFileBody = z.strictObject({ name: fileNameSchema })
export const duplicateFileBody = z.strictObject({ name: fileNameSchema.optional() })

const owner = alias(users, 'owner')
const creator = alias(users, 'version_creator')
const current = alias(designFileVersions, 'current_version')

const summaryColumns = {
  id: designFiles.id,
  name: designFiles.name,
  source: designFiles.source,
  createdAt: designFiles.createdAt,
  updatedAt: designFiles.updatedAt,
  deletedAt: designFiles.deletedAt,
  ownerId: owner.id,
  ownerName: owner.name,
  ownerEmail: owner.email,
  shareRole: fileShares.role,
  versionNo: current.versionNo,
  versionCreatedAt: current.createdAt,
  versionSize: current.sizeBytes,
  versionSha: current.sha256,
  versionHasThumbnail: sql<boolean>`${current.thumbnail} is not null`,
  creatorId: creator.id,
  creatorName: creator.name,
  shareCount: sql<number>`(select count(*)::int from file_shares fs where fs.file_id = "design_files"."id")`,
}

type SummaryRow = {
  id: string
  name: string
  source: string
  createdAt: Date
  updatedAt: Date
  deletedAt: Date | null
  ownerId: string
  ownerName: string
  ownerEmail: string
  shareRole: 'editor' | 'viewer' | null
  versionNo: number | null
  versionCreatedAt: Date | null
  versionSize: number | null
  versionSha: string | null
  versionHasThumbnail: boolean
  creatorId: string | null
  creatorName: string | null
  shareCount: number
}

export const thumbnailUrl = (fileId: string, versionNo: number) => `/api/studio/files/${fileId}/thumbnail?version=${versionNo}`

function toSummary(row: SummaryRow, viewerId: string) {
  const myRole: FileRole = row.ownerId === viewerId ? 'owner' : (row.shareRole ?? 'viewer')
  return {
    id: row.id,
    name: row.name,
    source: row.source,
    owner: { id: row.ownerId, name: row.ownerName, email: row.ownerEmail },
    myRole,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    currentVersion:
      row.versionNo === null
        ? null
        : { no: row.versionNo, createdAt: row.versionCreatedAt, sizeBytes: row.versionSize, sha256: row.versionSha, createdBy: { id: row.creatorId, name: row.creatorName } },
    // How many people the file is shared with; only the owner learns it.
    shareCount: row.ownerId === viewerId ? Number(row.shareCount) : null,
    thumbnailUrl: row.versionNo !== null && row.versionHasThumbnail ? thumbnailUrl(row.id, row.versionNo) : null,
  }
}
export type FileSummary = ReturnType<typeof toSummary>

function summaryQuery(db: Db | Tx, viewerId: string, where: SQL | undefined) {
  return db
    .select(summaryColumns)
    .from(designFiles)
    .innerJoin(owner, eq(owner.id, designFiles.ownerId))
    .leftJoin(fileShares, and(eq(fileShares.fileId, designFiles.id), eq(fileShares.userId, viewerId)))
    .leftJoin(current, eq(current.id, designFiles.currentVersionId))
    .leftJoin(creator, eq(creator.id, current.createdBy))
    .where(where)
}

export const listScope = z.enum(['mine', 'shared', 'trash'], { message: 'scope harus mine, shared atau trash.' })

/** mine: my files; shared: files shared with me; trash: my deleted files. Most recently changed first. */
export async function listFiles(db: Db, viewerId: string, scope: z.infer<typeof listScope>) {
  const where =
    scope === 'mine'
      ? and(eq(designFiles.ownerId, viewerId), isNull(designFiles.deletedAt))
      : scope === 'shared'
        ? and(isNotNull(fileShares.userId), ne(designFiles.ownerId, viewerId), isNull(designFiles.deletedAt))
        : and(eq(designFiles.ownerId, viewerId), isNotNull(designFiles.deletedAt))
  const rows = await summaryQuery(db, viewerId, where).orderBy(desc(scope === 'trash' ? designFiles.deletedAt : designFiles.updatedAt))
  return rows.map(r => toSummary(r, viewerId))
}

export async function fileSummary(db: Db | Tx, fileId: string, viewerId: string) {
  const [row] = await summaryQuery(db, viewerId, eq(designFiles.id, fileId))
  return row ? toSummary(row, viewerId) : null
}

// ---------------------------------------------------------------------------------------------
// Versions

type NewVersion = { content: Buffer; thumbnail: Buffer | null; origin: 'save' | 'import' | 'restore'; note?: string | null; createdBy: string }

/** Locks the file row: saves on one file run one after the other. */
const lockFile = (tx: Tx, fileId: string) => tx.select({ id: designFiles.id, currentVersionId: designFiles.currentVersionId }).from(designFiles).where(eq(designFiles.id, fileId)).for('update')

/** Appends a version (number = last + 1) and makes it the current one. Call with the file locked. */
async function appendVersion(tx: Tx, fileId: string, v: NewVersion) {
  const [{ next }] = await tx
    .select({ next: sql<number>`coalesce(max(${designFileVersions.versionNo}), 0) + 1` })
    .from(designFileVersions)
    .where(eq(designFileVersions.fileId, fileId))
  const [version] = await tx
    .insert(designFileVersions)
    .values({
      fileId,
      versionNo: Number(next),
      content: v.content,
      sizeBytes: v.content.length,
      sha256: sha256Hex(v.content),
      thumbnail: v.thumbnail,
      origin: v.origin,
      note: v.note ?? null,
      createdBy: v.createdBy,
    })
    .returning({ id: designFileVersions.id, no: designFileVersions.versionNo, sha256: designFileVersions.sha256, sizeBytes: designFileVersions.sizeBytes, createdAt: designFileVersions.createdAt })
  await tx.update(designFiles).set({ currentVersionId: version.id, updatedAt: sql`now()` }).where(eq(designFiles.id, fileId))
  return version
}

const versionColumns = {
  id: designFileVersions.id,
  no: designFileVersions.versionNo,
  origin: designFileVersions.origin,
  note: designFileVersions.note,
  sizeBytes: designFileVersions.sizeBytes,
  sha256: designFileVersions.sha256,
  hasThumbnail: sql<boolean>`${designFileVersions.thumbnail} is not null`,
  createdAt: designFileVersions.createdAt,
  createdById: users.id,
  createdByName: users.name,
}

const shapeVersion = (fileId: string, currentId: string | null) => (v: { id: string; no: number; origin: string; note: string | null; sizeBytes: number; sha256: string; hasThumbnail: boolean; createdAt: Date; createdById: string; createdByName: string }) => ({
  no: v.no,
  origin: v.origin,
  note: v.note,
  sizeBytes: v.sizeBytes,
  sha256: v.sha256,
  createdAt: v.createdAt,
  createdBy: { id: v.createdById, name: v.createdByName },
  isCurrent: v.id === currentId,
  thumbnailUrl: v.hasThumbnail ? thumbnailUrl(fileId, v.no) : null,
})

export async function listVersions(db: Db, fileId: string, currentVersionId: string | null) {
  const rows = await db
    .select(versionColumns)
    .from(designFileVersions)
    .innerJoin(users, eq(users.id, designFileVersions.createdBy))
    .where(eq(designFileVersions.fileId, fileId))
    .orderBy(desc(designFileVersions.versionNo))
  return rows.map(shapeVersion(fileId, currentVersionId))
}

/** The version numbered no, else the current one (none when the file has no current version). */
const pick = (no: number | null, currentVersionId: string | null) =>
  no !== null ? eq(designFileVersions.versionNo, no) : currentVersionId ? eq(designFileVersions.id, currentVersionId) : sql`false`

/** A version's bytes (the given number, else the current one); null when there is no such version. */
export async function versionContent(db: Db, fileId: string, versionNo: number | null, currentVersionId: string | null) {
  const [row] = await db
    .select({ no: designFileVersions.versionNo, content: designFileVersions.content, sha256: designFileVersions.sha256 })
    .from(designFileVersions)
    .where(and(eq(designFileVersions.fileId, fileId), pick(versionNo, currentVersionId)))
  return row ?? null
}

export async function versionThumbnail(db: Db, fileId: string, versionNo: number | null, currentVersionId: string | null) {
  const [row] = await db
    .select({ no: designFileVersions.versionNo, thumbnail: designFileVersions.thumbnail, sha256: designFileVersions.sha256 })
    .from(designFileVersions)
    .where(and(eq(designFileVersions.fileId, fileId), pick(versionNo, currentVersionId)))
  return row ?? null
}

const entityOf = (fileId: string) => ({ type: 'design_file' as const, id: fileId })

// ---------------------------------------------------------------------------------------------
// Create and import

/** A new empty file: version 1 is the empty .figcraft template. */
export async function createFile(db: Db, name: string, ctx: AuditCtx) {
  // The document inside is named after the file, so the FigCraft tab shows it (not "empty").
  const content = emptyFigcraft(name)
  return db.transaction(async tx => {
    const [file] = await tx.insert(designFiles).values({ ownerId: ctx.actor, name, source: 'created' }).returning({ id: designFiles.id })
    const version = await appendVersion(tx, file.id, { content, thumbnail: null, origin: 'save', note: 'File baru', createdBy: ctx.actor })
    await recordAudit({ db: tx, ...ctx, action: AuditAction.FileCreated, entity: entityOf(file.id), details: { name, versionNo: version.no, size: version.sizeBytes } })
    return (await fileSummary(tx, file.id, ctx.actor))!
  })
}

/**
 * A new file of the caller holding a copy of version versionNo of the source (its current version),
 * thumbnail included. The document inside is renamed to the new name when it can be rewritten.
 * Version 1 of the copy has origin save and a note naming the source. Logged as file.duplicated
 * on the new file, with the source in details.
 */
export async function duplicateFile(db: Db, source: { id: string; name: string; currentVersionId: string | null }, name: string, ctx: AuditCtx) {
  return db.transaction(async tx => {
    const [from] = source.currentVersionId
      ? await tx
          .select({ no: designFileVersions.versionNo, content: designFileVersions.content, thumbnail: designFileVersions.thumbnail })
          .from(designFileVersions)
          .where(eq(designFileVersions.id, source.currentVersionId))
      : []
    if (!from) return null
    const content = withDocumentName(from.content, name) ?? from.content
    const [file] = await tx.insert(designFiles).values({ ownerId: ctx.actor, name, source: 'created' }).returning({ id: designFiles.id })
    const version = await appendVersion(tx, file.id, { content, thumbnail: from.thumbnail, origin: 'save', note: `Duplikat dari ${source.name} versi ${from.no}`, createdBy: ctx.actor })
    await recordAudit({
      db: tx,
      ...ctx,
      action: AuditAction.FileDuplicated,
      entity: entityOf(file.id),
      details: { name, sourceFileId: source.id, sourceName: source.name, sourceVersion: from.no, versionNo: version.no, size: version.sizeBytes },
    })
    return (await fileSummary(tx, file.id, ctx.actor))!
  })
}

export type ImportInput = {
  name: string
  sourceFilename: string
  sourceFormat: 'fig' | 'figcraft'
  sourceSize: number
  content: Buffer
  thumbnail: Buffer | null
  warnings: unknown[]
}

/** Stores an imported file (version 1, origin import) with its import report. */
export async function importFile(db: Db, input: ImportInput, ctx: AuditCtx) {
  return db.transaction(async tx => {
    const [file] = await tx
      .insert(designFiles)
      .values({ ownerId: ctx.actor, name: input.name, source: input.sourceFormat === 'fig' ? 'imported_fig' : 'imported_figcraft' })
      .returning({ id: designFiles.id })
    const version = await appendVersion(tx, file.id, { content: input.content, thumbnail: input.thumbnail, origin: 'import', note: `Diimpor dari ${input.sourceFilename}`, createdBy: ctx.actor })
    const [report] = await tx
      .insert(importReports)
      .values({ fileId: file.id, versionId: version.id, sourceFilename: input.sourceFilename, sourceFormat: input.sourceFormat, sourceSize: input.sourceSize, warnings: input.warnings, createdBy: ctx.actor })
      .returning({ id: importReports.id })
    await recordAudit({
      db: tx,
      ...ctx,
      action: AuditAction.FileImported,
      entity: entityOf(file.id),
      details: { name: input.name, sourceFilename: input.sourceFilename, format: input.sourceFormat, size: input.sourceSize, storedSize: version.sizeBytes, warnings: input.warnings.length, versionNo: version.no },
    })
    return { file: (await fileSummary(tx, file.id, ctx.actor))!, importReport: { id: report.id, sourceFilename: input.sourceFilename, sourceFormat: input.sourceFormat, sourceSize: input.sourceSize, warnings: input.warnings } }
  })
}

export async function listImportReports(db: Db, fileId: string) {
  const rows = await db
    .select({
      id: importReports.id,
      versionNo: designFileVersions.versionNo,
      sourceFilename: importReports.sourceFilename,
      sourceFormat: importReports.sourceFormat,
      sourceSize: importReports.sourceSize,
      warnings: importReports.warnings,
      createdAt: importReports.createdAt,
      createdById: users.id,
      createdByName: users.name,
    })
    .from(importReports)
    .innerJoin(users, eq(users.id, importReports.createdBy))
    .leftJoin(designFileVersions, eq(designFileVersions.id, importReports.versionId))
    .where(eq(importReports.fileId, fileId))
    .orderBy(desc(importReports.createdAt))
  return rows.map(({ createdById, createdByName, ...r }) => ({ ...r, createdBy: { id: createdById, name: createdByName } }))
}

// ---------------------------------------------------------------------------------------------
// Save

export type SaveResult =
  | { kind: 'saved'; version: { no: number; sha256: string; sizeBytes: number; createdAt: Date } }
  | { kind: 'unchanged'; version: { no: number; sha256: string; sizeBytes: number; createdAt: Date } }
  | { kind: 'conflict'; current: { no: number; createdAt: Date; createdBy: { id: string; name: string } } | null }

/**
 * Saves new content on top of base version baseNo. When someone saved after baseNo, nothing is
 * stored (conflict, with the current version). Content identical to the current version makes
 * no new version.
 */
export async function saveVersion(db: Db, fileId: string, baseNo: number, content: Buffer, thumbnail: Buffer | null, ctx: AuditCtx): Promise<SaveResult> {
  return db.transaction(async tx => {
    const [locked] = await lockFile(tx, fileId)
    const [cur] = locked.currentVersionId
      ? await tx
          .select({ no: designFileVersions.versionNo, sha256: designFileVersions.sha256, sizeBytes: designFileVersions.sizeBytes, createdAt: designFileVersions.createdAt, byId: users.id, byName: users.name })
          .from(designFileVersions)
          .innerJoin(users, eq(users.id, designFileVersions.createdBy))
          .where(eq(designFileVersions.id, locked.currentVersionId))
      : []
    const entity = entityOf(fileId)
    if (!cur || cur.no !== baseNo) {
      const current = cur ? { no: cur.no, createdAt: cur.createdAt, createdBy: { id: cur.byId, name: cur.byName } } : null
      await recordAudit({ db: tx, ...ctx, action: AuditAction.FileSaveConflict, entity, result: 'failure', details: { baseVersion: baseNo, currentVersion: cur?.no ?? null, size: content.length } })
      return { kind: 'conflict' as const, current }
    }
    const sha = sha256Hex(content)
    if (sha === cur.sha256) {
      await recordAudit({ db: tx, ...ctx, action: AuditAction.FileSaved, entity, details: { versionNo: cur.no, size: content.length, unchanged: true } })
      return { kind: 'unchanged' as const, version: { no: cur.no, sha256: cur.sha256, sizeBytes: cur.sizeBytes, createdAt: cur.createdAt } }
    }
    const version = await appendVersion(tx, fileId, { content, thumbnail, origin: 'save', createdBy: ctx.actor })
    await recordAudit({ db: tx, ...ctx, action: AuditAction.FileSaved, entity, details: { versionNo: version.no, baseVersion: baseNo, size: version.sizeBytes, unchanged: false } })
    return { kind: 'saved' as const, version: { no: version.no, sha256: version.sha256, sizeBytes: version.sizeBytes, createdAt: version.createdAt } }
  })
}

/** Copies version no into a new current version (origin restore); null when there is no such version. */
export async function restoreVersion(db: Db, fileId: string, no: number, ctx: AuditCtx) {
  return db.transaction(async tx => {
    await lockFile(tx, fileId)
    const [old] = await tx
      .select({ content: designFileVersions.content, thumbnail: designFileVersions.thumbnail })
      .from(designFileVersions)
      .where(and(eq(designFileVersions.fileId, fileId), eq(designFileVersions.versionNo, no)))
    if (!old) return null
    const version = await appendVersion(tx, fileId, { content: old.content, thumbnail: old.thumbnail, origin: 'restore', note: `Dipulihkan dari versi ${no}`, createdBy: ctx.actor })
    await recordAudit({ db: tx, ...ctx, action: AuditAction.FileRestoredVersion, entity: entityOf(fileId), details: { fromVersion: no, versionNo: version.no, size: version.sizeBytes } })
    return { no: version.no, sha256: version.sha256, sizeBytes: version.sizeBytes, createdAt: version.createdAt, restoredFrom: no }
  })
}

// ---------------------------------------------------------------------------------------------
// Rename, bin

export async function renameFile(db: Db, fileId: string, before: string, name: string, ctx: AuditCtx) {
  return db.transaction(async tx => {
    if (before !== name) {
      await tx.update(designFiles).set({ name }).where(eq(designFiles.id, fileId))
      await recordAudit({ db: tx, ...ctx, action: AuditAction.FileRenamed, entity: entityOf(fileId), details: { from: before, to: name } })
    }
    return (await fileSummary(tx, fileId, ctx.actor))!
  })
}

/** Moves a file to the bin (deleted_at); its versions stay until it is restored or purged. */
export async function deleteFile(db: Db, fileId: string, name: string, ctx: AuditCtx) {
  return db.transaction(async tx => {
    await tx.update(designFiles).set({ deletedAt: sql`now()` }).where(and(eq(designFiles.id, fileId), isNull(designFiles.deletedAt)))
    await recordAudit({ db: tx, ...ctx, action: AuditAction.FileDeleted, entity: entityOf(fileId), details: { name, soft: true } })
    return (await fileSummary(tx, fileId, ctx.actor))!
  })
}

export async function restoreFile(db: Db, fileId: string, name: string, ctx: AuditCtx) {
  return db.transaction(async tx => {
    await tx.update(designFiles).set({ deletedAt: null }).where(eq(designFiles.id, fileId))
    await recordAudit({ db: tx, ...ctx, action: AuditAction.FileRestored, entity: entityOf(fileId), details: { name } })
    return (await fileSummary(tx, fileId, ctx.actor))!
  })
}

export { entityOf as fileEntity }
