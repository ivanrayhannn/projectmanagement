import type { auditLogs } from '../../db/schema'

// Actions written to audit_logs.action. The API writes only these; the database checks the
// "area.verb" shape (audit_logs_action_format), this list is the vocabulary.

export const AUDIT_ACTIONS = [
  // Sign-in and password
  'auth.login',
  'auth.login_failed',
  'auth.login_rate_limited',
  'auth.logout',
  'auth.logout_all',
  'auth.password_changed',
  // A password change refused: wrong current password, or too many wrong guesses (rate limited)
  'auth.password_change_failed',
  'session.revoked',
  // A request refused for lack of rights (403): details say which route and why
  'access.denied',
  // User management (admins only)
  'user.created',
  'user.updated',
  'user.deactivated',
  'user.password_reset',
  // Reading the audit log itself
  'audit.exported',
  // Design files
  'file.created',
  'file.opened',
  'file.saved',
  'file.imported',
  'file.downloaded',
  'file.renamed',
  'file.deleted',
  'file.save_conflict',
  'file.restored',
  'file.restored_version',
  'file.shared',
  'file.share_updated',
  'file.unshared',
  // A copy of a file (its current version) made into a new file of the caller
  'file.duplicated',
  // Figpulu overlays
  'figpulu.labels_saved',
  'figpulu.prototype_saved',
] as const

export type AuditAction = (typeof AUDIT_ACTIONS)[number]

/** Named access to the actions, e.g. AuditAction.FileSaved === 'file.saved'. */
export const AuditAction = {
  AuthLogin: 'auth.login',
  AuthLoginFailed: 'auth.login_failed',
  AuthLoginRateLimited: 'auth.login_rate_limited',
  AuthLogout: 'auth.logout',
  AuthLogoutAll: 'auth.logout_all',
  AuthPasswordChanged: 'auth.password_changed',
  AuthPasswordChangeFailed: 'auth.password_change_failed',
  SessionRevoked: 'session.revoked',
  AccessDenied: 'access.denied',
  UserCreated: 'user.created',
  UserUpdated: 'user.updated',
  UserDeactivated: 'user.deactivated',
  UserPasswordReset: 'user.password_reset',
  AuditExported: 'audit.exported',
  FileCreated: 'file.created',
  FileOpened: 'file.opened',
  FileSaved: 'file.saved',
  FileImported: 'file.imported',
  FileDownloaded: 'file.downloaded',
  FileRenamed: 'file.renamed',
  FileDeleted: 'file.deleted',
  FileSaveConflict: 'file.save_conflict',
  FileRestored: 'file.restored',
  FileRestoredVersion: 'file.restored_version',
  FileShared: 'file.shared',
  FileShareUpdated: 'file.share_updated',
  FileUnshared: 'file.unshared',
  FileDuplicated: 'file.duplicated',
  FigpuluLabelsSaved: 'figpulu.labels_saved',
  FigpuluPrototypeSaved: 'figpulu.prototype_saved',
} as const satisfies Record<string, AuditAction>

/** What an entry is about (audit_logs.entity_type). */
export const AUDIT_ENTITY_TYPES = ['user', 'session', 'design_file', 'design_file_version'] as const
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number]

export const isAuditAction = (value: string): value is AuditAction => (AUDIT_ACTIONS as readonly string[]).includes(value)

/** A row for audit_logs with the action and entity type narrowed to the known lists. */
export type AuditEntry = Omit<typeof auditLogs.$inferInsert, 'id' | 'action' | 'entityType'> & {
  action: AuditAction
  entityType?: AuditEntityType | null
}
