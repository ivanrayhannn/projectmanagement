import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, kanbanColumns, projects, tasks, users } from '../../../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../../../test/database'
import { addMember } from '../../../../../../../test/people'

const move = async (id: string, taskId: string, body: unknown) => {
  const { PATCH } = await import('./route')
  const response = await PATCH(new NextRequest(`http://localhost/api/projects/${id}/board/cards/${taskId}`, { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ id, taskId }) })
  return { status: response.status, body: await response.json() }
}

describe('PATCH /api/projects/{id}/board/cards/{taskId}: ids', () => {
  it('answers 404 for ids that are not UUIDs', async () => {
    expect((await move('crm', 'TSK-1', {})).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('moving a card on the Kanban board', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  let rangga: string
  let bayu: string
  const card: Record<string, string> = {}
  const log = async (code: string) =>
    (await handle.db.select({ action: activityLogs.action, summary: activityLogs.summary, after: activityLogs.after }).from(activityLogs).where(eq(activityLogs.entityId, card[code])).orderBy(activityLogs.createdAt))
  const statusOf = async (code: string) => (await handle.db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, card[code])))[0].status

  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    ;[{ id: crm }] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const [hrm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'HRM-02'))
    const person = async (name: string) => (await handle.db.select({ id: users.id }).from(users).where(eq(users.name, name)))[0].id
    ;[rangga, bayu] = [await person('Rangga Aditama'), await person('Bayu Prakoso')]
    await addMember(handle.db, crm, bayu)
    const rows = await handle.db
      .insert(tasks)
      .values([
        { code: 'TSK-1', projectId: crm, title: 'A', status: 'progress' },
        { code: 'TSK-2', projectId: crm, title: 'B', status: 'progress' },
        { code: 'TSK-3', projectId: crm, title: 'C' },
        { code: 'TSK-4', projectId: crm, title: 'D' },
        { code: 'HRM-9', projectId: hrm.id, title: 'E' },
      ])
      .returning({ id: tasks.id, code: tasks.code })
    for (const r of rows) card[r.code] = r.id
    await handle.db.insert(kanbanColumns).values([
      { projectId: crm, status: 'open', label: 'To Do', orderIndex: 0 },
      { projectId: crm, status: 'progress', label: 'In Progress', orderIndex: 1, wipLimit: 2 },
      { projectId: crm, status: 'pending', label: 'Blocked', orderIndex: 2, isHidden: true },
      { projectId: crm, status: 'done', label: 'Done', orderIndex: 3 },
    ])
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('refuses a card into a column at its WIP limit and leaves it where it was', async () => {
    const { status, body } = await move(crm, card['TSK-3'], { changedBy: bayu, to: 'progress' })
    expect(status).toBe(409)
    expect(body.error).toEqual({
      code: 'wip_limit',
      message: 'In Progress is at its WIP limit (2 of 2). Finish a card there first, or ask a PM to go over the limit.',
      column: { status: 'progress', label: 'In Progress', wip: 2, cards: 2 },
    })
    expect(await statusOf('TSK-3')).toBe('open')
    // Who tried, and the limit that stopped it, stay in the issue's log.
    expect(await log('TSK-3')).toEqual([
      { action: 'refused', summary: 'Move refused: In Progress is at its WIP limit (2 of 2)', after: { status: 'progress', wip: { limit: 2, cards: 2 }, board: { from: 'To Do', to: 'In Progress' } } },
    ])
  })

  it('lets only a PM of the project go over the limit, and logs it', async () => {
    expect((await move(crm, card['TSK-3'], { changedBy: bayu, to: 'progress', overWip: true })).body.error.fields).toEqual({ overWip: 'Only a PM of the project can go over a WIP limit.' })
    const { status, body } = await move(crm, card['TSK-3'], { changedBy: rangga, to: 'progress', overWip: true })
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ result: 'saved', task: { code: 'TSK-3', status: 'progress' } })
    expect(body.data.columns.find((c: { status: string }) => c.status === 'progress')).toMatchObject({ cards: 3, wipState: 'over' })
    expect((await log('TSK-3')).at(-1)).toEqual({
      action: 'status',
      summary: 'Status Open → On Progress, moved on the board from To Do to In Progress; over the WIP limit of In Progress: 3 of 2',
      after: { status: 'progress', blocker: null, board: { from: 'To Do', to: 'In Progress' }, overWip: true },
    })
  })

  it('applies the same limit to a status change from the issue panel', async () => {
    const { PATCH } = await import('../../../../../tasks/[taskId]/status/route')
    const response = await PATCH(new NextRequest(`http://localhost/api/tasks/${card['TSK-4']}/status`, { method: 'PATCH', body: JSON.stringify({ changedBy: bayu, status: 'progress' }) }), { params: Promise.resolve({ taskId: card['TSK-4'] }) })
    expect(response.status).toBe(409)
    expect((await response.json()).error.code).toBe('wip_limit')
    expect((await log('TSK-4')).map(e => e.summary)).toEqual(['Status change refused: In Progress is over its WIP limit (3 of 2)'])
  })

  it('moves a card freely into a column with room, and out of a full one', async () => {
    const { status, body } = await move(crm, card['TSK-1'], { changedBy: bayu, to: 'done' })
    expect(status).toBe(200)
    expect(body.data.task).toMatchObject({ status: 'done', closedAt: expect.any(String) })
    expect((await log('TSK-1')).map(e => e.summary)).toEqual(['Status On Progress → Done, moved on the board from In Progress to Done'])
    expect(body.data.columns.find((c: { status: string }) => c.status === 'progress')).toMatchObject({ cards: 2, wipState: 'at' })
    expect((await move(crm, card['TSK-1'], { changedBy: bayu, to: 'done' })).body.data.result).toBe('unchanged')
  })

  it('refuses a hidden column, a card of another project and a body of the wrong shape', async () => {
    const hidden = await move(crm, card['TSK-4'], { changedBy: bayu, to: 'pending', blocker: 'Waiting for data' })
    expect(hidden.status).toBe(422)
    expect(hidden.body.error.fields).toEqual({ to: 'Blocked is hidden on the board; show it again under Columns & WIP first.' })
    expect((await move(crm, card['HRM-9'], { changedBy: rangga, to: 'done' })).status).toBe(404)
    expect((await move(crm, card['TSK-4'], { changedBy: bayu, status: 'done' })).status).toBe(400)
  })
})
