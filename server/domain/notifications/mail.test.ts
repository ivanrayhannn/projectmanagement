import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { notifications, users } from '../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { addPerson } from '../../test/people'
import { deliverEmails, mailerFromEnv, MAX_ATTEMPTS, type MailMessage } from './mail'

describe('mailerFromEnv', () => {
  it('has no mailer unless a transport is configured, so emails stay queued', () => {
    expect(mailerFromEnv({})).toBeNull()
    expect(mailerFromEnv({ MAIL_TRANSPORT: 'log' })).not.toBeNull()
  })
})

describe.skipIf(!testDatabaseUrl)('deliverEmails', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let bayu: string
  let gone: string
  const sent: MailMessage[] = []
  const mailer = { send: async (m: MailMessage) => void sent.push(m) }
  const failing = { send: async () => Promise.reject(new Error('SMTP 451: try again later')) }
  const email = (userId: string, extra: Partial<typeof notifications.$inferInsert> = {}) =>
    handle.db.insert(notifications).values({ userId, type: 'mention', channel: 'email', title: 'Rangga Aditama mentioned you on TSK-212', body: 'TSK-212 Lead capture form\n\n@bayu please check', linkUrl: '#/board?task=TSK-212', ...extra }).returning().then(r => r[0])
  const row = async (id: string) => (await handle.db.select().from(notifications).where(eq(notifications.id, id)))[0]

  beforeAll(async () => {
    handle = await demoDatabase()
    ;[{ id: bayu }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Bayu Prakoso'))
    gone = await addPerson(handle.db, 'Former Staff', 'member')
    await handle.db.update(users).set({ isActive: false }).where(eq(users.id, gone))
  })
  beforeEach(async () => {
    sent.length = 0
    await handle.db.delete(notifications)
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('sends waiting emails with an absolute link and marks them sent, once', async () => {
    const mail = await email(bayu)
    await handle.db.insert(notifications).values({ userId: bayu, type: 'mention', channel: 'in-app', title: 'In the bell only', sentAt: new Date() })
    expect(await deliverEmails(handle.db, mailer, { appUrl: 'https://pm.example.com/' })).toEqual({ sent: 1, failed: 0, skipped: 0 })
    expect(sent).toEqual([{ to: 'bayu.prakoso@example.com', subject: 'Rangga Aditama mentioned you on TSK-212', text: 'TSK-212 Lead capture form\n\n@bayu please check\n\nOpen it: https://pm.example.com/#/board?task=TSK-212' }])
    expect(await row(mail.id)).toMatchObject({ attempts: 1, lastError: null, sentAt: expect.any(Date) })
    expect(await deliverEmails(handle.db, mailer)).toEqual({ sent: 0, failed: 0, skipped: 0 })
  })

  it('records a failed send and tries again next run, up to the limit', async () => {
    const mail = await email(bayu)
    expect(await deliverEmails(handle.db, failing)).toEqual({ sent: 0, failed: 1, skipped: 0 })
    expect(await row(mail.id)).toMatchObject({ attempts: 1, lastError: 'SMTP 451: try again later', sentAt: null })
    await handle.db.update(notifications).set({ attempts: MAX_ATTEMPTS }).where(eq(notifications.id, mail.id))
    expect(await deliverEmails(handle.db, mailer)).toEqual({ sent: 0, failed: 0, skipped: 0 })
  })

  it('does not mail a person who is no longer active', async () => {
    const mail = await email(gone)
    expect(await deliverEmails(handle.db, mailer)).toEqual({ sent: 0, failed: 0, skipped: 1 })
    expect(sent).toEqual([])
    expect(await row(mail.id)).toMatchObject({ attempts: MAX_ATTEMPTS, lastError: 'The person is no longer active.', sentAt: null })
  })
})
