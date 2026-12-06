import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, projects, tasks, users } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'
import { addPerson } from '../../../../../test/people'

const base = (taskId: string) => `http://localhost/api/tasks/${taskId}/criteria`
const json = async (response: Response) => ({ status: response.status, body: await response.json() })
let reader = crypto.randomUUID()
const list = async (taskId: string) => {
  const { GET } = await import('./route')
  return json(await GET(new NextRequest(`${base(taskId)}?viewedBy=${reader}`), { params: Promise.resolve({ taskId }) }))
}
const add = async (taskId: string, body: unknown) => {
  const { POST } = await import('./route')
  return json(await POST(new NextRequest(base(taskId), { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ taskId }) }))
}
const update = async (taskId: string, criterionId: string, body: unknown) => {
  const { PATCH } = await import('./[criterionId]/route')
  return json(await PATCH(new NextRequest(`${base(taskId)}/${criterionId}`, { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ taskId, criterionId }) }))
}
const remove = async (taskId: string, criterionId: string, changedBy: string) => {
  const { DELETE } = await import('./[criterionId]/route')
  return json(await DELETE(new NextRequest(`${base(taskId)}/${criterionId}?changedBy=${changedBy}`, { method: 'DELETE' }), { params: Promise.resolve({ taskId, criterionId }) }))
}

describe('acceptance criteria routes: ids', () => {
  it('answers 404 for ids that are not UUIDs', async () => {
    expect((await list('TSK-212')).status).toBe(404)
    expect((await update(crypto.randomUUID(), 'ac-1', {})).body).toEqual({ error: { code: 'not_found', message: 'No acceptance criterion with this id on the task.' } })
  })
})

describe.skipIf(!testDatabaseUrl)('acceptance criteria of an issue', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let task: string
  let other: string
  let rangga: string
  let viewer: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    const [crm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    ;[{ id: rangga }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Rangga Aditama'))
    viewer = await addPerson(handle.db, 'Vina Viewer', 'viewer')
    reader = rangga
    ;[{ id: task }, { id: other }] = await handle.db
      .insert(tasks)
      .values([
        { code: 'TSK-212', projectId: crm.id, type: 'Story', title: 'Lead capture form' },
        { code: 'TSK-213', projectId: crm.id, title: 'Lead list' },
      ])
      .returning({ id: tasks.id })
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  const ids: string[] = []

  it('starts empty', async () => {
    expect(await list(task)).toEqual({ status: 200, body: { data: { task: { id: task, code: 'TSK-212' }, met: 0, total: 0, items: [] } } })
  })

  it('adds criteria in order as one line each, not met', async () => {
    const first = await add(task, { changedBy: rangga, text: '  A lead is saved\n with its source ' })
    expect(first.status).toBe(201)
    expect(first.body.data.items).toEqual([{ id: expect.any(String), text: 'A lead is saved with its source', met: false, metBy: null, metAt: null }])
    const second = await add(task, { changedBy: rangga, text: 'Duplicates are flagged' })
    ids.push(...second.body.data.items.map((i: { id: string }) => i.id))
    expect(second.body.data.items.map((i: { text: string }) => i.text)).toEqual(['A lead is saved with its source', 'Duplicates are flagged'])
  })

  it('refuses a duplicate (ignoring case), an empty or a too long criterion', async () => {
    expect((await add(task, { changedBy: rangga, text: 'DUPLICATES are flagged' })).body.error.fields).toEqual({ text: 'This criterion is already on the list.' })
    expect((await add(task, { changedBy: rangga, text: '   ' })).body.error.issues).toEqual([{ path: 'text', message: 'Write the criterion first.' }])
    expect((await add(task, { changedBy: rangga, text: 'x'.repeat(201) })).status).toBe(400)
    expect((await add(task, { changedBy: viewer, text: 'Exported to CSV' })).body.error.fields).toEqual({ changedBy: 'A viewer cannot change TSK-212.' })
  })

  it('ticks a criterion with who met it and when, and unticks it', async () => {
    const met = await update(task, ids[0], { changedBy: rangga, met: true })
    expect(met.status).toBe(200)
    expect(met.body.data).toMatchObject({ met: 1, total: 2 })
    expect(met.body.data.items[0]).toMatchObject({ met: true, metBy: { id: rangga, name: 'Rangga Aditama' }, metAt: expect.any(String) })
    const again = await update(task, ids[0], { changedBy: rangga, met: false })
    expect(again.body.data.items[0]).toMatchObject({ met: false, metBy: null, metAt: null })
  })

  it('rewords a criterion, never into another one on the list', async () => {
    expect((await update(task, ids[1], { changedBy: rangga, text: 'a lead is saved with its source' })).body.error.fields).toEqual({ text: 'This criterion is already on the list.' })
    expect((await update(task, ids[1], { changedBy: rangga, text: 'Duplicates are flagged by phone number' })).body.data.items[1].text).toBe('Duplicates are flagged by phone number')
    expect((await update(task, ids[1], { changedBy: rangga })).status).toBe(400)
  })

  it('answers 404 for a criterion of another issue', async () => {
    expect((await update(other, ids[0], { changedBy: rangga, met: true })).status).toBe(404)
    expect((await remove(other, ids[0], rangga)).status).toBe(404)
  })

  it('removes a criterion; every change is in the activity log', async () => {
    const { status, body } = await remove(task, ids[1], rangga)
    expect(status).toBe(200)
    expect(body.data.items.map((i: { id: string }) => i.id)).toEqual([ids[0]])
    expect((await remove(task, ids[1], 'me')).status).toBe(400)
    const log = await handle.db.select({ summary: activityLogs.summary }).from(activityLogs).where(eq(activityLogs.entityId, task)).orderBy(activityLogs.createdAt)
    expect(log.map(e => e.summary)).toEqual([
      'Criterion added: A lead is saved with its source',
      'Criterion added: Duplicates are flagged',
      'Criterion met: A lead is saved with its source',
      'Criterion not met again: A lead is saved with its source',
      'Criterion reworded: Duplicates are flagged → Duplicates are flagged by phone number',
      'Criterion removed: Duplicates are flagged by phone number',
    ])
  })
})
