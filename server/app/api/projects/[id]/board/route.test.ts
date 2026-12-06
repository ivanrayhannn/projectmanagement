import { and, eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { functions, kanbanColumns, projects, tasks, users } from '../../../../../db/schema'
import { loadBoardCards } from '../../../../../domain/board/cards'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'
import { addMember, addPerson } from '../../../../../test/people'

const board = async (id: string, query: string) => {
  const { GET } = await import('./route')
  const response = await GET(new NextRequest(`http://localhost/api/projects/${id}/board?${query}`), { params: Promise.resolve({ id }) })
  return { status: response.status, body: await response.json() }
}

describe('GET /api/projects/{id}/board: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect((await board('crm', `viewedBy=${crypto.randomUUID()}`)).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('GET /api/projects/{id}/board', () => {
  const today = '2026-12-06'
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  let rangga: string
  let bayu: string
  let vendor: string
  let leads: string
  let quotes: string
  const codes = (lane: { columns: { status: string; cards: { code: string }[] }[] }) => Object.fromEntries(lane.columns.map(c => [c.status, c.cards.map(card => card.code)]))

  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    ;[{ id: crm }] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const person = async (name: string) => (await handle.db.select({ id: users.id }).from(users).where(eq(users.name, name)))[0].id
    ;[rangga, bayu] = [await person('Rangga Aditama'), await person('Bayu Prakoso')]
    vendor = await addPerson(handle.db, 'Vero Vendor', 'vendor')
    await addMember(handle.db, crm, bayu)
    await addMember(handle.db, crm, vendor, 'vendor')
    const fn = async (code: string) => (await handle.db.select({ id: functions.id }).from(functions).where(and(eq(functions.projectId, crm), eq(functions.functionCode, code))))[0].id
    ;[leads, quotes] = [await fn('CRM-LD-01'), await fn('CRM-OP-01')]
    const [story] = await handle.db
      .insert(tasks)
      .values({ code: 'TSK-1', projectId: crm, title: 'Lead form', type: 'Story', status: 'progress', priority: 'Medium', assigneeId: bayu, functionId: leads, dueDate: '2026-12-01', estimateHours: 8 })
      .returning({ id: tasks.id })
    await handle.db.insert(tasks).values([
      { code: 'TSK-2', projectId: crm, title: 'Validate phone', type: 'Sub-task', parentTaskId: story.id, status: 'done', priority: 'Low', assigneeId: bayu, functionId: leads, closedAt: new Date() },
      { code: 'TSK-3', projectId: crm, title: 'Phone lost on save', type: 'Bug', priority: 'Urgent', assigneeId: vendor, functionId: quotes, dueDate: '2026-12-10' },
      { code: 'TSK-4', projectId: crm, title: 'Quote PDF', priority: 'Urgent', functionId: quotes, dueDate: '2026-12-08', status: 'pending', blocker: 'Template from Finance' },
      { code: 'TSK-5', projectId: crm, title: 'Release notes', priority: 'High' },
    ])
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('lays the cards out by column, each with what the card shows', async () => {
    const result = await loadBoardCards(handle.db, crm, { viewedBy: rangga, lanes: 'none' }, { today })
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    const { data } = result
    expect(data).toMatchObject({ lanesBy: 'none', filtered: false, shown: 5, overdue: 1 })
    expect(data.lanes).toHaveLength(1)
    expect(codes(data.lanes[0])).toEqual({ open: ['TSK-3', 'TSK-5'], progress: ['TSK-1'], pending: ['TSK-4'], done: ['TSK-2'] })
    expect(data.lanes[0].columns[1].cards[0]).toEqual({
      id: expect.any(String), code: 'TSK-1', title: 'Lead form', type: 'Story', status: 'progress', priority: 'Medium',
      assignee: { id: bayu, name: 'Bayu Prakoso' },
      function: { id: leads, code: 'CRM-LD-01', name: expect.any(String) },
      module: { id: expect.any(String), name: 'Lead Management' },
      parent: null, subtasks: { done: 1, total: 1 }, blocker: null, estimateHours: 8, storyPoint: null, dueDate: '2026-12-01', overdue: true,
    })
    expect(data.lanes[0].columns[3].cards[0].parent).toEqual({ id: expect.any(String), code: 'TSK-1' })
  })

  it('splits the board into lanes by assignee, module or priority, listing only lanes with cards', async () => {
    const lanes = async (by: string) => (await board(crm, `viewedBy=${rangga}&lanes=${by}`)).body.data.lanes
    const people = await lanes('assignee')
    expect(people.map((l: { label: string }) => l.label)).toEqual(['Bayu Prakoso', 'Vero Vendor', 'Unassigned'])
    expect(codes(people[2])).toEqual({ open: ['TSK-5'], progress: [], pending: ['TSK-4'], done: [] })
    const mods = await lanes('module')
    expect(mods.map((l: { label: string }) => l.label)).toEqual(['Lead Management', 'Opportunity & Quotation', 'No module'])
    expect(mods[0].detail).toMatch(/^CRM-P2 · /)
    expect((await lanes('priority')).map((l: { id: string }) => l.id)).toEqual(['Urgent', 'High', 'Medium', 'Low'])
  })

  it('narrows the cards by assignee and function, while the columns count every card', async () => {
    const { body } = await board(crm, `viewedBy=${rangga}&assignee=${bayu}&function=${leads}`)
    expect(body.data).toMatchObject({ filtered: true, shown: 2 })
    expect(codes(body.data.lanes[0])).toEqual({ open: [], progress: ['TSK-1'], pending: [], done: ['TSK-2'] })
    expect(body.data.columns.find((c: { status: string }) => c.status === 'open').cards).toBe(2)
    const other = await board(crm, `viewedBy=${rangga}&function=${crypto.randomUUID()}`)
    expect(other.status).toBe(422)
    expect(other.body.error.fields).toEqual({ function: 'This function is not in the project.' })
  })

  it('leaves hidden columns out of the lanes', async () => {
    await handle.db.insert(kanbanColumns).values([
      { projectId: crm, status: 'open', label: 'To Do', orderIndex: 0 },
      { projectId: crm, status: 'progress', label: 'Doing', orderIndex: 1, wipLimit: 1 },
      { projectId: crm, status: 'done', label: 'Done', orderIndex: 2, isHidden: true },
      { projectId: crm, status: 'pending', label: 'Blocked', orderIndex: 3 },
    ])
    const { body } = await board(crm, `viewedBy=${rangga}`)
    expect(body.data.lanes[0].columns.map((c: { status: string }) => c.status)).toEqual(['open', 'progress', 'pending'])
    expect(body.data.shown).toBe(4)
    expect(body.data.columns.find((c: { status: string }) => c.status === 'progress')).toMatchObject({ label: 'Doing', cards: 1, wipState: 'at' })
    await handle.db.delete(kanbanColumns).where(eq(kanbanColumns.projectId, crm))
  })

  it('shows a vendor only their cards, and nobody off the project', async () => {
    const { body } = await board(crm, `viewedBy=${vendor}`)
    expect(body.data.lanes[0].columns.flatMap((c: { cards: { code: string }[] }) => c.cards.map(card => card.code))).toEqual(['TSK-3'])
    const [{ id: ardy }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Ardy Saputra'))
    expect((await board(crm, `viewedBy=${ardy}`)).status).toBe(403)
    expect((await board(crm, `viewedBy=${rangga}&lanes=sprint`)).status).toBe(400)
    expect((await board(crm, 'lanes=none')).status).toBe(400)
  })
})
