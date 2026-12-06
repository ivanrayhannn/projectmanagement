import { and, asc, eq, isNull, lt } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { notifications, users } from '../../db/schema'

// Email delivery of the notifications outbox. The job takes waiting email rows (several workers can
// run: rows another worker holds are skipped), sends each through a Mailer and records the outcome.
// A failed send is tried again on the next run, up to MAX_ATTEMPTS; a person no longer active is
// not mailed.

export type MailMessage = { to: string; subject: string; text: string }
export type Mailer = { send(message: MailMessage): Promise<void> }

export const MAX_ATTEMPTS = 5

/**
 * The mailer the environment configures, or null when none is: then emails stay queued rather than
 * being marked sent. MAIL_TRANSPORT=log writes one line per mail to the server log (recipient
 * address left out), for development.
 */
export function mailerFromEnv(env: Record<string, string | undefined> = process.env): Mailer | null {
  if (env.MAIL_TRANSPORT === 'log') {
    return { send: async m => console.info(`[mail] ${m.subject} (${m.text.length} characters)`) }
  }
  return null
}

/** Sends up to `limit` waiting emails. `appUrl` makes the app link absolute, e.g. https://pm.example.com/ */
export async function deliverEmails(db: Db, mailer: Mailer, { limit = 50, appUrl = '' } = {}) {
  return db.transaction(async tx => {
    const due = await tx
      .select({ id: notifications.id, title: notifications.title, body: notifications.body, linkUrl: notifications.linkUrl, attempts: notifications.attempts, email: users.email, active: users.isActive })
      .from(notifications)
      .innerJoin(users, eq(users.id, notifications.userId))
      .where(and(eq(notifications.channel, 'email'), isNull(notifications.sentAt), lt(notifications.attempts, MAX_ATTEMPTS)))
      .orderBy(asc(notifications.createdAt))
      .limit(limit)
      .for('update', { of: notifications, skipLocked: true })

    const result = { sent: 0, failed: 0, skipped: 0 }
    for (const mail of due) {
      if (!mail.active) {
        await tx.update(notifications).set({ attempts: MAX_ATTEMPTS, lastError: 'The person is no longer active.' }).where(eq(notifications.id, mail.id))
        result.skipped += 1
        continue
      }
      const link = mail.linkUrl ? `\n\nOpen it: ${appUrl.replace(/\/$/, '')}/${mail.linkUrl.replace(/^\//, '')}` : ''
      try {
        await mailer.send({ to: mail.email, subject: mail.title, text: `${mail.body ?? ''}${link}`.trim() })
        await tx.update(notifications).set({ sentAt: new Date(), attempts: mail.attempts + 1, lastError: null }).where(eq(notifications.id, mail.id))
        result.sent += 1
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        await tx.update(notifications).set({ attempts: mail.attempts + 1, lastError: message.slice(0, 500) }).where(eq(notifications.id, mail.id))
        result.failed += 1
      }
    }
    return result
  })
}
