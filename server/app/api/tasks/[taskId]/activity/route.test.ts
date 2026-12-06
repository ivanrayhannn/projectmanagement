import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, projects, tasks, users } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'

let reader = ''
const history = async (taskId: string, query = '', as = reader) => {
  const { GET } = await import('./route')
  const url = new URL(`http://localhost/api/tasks/${taskId}/activity${query}`)
  if (as) url.searchParams.set('viewedBy', as)
  const response = await GET(new NextRequest(url), { params: Promise.resolve({ taskId }) })
  return { status: response.status, body: await response.json() }
}

describe('GET /api/tasks/{taskId}/activity: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect((await history('TSK-212')).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('GET /api/tasks/{taskId}/activity', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  let issue: string
  let rangga: string
  let bayu: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    ;[{ id: crm }] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    ;[{ id: rangga }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Rangga Aditama'))
    ;[{ id: bayu }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Bayu Prakoso'))
    reader = rangga
    ;[{ id: issue }] = await handle.db.insert(tasks).values({ code: 'TSK-900', projectId: crm, title: 'Lead form' }).returning({ id: tasks.id })
    // Times in UTC: 23:30 UTC on 1 Dec is 06:30 WIB on 2 Dec.
    const entry = (action: string, summary: string, actorId: string | null, at: string) => ({ projectId: crm, entityType: 'task' as const, entityId: issue, action, summary, actorId, createdAt: new Date(at) })
    await handle.db.insert(activityLogs).values([
      entry('description', 'Description added', rangga, '2026-12-01T02:00:00Z'),
      entry('criteria', 'Criterion added: Form saves the lead', rangga, '2026-12-01T03:00:00Z'),
      entry('status', 'Status Open → On Progress', bayu, '2026-12-01T23:30:00Z'),
      entry('comment', 'Commented', bayu, '2026-12-02T04:15:00Z'),
      entry('attachment', 'Attached lead-form.png', rangga, '2026-12-02T05:00:00Z'),
      entry('refused', 'Done refused: 1 criterion is not met', bayu, '2026-12-03T08:00:00Z'),
      entry('status', 'Status On Progress → Pending (waiting for: Sales sign-off)', null, '2026-12-03T09:00:00Z'),
    ])
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers 404 for an unknown task and 400 for a query it does not take', async () => {
    expect((await history(crypto.randomUUID())).status).toBe(404)
    const { status, body } = await history(issue, '?kind=work-log&limit=0')
    expect(status).toBe(400)
    expect(body.error.issues.map((i: { param: string }) => i.param).sort()).toEqual(['kind', 'limit'])
  })

  it('answers 403 to a person who may not see the issue', async () => {
    const { status, body } = await history(issue, '', bayu)
    expect(status).toBe(403)
    expect(body.error).toEqual({ code: 'forbidden', message: 'Only people on the project see its issues; TSK-900 is not shared with Bayu Prakoso.' })
    expect((await history(issue, '', '')).status).toBe(400)
  })

  it('lists the changes newest first, grouped by day in WIB, with who and when', async () => {
    const { status, body } = await history(issue)
    expect(status).toBe(200)
    const { data } = body
    expect(data.task).toEqual({ id: issue, code: 'TSK-900' })
    expect(data.total).toBe(7)
    expect(data.next).toBeNull()
    expect(data.days.map((d: { date: string; entries: unknown[] }) => [d.date, d.entries.length])).toEqual([
      ['2026-12-03', 2],
      ['2026-12-02', 3],
      ['2026-12-01', 2],
    ])
    const [pending, refused] = data.days[0].entries
    expect(pending).toMatchObject({ kind: 'status', by: null, time: '16:00', at: '2026-12-03T09:00:00.000Z' })
    expect(refused).toMatchObject({ kind: 'refused', text: 'Done refused: 1 criterion is not met', by: { id: bayu, name: 'Bayu Prakoso' }, time: '15:00' })
    expect(data.days[1].entries.at(-1)).toMatchObject({ text: 'Status Open → On Progress', date: '2026-12-02', time: '06:30' })
  })

  it('lists every group and person the issue has, each counted under the other filter', async () => {
    const all = (await history(issue)).body.data
    expect(all.groups).toEqual([
      { id: 'status', label: 'Status', count: 3 },
      { id: 'fields', label: 'Fields and description', count: 1 },
      { id: 'criteria', label: 'Acceptance criteria', count: 1 },
      { id: 'files', label: 'Files', count: 1 },
      { id: 'comments', label: 'Comments', count: 1 },
    ])
    expect(all.people).toEqual([
      { id: bayu, name: 'Bayu Prakoso', count: 3 },
      { id: rangga, name: 'Rangga Aditama', count: 3 },
    ])

    const { data } = (await history(issue, `?kind=status&person=${bayu}`)).body
    expect(data.total).toBe(2)
    expect(data.days.flatMap((d: { entries: { kind: string }[] }) => d.entries.map(e => e.kind))).toEqual(['refused', 'status'])
    expect(data.groups.find((g: { id: string }) => g.id === 'fields').count).toBe(0)
    expect(data.people).toEqual([
      { id: bayu, name: 'Bayu Prakoso', count: 2 },
      { id: rangga, name: 'Rangga Aditama', count: 0 },
    ])
  })

  it('pages older entries after the last one shown', async () => {
    const first = (await history(issue, '?limit=3')).body.data
    expect(first.days.flatMap((d: { entries: unknown[] }) => d.entries)).toHaveLength(3)
    expect(first.next).toBe(first.days.at(-1).entries.at(-1).id)
    const second = (await history(issue, `?limit=3&before=${first.next}`)).body.data
    const third = (await history(issue, `?limit=3&before=${second.next}`)).body.data
    expect(third.next).toBeNull()
    const texts = [first, second, third].flatMap(p => p.days.flatMap((d: { entries: { text: string }[] }) => d.entries.map(e => e.text)))
    expect(texts).toHaveLength(7)
    expect(texts.at(-1)).toBe('Description added')
    expect(new Set(texts).size).toBe(7)

    const other = await history(issue, `?before=${crypto.randomUUID()}`)
    expect(other.status).toBe(422)
    expect(other.body.error.fields).toEqual({ before: 'This entry is not in the issue’s history.' })
  })

  it('shows a change made through the task endpoints as it happens', async () => {
    const { PUT } = await import('../description/route')
    const put = await PUT(
      new NextRequest(`http://localhost/api/tasks/${issue}/description`, { method: 'PUT', body: JSON.stringify({ changedBy: rangga, description: 'Capture leads from the web form.' }) }),
      { params: Promise.resolve({ taskId: issue }) },
    )
    expect(put.status).toBe(200)
    const { data } = (await history(issue, '?limit=1')).body
    expect(data.total).toBe(8)
    expect(data.days[0].entries[0]).toMatchObject({ kind: 'description', text: 'Description added', by: { id: rangga }, after: { description: 'Capture leads from the web form.' } })
  })
})
