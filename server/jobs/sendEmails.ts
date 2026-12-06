import { createDb } from '../db/client'
import { deliverEmails, mailerFromEnv } from '../domain/notifications/mail'

// Scheduled job: delivers the waiting notification emails (npm run jobs:emails). Run it every few
// minutes. Without a configured mail transport it sends nothing and the emails stay queued.
async function main() {
  const mailer = mailerFromEnv()
  if (!mailer) {
    console.info('No mail transport is configured (MAIL_TRANSPORT); notification emails stay queued.')
    return
  }
  const { db, pool } = createDb()
  try {
    const result = await deliverEmails(db, mailer, { appUrl: process.env.APP_URL ?? '' })
    console.info(`Notification emails: ${result.sent} sent, ${result.failed} failed (tried again next run), ${result.skipped} skipped.`)
  } finally {
    await pool.end()
  }
}

main().catch(error => {
  console.error('Sending notification emails failed', error)
  process.exitCode = 1
})
