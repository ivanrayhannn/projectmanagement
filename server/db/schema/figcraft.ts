import { sql } from 'drizzle-orm'
import {
  bigint,
  char,
  check,
  customType,
  foreignKey,
  index,
  inet,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { id, timestamps } from './columns'
import { auditResult, designFileSource, designVersionOrigin, fileShareRole, importSourceFormat } from './enums'
import { users } from './users'

// FigCraft / Figpulu storage (docs/figcraft-db.md): sign-in sessions, design files with every
// saved version, shares, import reports, the Figpulu overlays per person and the audit log of
// everything people do on the web. People are deactivated, never deleted, so references to the
// person who did something use ON DELETE restrict.

/** Raw bytes (PostgreSQL bytea), read and written as a Node Buffer. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
})

/**
 * A signed-in browser. The cookie holds a random token; only its SHA-256 (hex) is stored, so a
 * leaked table cannot be replayed. A session ends at expires_at or when revoked_at is set (sign-out,
 * password change, deactivation).
 */
export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ip: inet('ip'),
    userAgent: text('user_agent'),
  },
  t => [
    uniqueIndex('sessions_token_hash_uq').on(t.tokenHash),
    index('sessions_user_idx').on(t.userId),
    index('sessions_expires_idx').on(t.expiresAt),
    check('sessions_token_hash_hex', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check('sessions_expiry_after_start', sql`${t.expiresAt} > ${t.createdAt}`),
  ],
)

/**
 * A design file, private to its owner unless shared (file_shares). The content lives in
 * design_file_versions; current_version_id points at the version the editor opens and must be a
 * version of this same file (composite key). Deleting a file sets deleted_at (soft delete); a hard
 * delete takes its versions, shares, import reports and Figpulu data with it.
 */
export const designFiles = pgTable(
  'design_files',
  {
    id: id(),
    ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 200 }).notNull(),
    source: designFileSource('source').notNull().default('created'),
    currentVersionId: uuid('current_version_id'),
    ...timestamps,
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  t => [
    // NO ACTION (checked at the end of the statement) so a hard delete of the file, which
    // cascades to its versions, is not refused by this reference back to them.
    foreignKey({
      name: 'design_files_current_version_fk',
      columns: [t.id, t.currentVersionId],
      foreignColumns: [designFileVersions.fileId, designFileVersions.id],
    }),
    index('design_files_owner_idx').on(t.ownerId, t.updatedAt),
    check('design_files_name_present', sql`btrim(${t.name}) <> ''`),
  ],
)

/**
 * Every save is a new version, numbered 1, 2, 3 per file. content is the .figcraft zip; size_bytes
 * and sha256 (hex) describe it. Versions are not edited; a restore copies an old one into a new
 * version with origin 'restore'.
 */
