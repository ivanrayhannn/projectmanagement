import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { boardPreferences, projects, tasks, users } from '../../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../../test/database'
import { addMember } from '../../../../../../test/people'

const url = (id: string) => `http://localhost/api/projects/${id}/board/preferences`
const json = async (response: Response) => ({ status: response.status, body: await response.json() })
const get = async (id: string, viewedBy: string) => {
  const { GET } = await import('./route')
  return json(await GET(new NextRequest(`${url(id)}?viewedBy=${viewedBy}`), { params: Promise.resolve({ id }) }))
}
const put = async (id: string, body: unknown) => {
  const { PUT } = await import('./route')
  return json(await PUT(new NextRequest(url(id), { method: 'PUT', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) }))
}
const board = async (id: string, query: string) => {
  const { GET } = await import('../route')
  return json(await GET(new NextRequest(`http://localhost/api/projects/${id}/board?${query}`), { params: Promise.resolve({ id }) }))
}

describe('board preference routes: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect((await get('crm', crypto.randomUUID())).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('/api/projects/{id}/board/preferences', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  let rangga: string
  let bayu: string
  let ardy: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    ;[{ id: crm }] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const person = async (name: string) => (await handle.db.select({ id: users.id }).from(users).where(eq(users.name, name)))[0].id
    ;[rangga, bayu, ardy] = [await person('Rangga Aditama'), await person('Bayu Prakoso'), await person('Ardy Saputra')]
    await addMember(handle.db, crm, bayu)
    await handle.db.insert(tasks).values([
      { code: 'TSK-1', projectId: crm, title: 'A', assigneeId: bayu, priority: 'High' },
      { code: 'TSK-2', projectId: crm, title: 'B', priority: 'Low' },
    ])
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('starts with no swimlanes and nothing folded', async () => {
    expect((await get(crm, bayu)).body).toEqual({ data: { swimlane: 'none', collapsed: [], saved: false } })
  })

  it('saves each person’s own view, and the board opens with it', async () => {
    const { status, body } = await put(crm, { changedBy: bayu, swimlane: 'assignee', collapsed: ['none', 'none'] })
    expect(status).toBe(200)
    expect(body.data).toEqual({ swimlane: 'assignee', collapsed: ['none'], saved: true })
    expect((await get(crm, bayu)).body.data.swimlane).toBe('assignee')
    expect((await get(crm, rangga)).body.data.saved).toBe(false)

    const mine = (await board(crm, `viewedBy=${bayu}`)).body.data
    expect(mine.lanesBy).toBe('assignee')
    expect(mine.lanes.map((l: { label: string; collapsed: boolean }) => [l.label, l.collapsed])).toEqual([
      ['Bayu Prakoso', false],
      ['Unassigned', true],
    ])
    // Another grouping asked for in the URL wins, and folds nothing it was not saved with.
    const byPriority = (await board(crm, `viewedBy=${bayu}&lanes=priority`)).body.data
    expect(byPriority.lanes.map((l: { id: string; collapsed: boolean }) => [l.id, l.collapsed])).toEqual([['High', false], ['Low', false]])
    expect((await board(crm, `viewedBy=${rangga}`)).body.data.lanesBy).toBe('none')
  })

  it('replaces the view, folding nothing unless told', async () => {
    expect((await put(crm, { changedBy: bayu, swimlane: 'priority' })).body.data).toEqual({ swimlane: 'priority', collapsed: [], saved: true })
    expect(await handle.db.select({ swimlane: boardPreferences.swimlane }).from(boardPreferences).where(eq(boardPreferences.userId, bayu))).toEqual([{ swimlane: 'priority' }])
  })

  it('refuses folded lanes without swimlanes, other groupings, and people off the project', async () => {
    const folded = await put(crm, { changedBy: bayu, swimlane: 'none', collapsed: ['High'] })
    expect(folded.status).toBe(400)
    expect(folded.body.error.issues).toEqual([{ path: 'collapsed', message: 'Fold lanes only when the board has swimlanes.' }])
    expect((await put(crm, { changedBy: bayu, swimlane: 'sprint' })).status).toBe(400)
    expect((await put(crm, { changedBy: ardy, swimlane: 'module' })).body.error.fields).toEqual({ changedBy: 'Only people on the project see the CRM-P2 board.' })
    expect((await get(crm, ardy)).status).toBe(403)
    expect((await put(crypto.randomUUID(), { changedBy: bayu, swimlane: 'module' })).status).toBe(404)
  })

  it('keeps one view per person and project, and nothing folded without swimlanes', async () => {
    const failure = async (promise: Promise<unknown>) => promise.then(() => null, (e: { cause?: { constraint?: string } }) => e.cause?.constraint)
    expect(await failure(handle.db.insert(boardPreferences).values({ userId: bayu, projectId: crm }))).toBe('board_preferences_person_uq')
    expect(await failure(handle.db.insert(boardPreferences).values({ userId: rangga, projectId: crm, collapsedLanes: ['High'] }))).toBe('board_preferences_nothing_folded_without_lanes')
  })
})
