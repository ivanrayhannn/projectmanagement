import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, projects, tasks, users } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'
import { addMember, addPerson } from '../../../../../test/people'

const url = (taskId: string) => `http://localhost/api/tasks/${taskId}/comments`
const json = async (response: Response) => ({ status: response.status, body: await response.json() })
let reader = crypto.randomUUID()
const list = async (taskId: string) => {
  const { GET } = await import('./route')
  return json(await GET(new NextRequest(`${url(taskId)}?viewedBy=${reader}`), { params: Promise.resolve({ taskId }) }))
}
const post = async (taskId: string, body: unknown) => {
  const { POST } = await import('./route')
  return json(await POST(new NextRequest(url(taskId), { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ taskId }) }))
}

describe('comments routes: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect(await list('TSK-212')).toEqual({ status: 404, body: { error: { code: 'not_found', message: 'No task with this id.' } } })
  })
})

describe.skipIf(!testDatabaseUrl)('comments with @mentions', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let task: string
  let rangga: string
  let bayu: string
  let vendor: string
  let viewer: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    const [crm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const person = async (name: string) => (await handle.db.select({ id: users.id }).from(users).where(eq(users.name, name)))[0].id
    rangga = await person('Rangga Aditama')
    bayu = await person('Bayu Prakoso')
    vendor = await addPerson(handle.db, 'Vero Vendor', 'vendor')
    viewer = await addPerson(handle.db, 'Vina Viewer', 'viewer')
    await addMember(handle.db, crm.id, bayu)
    reader = rangga
    ;[{ id: task }] = await handle.db.insert(tasks).values({ code: 'TSK-212', projectId: crm.id, title: 'Lead capture form', assigneeId: bayu }).returning({ id: tasks.id })
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('starts with no comments', async () => {
    expect((await list(task)).body).toEqual({ data: { task: { id: task, code: 'TSK-212' }, total: 0, items: [] } })
  })

  it('posts a comment with mentions; everyone mentioned but the author is to be notified', async () => {
    const { status, body } = await post(task, { authorId: rangga, body: '  @bayu the source list is ready; @rangga to sign off  ', mentions: [bayu, rangga, bayu] })
    expect(status).toBe(201)
    expect(body.data).toEqual({
      comment: {
        id: expect.any(String),
        body: '@bayu the source list is ready; @rangga to sign off',
        author: { id: rangga, name: 'Rangga Aditama' },
        mentions: [{ id: bayu, name: 'Bayu Prakoso' }, { id: rangga, name: 'Rangga Aditama' }],
        createdAt: expect.any(String),
      },
      notify: [{ id: bayu, name: 'Bayu Prakoso' }],
    })
    const [entry] = await handle.db.select().from(activityLogs).where(eq(activityLogs.entityId, task))
    expect(entry).toMatchObject({ action: 'comment', summary: 'Commented', actorId: rangga })
  })

  it('posts without mentions and lists comments oldest first', async () => {
    expect((await post(task, { authorId: bayu, body: 'Thanks, starting today.' })).body.data.notify).toEqual([])
    const { body } = await list(task)
    expect(body.data.total).toBe(2)
    expect(body.data.items.map((c: { author: { name: string } }) => c.author.name)).toEqual(['Rangga Aditama', 'Bayu Prakoso'])
    expect(body.data.items[0].mentions).toHaveLength(2)
  })

  it('refuses mentions of unknown people, a vendor the issue is not assigned to and people off the project', async () => {
    const unknown = crypto.randomUUID()
    const [{ id: ardy }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Ardy Saputra'))
    const { status, body } = await post(task, { authorId: rangga, body: 'Who can help?', mentions: [unknown, vendor, ardy, viewer] })
    expect(status).toBe(422)
    expect(body.error.fields).toEqual({
      'mentions.0': 'No active person with this id.',
      'mentions.1': 'Vero Vendor cannot see TSK-212: a vendor sees only the issues assigned to them.',
      'mentions.2': 'Ardy Saputra cannot see TSK-212: only people on the project see its issues.',
    })
    expect((await list(task)).body.data.total).toBe(2)
  })

  it('lets a viewer read but not comment, and checks the body', async () => {
    reader = viewer
    expect((await list(task)).status).toBe(200)
    expect((await post(task, { authorId: viewer, body: 'Looks good' })).body.error.fields).toEqual({ authorId: 'A viewer cannot change TSK-212.' })
    expect((await post(task, { authorId: rangga, body: '   ' })).body.error.issues).toEqual([{ path: 'body', message: 'Write the comment first.' }])
    expect((await post(task, { authorId: rangga, body: 'x'.repeat(2001) })).status).toBe(400)
    expect((await post(crypto.randomUUID(), { authorId: rangga, body: 'Hello' })).status).toBe(404)
  })
})