export const designFileVersions = pgTable(
  'design_file_versions',
  {
    id: id(),
    fileId: uuid('file_id')
      .notNull()
      .references((): AnyPgColumn => designFiles.id, { onDelete: 'cascade' }),
    versionNo: integer('version_no').notNull(),
    content: bytea('content').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    /** thumbnail.png taken out of the zip when the version is stored, so a grid of files need not read whole files. */
    thumbnail: bytea('thumbnail'),
    origin: designVersionOrigin('origin').notNull().default('save'),
    note: text('note'),
    createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    uniqueIndex('design_file_versions_no_uq').on(t.fileId, t.versionNo),
    // Target of design_files_current_version_fk.
    unique('design_file_versions_file_id_uq').on(t.fileId, t.id),
    check('design_file_versions_no_positive', sql`${t.versionNo} > 0`),
    check('design_file_versions_size', sql`${t.sizeBytes} >= 0 and ${t.sizeBytes} = octet_length(${t.content})`),
    check('design_file_versions_sha256_hex', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
  ],
)

/** People a file is shared with, as editor or viewer. One row per file and person. */
export const fileShares = pgTable(
  'file_shares',
  {
    fileId: uuid('file_id').notNull().references(() => designFiles.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: fileShareRole('role').notNull(),
    createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [primaryKey({ name: 'file_shares_pk', columns: [t.fileId, t.userId] }), index('file_shares_user_idx').on(t.userId)],
)

/**
 * What an import found: the source file and the parts it could not read (warnings, a JSON array).
 * version_id is the version the import created; empty when the import made none.
 */
export const importReports = pgTable(
  'import_reports',
  {
    id: id(),
    fileId: uuid('file_id').notNull().references(() => designFiles.id, { onDelete: 'cascade' }),
    versionId: uuid('version_id').references(() => designFileVersions.id, { onDelete: 'set null' }),
    sourceFilename: varchar('source_filename', { length: 255 }).notNull(),
    sourceFormat: importSourceFormat('source_format').notNull(),
    sourceSize: bigint('source_size', { mode: 'number' }).notNull(),
    warnings: jsonb('warnings').notNull().default([]),
    createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    index('import_reports_file_idx').on(t.fileId, t.createdAt),
    check('import_reports_source_size', sql`${t.sourceSize} >= 0`),
    check('import_reports_warnings_array', sql`jsonb_typeof(${t.warnings}) = 'array'`),
    check('import_reports_filename_present', sql`btrim(${t.sourceFilename}) <> ''`),
  ],
)

/** A person's Figpulu label edits on a file (the JSON Figpulu keeps), one row per file and person. */
export const figpuluLabelEdits = pgTable(
  'figpulu_label_edits',
  {
    fileId: uuid('file_id').notNull().references(() => designFiles.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    data: jsonb('data').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  t => [
    primaryKey({ name: 'figpulu_label_edits_pk', columns: [t.fileId, t.userId] }),
    check('figpulu_label_edits_data_object', sql`jsonb_typeof(${t.data}) = 'object'`),
  ],
)

/** A person's Figpulu prototype on a file, in Figpulu's format ({ v: 2, ... }). */
export const figpuluPrototypes = pgTable(
  'figpulu_prototypes',
  {
    fileId: uuid('file_id').notNull().references(() => designFiles.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    data: jsonb('data').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  t => [
    primaryKey({ name: 'figpulu_prototypes_pk', columns: [t.fileId, t.userId] }),
    check('figpulu_prototypes_data_versioned', sql`jsonb_typeof(${t.data}) = 'object' and coalesce(jsonb_typeof(${t.data} -> 'v'), '') = 'number'`),
  ],
)

/**
 * Audit log of every action on the web: sign-ins (failed ones too, with no actor), user
 * management, file and Figpulu actions. Append-only: database triggers refuse UPDATE and DELETE.
 * action: one of AUDIT_ACTIONS (server/domain/audit/actions.ts), e.g. "file.saved".
 * entity_type / entity_id: what it was about, e.g. "design_file" and its id (not a foreign key, so
 * the entry outlives the record). session_id: the session that did it, kept as a plain value for
 * the same reason. details: anything else worth keeping (version number, file name, reason).
 */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'restrict' }),
    sessionId: uuid('session_id'),
    action: varchar('action', { length: 60 }).notNull(),
    entityType: varchar('entity_type', { length: 40 }),
    entityId: text('entity_id'),
    result: auditResult('result').notNull().default('success'),
    ip: inet('ip'),
    userAgent: text('user_agent'),
    details: jsonb('details').notNull().default({}),
  },
  t => [
    index('audit_logs_occurred_idx').on(t.occurredAt),
    index('audit_logs_actor_idx').on(t.actorUserId, t.occurredAt),
    index('audit_logs_entity_idx').on(t.entityType, t.entityId),
    index('audit_logs_action_idx').on(t.action, t.occurredAt),
    check('audit_logs_action_format', sql`${t.action} ~ '^[a-z][a-z_]*(\\.[a-z][a-z_]*)+$'`),
    check('audit_logs_details_object', sql`jsonb_typeof(${t.details}) = 'object'`),
    check('audit_logs_entity_pair', sql`(${t.entityType} is null) = (${t.entityId} is null)`),
  ],
)
