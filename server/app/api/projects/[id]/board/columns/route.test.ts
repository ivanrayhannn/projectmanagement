import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, kanbanColumns, projects, tasks, users } from '../../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../../test/database'
import { addMember, addPerson } from '../../../../../../test/people'

const url = (id: string) => `http://localhost/api/projects/${id}/board/columns`
const json = async (response: Response) => ({ status: response.status, body: await response.json() })
const get = async (id: string, viewedBy: string) => {
  const { GET } = await import('./route')
  return json(await GET(new NextRequest(`${url(id)}?viewedBy=${viewedBy}`), { params: Promise.resolve({ id }) }))
}
const put = async (id: string, body: unknown) => {
  const { PUT } = await import('./route')
  return json(await PUT(new NextRequest(url(id), { method: 'PUT', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) }))
}

describe('board column routes: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect((await get('crm', crypto.randomUUID())).status).toBe(404)
    expect((await put('crm', {})).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('/api/projects/{id}/board/columns', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  let rangga: string
  let bayu: string
  let ardy: string
  let viewer: string
  const setup = (overrides: Record<number, object> = {}) =>
    [
      { status: 'open', label: 'To Do', wip: null, hidden: false },
      { status: 'progress', label: 'In Progress', wip: 2, hidden: false },
      { status: 'pending', label: 'Blocked', wip: null, hidden: true },
      { status: 'done', label: 'Done', wip: null, hidden: false },
    ].map((c, i) => ({ ...c, ...overrides[i] }))

  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    ;[{ id: crm }] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const person = async (name: string) => (await handle.db.select({ id: users.id }).from(users).where(eq(users.name, name)))[0].id
    ;[rangga, bayu, ardy] = [await person('Rangga Aditama'), await person('Bayu Prakoso'), await person('Ardy Saputra')]
    viewer = await addPerson(handle.db, 'Vina Viewer', 'viewer')
    await addMember(handle.db, crm, bayu)
    await handle.db.insert(tasks).values([
      { code: 'TSK-1', projectId: crm, title: 'A', status: 'progress' },
      { code: 'TSK-2', projectId: crm, title: 'B', status: 'progress' },
      { code: 'TSK-3', projectId: crm, title: 'C', status: 'progress' },
      { code: 'TSK-4', projectId: crm, title: 'D' },
    ])
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('shows the default board while nothing is saved, with the cards in each column', async () => {
    const { status, body } = await get(crm, bayu)
    expect(status).toBe(200)
    expect(body.data.saved).toBe(false)
    expect(body.data.columns).toEqual([
      { status: 'open', statusLabel: 'Open', label: 'Open', wip: null, hidden: false, cards: 1, wipState: 'none' },
      { status: 'progress', statusLabel: 'On Progress', label: 'On Progress', wip: null, hidden: false, cards: 3, wipState: 'none' },
      { status: 'pending', statusLabel: 'Pending', label: 'Pending', wip: null, hidden: false, cards: 0, wipState: 'none' },
      { status: 'done', statusLabel: 'Done', label: 'Done', wip: null, hidden: false, cards: 0, wipState: 'none' },
    ])
  })

  it('shows the board to people on the project and Management, nobody else', async () => {
    expect((await get(crm, viewer)).status).toBe(200)
    expect((await get(crm, ardy)).body.error).toEqual({ code: 'forbidden', message: 'Only people on the project see the CRM-P2 board.' })
    expect((await get(crm, 'nobody')).status).toBe(400)
    expect((await get(crypto.randomUUID(), rangga)).status).toBe(404)
  })

  it('lets only a PM of the project change it', async () => {
    const { status, body } = await put(crm, { changedBy: bayu, columns: setup() })
    expect(status).toBe(422)
    expect(body.error.fields).toEqual({ changedBy: 'Only a PM of CRM-P2 can change its board.' })
  })

  it('checks the setup with the panel’s messages', async () => {
    const { body } = await put(crm, {
      changedBy: rangga,
      columns: setup({ 0: { label: '  ' }, 1: { label: 'blocked', wip: 0 }, 3: { label: 'x'.repeat(25), wip: 2.5 } }),
    })
    expect(body.error.fields).toEqual({
      'columns.0.label': 'Give the column a name.',
      'columns.1.wip': 'A whole number from 1 to 99, or null for no limit.',
      'columns.2.label': '“blocked” already has this name.',
      'columns.3.label': 'Keep it to 24 characters.',
      'columns.3.wip': 'A whole number from 1 to 99, or null for no limit.',
    })
    expect((await put(crm, { changedBy: rangga, columns: setup().slice(1) })).body.error.fields).toEqual({ columns: 'List every status once: open, progress, pending, done.' })
    const hidden = setup().map(c => ({ ...c, hidden: true }))
    expect((await put(crm, { changedBy: rangga, columns: hidden })).body.error.fields).toEqual({ columns: 'Keep at least one column on the board.' })
    expect((await put(crm, { changedBy: rangga, columns: [{ status: 'review', label: 'Review', wip: null, hidden: false }] })).status).toBe(400)
  })

  it('saves the setup in order, logs what changed and shows where each column stands', async () => {
    const columns = setup()
    ;[columns[2], columns[3]] = [columns[3], columns[2]]
    const { status, body } = await put(crm, { changedBy: rangga, columns: columns.map(c => (c.status === 'open' ? { ...c, label: ' To Do ' } : c)) })
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ result: 'saved', saved: true })
    expect(body.data.columns.map((c: { label: string; wipState: string }) => [c.label, c.wipState])).toEqual([
      ['To Do', 'none'],
      ['In Progress', 'over'],
      ['Done', 'none'],
      ['Blocked', 'none'],
    ])
    expect(body.data.changes).toEqual([
      'Open renamed to To Do',
      'On Progress renamed to In Progress',
      'In Progress WIP limit none → 2',
      'Pending renamed to Blocked',
      'Blocked hidden',
      'Order: To Do, In Progress, Done, Blocked',
    ])
    const [entry] = await handle.db.select().from(activityLogs).where(eq(activityLogs.entityId, crm))
    expect(entry).toMatchObject({ entityType: 'board', action: 'board', actorId: rangga, summary: `Board columns: ${body.data.changes.join('; ')}` })
    expect((await get(crm, bayu)).body.data.columns.map((c: { status: string }) => c.status)).toEqual(['open', 'progress', 'done', 'pending'])
  })

  it('answers unchanged for the same setup, and takes a reset to the default names', async () => {
    const current = (await get(crm, rangga)).body.data.columns.map(({ status, label, wip, hidden }: Record<string, unknown>) => ({ status, label, wip, hidden }))
    expect((await put(crm, { changedBy: rangga, columns: current })).body.data).toMatchObject({ result: 'unchanged', changes: [] })
    const defaults = [['open', 'Open'], ['progress', 'On Progress'], ['pending', 'Pending'], ['done', 'Done']].map(([status, label]) => ({ status, label, wip: null, hidden: false }))
    const { body } = await put(crm, { changedBy: rangga, columns: defaults })
    expect(body.data.result).toBe('saved')
    expect(await handle.db.select({ label: kanbanColumns.label }).from(kanbanColumns).where(eq(kanbanColumns.projectId, crm)).orderBy(kanbanColumns.orderIndex)).toEqual(
      defaults.map(d => ({ label: d.label })),
    )
  })
})
