import type { Db, Tx } from '../../db/client'
import { activityLogs } from '../../db/schema'

export type ActivityEntry = typeof activityLogs.$inferInsert

/**
 * Appends entries to the audit trail (activity_logs), inside the transaction that made the change so
 * the record and its history never disagree. Entries are never changed afterwards.
 */
export async function logActivity(tx: Db | Tx, entries: ActivityEntry[]) {
  if (entries.length) await tx.insert(activityLogs).values(entries)
}
