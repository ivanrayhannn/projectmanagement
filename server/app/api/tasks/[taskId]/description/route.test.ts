import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, projects, tasks, users } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'
import { addPerson } from '../../../../../test/people'

const put = async (taskId: string, body: unknown) => {
  const { PUT } = await import('./route')
  const response = await PUT(new NextRequest(`http://localhost/api/tasks/${taskId}/description`, { method: 'PUT', body: JSON.stringify(body) }), { params: Promise.resolve({ taskId }) })
  return { status: response.status, body: await response.json() }
}

describe('PUT /api/tasks/{taskId}/description: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect(await put('TSK-212', {})).toEqual({ status: 404, body: { error: { code: 'not_found', message: 'No task with this id.' } } })
  })
})

describe.skipIf(!testDatabaseUrl)('PUT /api/tasks/{taskId}/description', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let task: string
  let rangga: string
  let viewer: string
  let vendor: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    const [crm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    ;[{ id: rangga }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Rangga Aditama'))
    viewer = await addPerson(handle.db, 'Vina Viewer', 'viewer')
    vendor = await addPerson(handle.db, 'Vero Vendor', 'vendor')
    ;[{ id: task }] = await handle.db.insert(tasks).values({ code: 'TSK-212', projectId: crm.id, title: 'Lead capture form', assigneeId: rangga }).returning({ id: tasks.id })
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  const log = () => handle.db.select({ action: activityLogs.action, summary: activityLogs.summary, actorId: activityLogs.actorId }).from(activityLogs).where(eq(activityLogs.entityId, task)).orderBy(activityLogs.createdAt)

  it('adds, edits and removes the description, each in the activity log', async () => {
    const added = await put(task, { changedBy: rangga, description: 'Capture leads from the web form.\n- Name\n- Phone\n\n' })
    expect(added).toEqual({ status: 200, body: { data: { result: 'saved', task: { id: task, code: 'TSK-212', description: 'Capture leads from the web form.\n- Name\n- Phone' } } } })
    expect((await put(task, { changedBy: rangga, description: 'Capture leads from the web form.\n- Name\n- Phone' })).body.data.result).toBe('unchanged')
    await put(task, { changedBy: rangga, description: 'Capture leads from the web form and the call centre.' })
    expect((await put(task, { changedBy: rangga, description: '  ' })).body.data.task.description).toBeNull()
    expect((await log()).map(e => e.summary)).toEqual(['Description added', 'Description edited', 'Description removed'])
    expect((await log())[0]).toMatchObject({ action: 'description', actorId: rangga })
  })

  it('lets a viewer change nothing and a vendor only issues assigned to them', async () => {
    expect((await put(task, { changedBy: viewer, description: 'x' })).body.error.fields).toEqual({ changedBy: 'A viewer cannot change TSK-212.' })
    expect((await put(task, { changedBy: vendor, description: 'x' })).body.error.fields).toEqual({ changedBy: 'A vendor changes only the issues assigned to them; TSK-212 is not.' })
    await handle.db.update(tasks).set({ assigneeId: vendor }).where(eq(tasks.id, task))
    expect((await put(task, { changedBy: vendor, description: 'Vendor notes' })).status).toBe(200)
  })

  it('refuses a description over 5000 characters with 400, and an unknown task with 404', async () => {
    expect((await put(task, { changedBy: rangga, description: 'x'.repeat(5001) })).body.error.issues).toEqual([{ path: 'description', message: 'Keep the description to 5000 characters.' }])
    expect((await put(crypto.randomUUID(), { changedBy: rangga, description: 'x' })).status).toBe(404)
  })
})
