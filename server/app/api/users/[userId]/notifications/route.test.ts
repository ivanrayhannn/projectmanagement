import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { notifications, projects, tasks, users } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'
import { addMember } from '../../../../../test/people'

const json = async (response: Response) => ({ status: response.status, body: await response.json() })
const inbox = async (userId: string, query = '') => {
  const { GET } = await import('./route')
  return json(await GET(new NextRequest(`http://localhost/api/users/${userId}/notifications${query}`), { params: Promise.resolve({ userId }) }))
}
const mark = async (userId: string, notificationId: string, read: boolean) => {
  const { PATCH } = await import('./[notificationId]/route')
  const request = new NextRequest(`http://localhost/api/users/${userId}/notifications/${notificationId}`, { method: 'PATCH', body: JSON.stringify({ read }) })
  return json(await PATCH(request, { params: Promise.resolve({ userId, notificationId }) }))
}
const readAll = async (userId: string) => {
  const { POST } = await import('./read-all/route')
  return json(await POST(new NextRequest(`http://localhost/api/users/${userId}/notifications/read-all`, { method: 'POST' }), { params: Promise.resolve({ userId }) }))
}
const comment = async (taskId: string, body: unknown) => {
  const { POST } = await import('../../../tasks/[taskId]/comments/route')
  return json(await POST(new NextRequest(`http://localhost/api/tasks/${taskId}/comments`, { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ taskId }) }))
}

describe('notification routes: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect((await inbox('bayu')).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('mention notifications, in-app and by email', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let task: string
  let rangga: string
  let bayu: string
  let ilham: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    const [crm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const person = async (name: string) => (await handle.db.select({ id: users.id }).from(users).where(eq(users.name, name)))[0].id
    ;[rangga, bayu, ilham] = [await person('Rangga Aditama'), await person('Bayu Prakoso'), await person('Ilham Ramadhan')]
    for (const id of [bayu, ilham]) await addMember(handle.db, crm.id, id)
    ;[{ id: task }] = await handle.db.insert(tasks).values({ code: 'TSK-212', projectId: crm.id, title: 'Lead capture form' }).returning({ id: tasks.id })
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('notifies everyone mentioned but the author, in the bell and in the email outbox', async () => {
    await comment(task, { authorId: rangga, body: '@bayu @ilham please review; @rangga signs off', mentions: [bayu, ilham, rangga] })
    const { status, body } = await inbox(bayu)
    expect(status).toBe(200)
    expect(body.data).toEqual({
      unread: 1,
      items: [{
        id: expect.any(String),
        type: 'mention',
        title: 'Rangga Aditama mentioned you on TSK-212',
        body: 'TSK-212 Lead capture form\n\n@bayu @ilham please review; @rangga signs off',
        linkUrl: '#/board?task=TSK-212',
        isRead: false,
        createdAt: expect.any(String),
      }],
    })
    expect((await inbox(rangga)).body.data).toEqual({ unread: 0, items: [] })
    const outbox = await handle.db.select({ userId: notifications.userId, sentAt: notifications.sentAt }).from(notifications).where(eq(notifications.channel, 'email'))
    expect(outbox.map(r => r.userId).sort()).toEqual([bayu, ilham].sort())
    expect(outbox.every(r => r.sentAt === null)).toBe(true)
  })

  it('marks one read and back, only the person’s own', async () => {
    const [notice] = (await inbox(bayu)).body.data.items
    expect(await mark(ilham, notice.id, true)).toMatchObject({ status: 404 })
    expect((await mark(bayu, notice.id, true)).body.data).toEqual({ id: notice.id, isRead: true })
    expect((await inbox(bayu, '?unread=true')).body.data).toEqual({ unread: 0, items: [] })
    expect((await mark(bayu, notice.id, false)).body.data.isRead).toBe(false)
  })

  it('marks all read, and checks the query', async () => {
    await comment(task, { authorId: rangga, body: '@bayu one more thing', mentions: [bayu] })
    expect((await inbox(bayu)).body.data.unread).toBe(2)
    expect((await readAll(bayu)).body.data).toEqual({ updated: 2 })
    expect((await inbox(bayu)).body.data.unread).toBe(0)
    expect((await inbox(bayu, '?limit=500')).status).toBe(400)
    expect((await inbox(crypto.randomUUID())).status).toBe(404)
  })
})
