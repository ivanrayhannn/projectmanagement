import { and, eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, functions, projects, taskLinks, tasks, users } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'
import { addPerson } from '../../../../../test/people'

const json = async (response: Response) => ({ status: response.status, body: await response.json() })
const move = async (taskId: string, body: unknown) => {
  const { PATCH } = await import('./route')
  return json(await PATCH(new NextRequest(`http://localhost/api/tasks/${taskId}/status`, { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ taskId }) }))
}
let reader = crypto.randomUUID()
const check = async (taskId: string, as = reader) => {
  const { GET } = await import('../done-check/route')
  return json(await GET(new NextRequest(`http://localhost/api/tasks/${taskId}/done-check?viewedBy=${as}`), { params: Promise.resolve({ taskId }) }))
}

describe('status routes: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect((await check('TSK-212')).status).toBe(404)
    expect((await move('TSK-212', {})).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('the Done rule (PRD rule 2) and status changes', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  const issue: Record<string, string> = {}
  let rangga: string
  let viewer: string
  let leadCapture: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    const [crm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    ;[{ id: rangga }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Rangga Aditama'))
    viewer = await addPerson(handle.db, 'Vina Viewer', 'viewer')
    reader = rangga
    ;[{ id: leadCapture }] = await handle.db.select({ id: functions.id }).from(functions).where(and(eq(functions.projectId, crm.id), eq(functions.functionCode, 'CRM-LD-01.3')))
    const add = async (code: string, extra: Partial<typeof tasks.$inferInsert> = {}) => {
      ;[{ id: issue[code] }] = await handle.db.insert(tasks).values({ code, projectId: crm.id, title: code, ...extra }).returning({ id: tasks.id })
    }
    await add('TSK-1', { type: 'Story' })
    await add('TSK-2', { type: 'Sub-task', parentTaskId: issue['TSK-1'] })
    await add('TSK-3', { type: 'Bug', priority: 'Urgent' })
    await add('TSK-4', { type: 'Bug', priority: 'High' })
    await add('TSK-5', { type: 'Bug', priority: 'Urgent', status: 'done', closedAt: new Date() })
    await add('TSK-6', { functionId: leadCapture, estimateHours: 8 })
    await handle.db.insert(taskLinks).values([
      { sourceTaskId: issue['TSK-3'], targetTaskId: issue['TSK-1'], linkType: 'blocks' },
      { sourceTaskId: issue['TSK-1'], targetTaskId: issue['TSK-4'], linkType: 'relates' },
      { sourceTaskId: issue['TSK-1'], targetTaskId: issue['TSK-5'], linkType: 'relates' },
    ])
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  const log = async (code: string) => (await handle.db.select({ summary: activityLogs.summary }).from(activityLogs).where(eq(activityLogs.entityId, issue[code])).orderBy(activityLogs.createdAt)).map(e => e.summary)

  it('names what keeps an issue from Done: open sub-tasks and open Urgent bugs linked either way', async () => {
    const { status, body } = await check(issue['TSK-1'])
    expect(status).toBe(200)
    expect(body.data).toMatchObject({
      canBeDone: false,
      reason: '1 sub-task is still open (TSK-2) and 1 Urgent bug is not fixed (TSK-3)',
      blockers: [{ kind: 'subtask', task: { code: 'TSK-2', status: 'open', shared: true } }, { kind: 'bug', task: { code: 'TSK-3', shared: true } }],
    })
  })

  it('answers the Done check only to people who may see the issue', async () => {
    expect((await check(issue['TSK-1'], viewer)).status).toBe(200)
    const [{ id: ardy }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Ardy Saputra'))
    expect((await check(issue['TSK-1'], ardy)).body.error).toEqual({ code: 'forbidden', message: 'Only people on the project see its issues; TSK-1 is not shared with Ardy Saputra.' })
    expect((await move(issue['TSK-1'], { changedBy: ardy, status: 'progress' })).body.error.fields).toEqual({ changedBy: 'Only people on the project change TSK-1.' })
  })

  it('refuses Done with the reasons, keeps the status and logs the refusal', async () => {
    const { status, body } = await move(issue['TSK-1'], { changedBy: rangga, status: 'done' })
    expect(status).toBe(409)
    expect(body.error).toMatchObject({ code: 'done_blocked', message: 'TSK-1 cannot be Done yet: 1 sub-task is still open (TSK-2) and 1 Urgent bug is not fixed (TSK-3).' })
    expect(body.error.blockers).toHaveLength(2)
    const [row] = await handle.db.select({ status: tasks.status, closedAt: tasks.closedAt }).from(tasks).where(eq(tasks.id, issue['TSK-1']))
    expect(row).toEqual({ status: 'open', closedAt: null })
    expect(await log('TSK-1')).toEqual(['Done refused: 1 sub-task is still open (TSK-2) and 1 Urgent bug is not fixed (TSK-3)'])
  })

  it('takes Done once the sub-task and the bug are done, setting closed_at', async () => {
    expect((await move(issue['TSK-2'], { changedBy: rangga, status: 'done' })).status).toBe(200)
    expect((await move(issue['TSK-3'], { changedBy: rangga, status: 'done' })).status).toBe(200)
    expect((await check(issue['TSK-1'])).body.data).toMatchObject({ canBeDone: true, reason: null, blockers: [] })
    const { status, body } = await move(issue['TSK-1'], { changedBy: rangga, status: 'done' })
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ result: 'saved', task: { code: 'TSK-1', status: 'done', blocker: null, closedAt: expect.any(String) } })
    expect((await log('TSK-1')).at(-1)).toBe('Status Open → Done')
  })

  it('puts an issue on hold with what it waits for, and clears closed_at when it leaves Done', async () => {
    expect((await move(issue['TSK-1'], { changedBy: rangga, status: 'pending' })).body.error.fields).toEqual({ blocker: 'Say what the issue is waiting for.' })
    const { body } = await move(issue['TSK-1'], { changedBy: rangga, status: 'pending', blocker: ' Waiting for client test data ' })
    expect(body.data.task).toMatchObject({ status: 'pending', blocker: 'Waiting for client test data', closedAt: null })
    expect((await move(issue['TSK-1'], { changedBy: rangga, status: 'pending', blocker: 'Waiting for client test data' })).body.data.result).toBe('unchanged')
    await move(issue['TSK-1'], { changedBy: rangga, status: 'pending', blocker: 'Waiting for the vendor API' })
    expect((await move(issue['TSK-1'], { changedBy: rangga, status: 'progress' })).body.data.task.blocker).toBeNull()
    expect((await log('TSK-1')).slice(-3)).toEqual(['Status Done → Pending (waiting for: Waiting for client test data)', 'Now waiting for: Waiting for the vendor API', 'Status Pending → On Progress'])
  })

  it('rolls the project up when a task of a function is done (PRD rule 1)', async () => {
    await move(issue['TSK-6'], { changedBy: rangga, status: 'done' })
    const [fn] = await handle.db.select({ progress: functions.progressPercent }).from(functions).where(eq(functions.id, leadCapture))
    expect(fn.progress).toBe(100)
  })

  it('lets a viewer change no status', async () => {
    expect((await move(issue['TSK-4'], { changedBy: viewer, status: 'progress' })).body.error.fields).toEqual({ changedBy: 'A viewer cannot change TSK-4.' })
  })
})
