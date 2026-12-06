import { and, eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ganttItems, projectMembers, projects, users } from '../../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../../test/database'

const url = (id: string) => `http://localhost/api/projects/${id}/schedule/revisions`
const json = async (response: Response) => ({ status: response.status, body: await response.json() })

const list = async (id: string) => {
  const { GET } = await import('./route')
  return json(await GET(new NextRequest(url(id)), { params: Promise.resolve({ id }) }))
}
const request = async (id: string, body: unknown) => {
  const { POST } = await import('./route')
  return json(await POST(new NextRequest(url(id), { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) }))
}
const decide = async (id: string, revisionId: string, body: unknown) => {
  const { PATCH } = await import('./[revisionId]/route')
  const req = new NextRequest(`${url(id)}/${revisionId}`, { method: 'PATCH', body: JSON.stringify(body) })
  return json(await PATCH(req, { params: Promise.resolve({ id, revisionId }) }))
}
const schedule = async (id: string) => {
  const { GET } = await import('../route')
  return json(await GET(new NextRequest(`http://localhost/api/projects/${id}/schedule`), { params: Promise.resolve({ id }) }))
}

const REASON = 'Vendor API sandbox arrived three weeks late; Customer 360 moves out.'

describe('baseline revision routes: ids', () => {
  it('answers 404 for ids that are not UUIDs', async () => {
    expect((await list('crm')).status).toBe(404)
    expect((await request('crm', {})).status).toBe(404)
    expect(await decide('crm', 'v2', {})).toEqual({ status: 404, body: { error: { code: 'not_found', message: 'No baseline revision with this id in the project.' } } })
  })
})

describe.skipIf(!testDatabaseUrl)('baseline revisions of the CRM schedule', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  let rangga: string
  let ardy: string
  const item: Record<string, string> = {}
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    ;[{ id: crm }] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    ;[{ id: rangga }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Rangga Aditama'))
    ;[{ id: ardy }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Ardy Saputra'))
    for (const row of await handle.db.select({ id: ganttItems.id, name: ganttItems.name }).from(ganttItems).where(eq(ganttItems.projectId, crm))) item[row.name] = row.id
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  const itemRow = async (name: string) => (await handle.db.select().from(ganttItems).where(eq(ganttItems.id, item[name])))[0]

  it('lists the approved first baseline', async () => {
    const { status, body } = await list(crm)
    expect(status).toBe(200)
    expect(body.data).toHaveLength(1)
    expect(body.data[0]).toMatchObject({ version: 1, status: 'Approved', decidedBy: { id: rangga, name: 'Rangga Aditama' } })
  })

  it('refuses a body of the wrong shape with 400', async () => {
    const { status, body } = await request(crm, { requestedBy: rangga, changes: [] })
    expect(status).toBe(400)
    expect(body.error.code).toBe('invalid_body')
    expect(body.error.issues.map((i: { path: string }) => i.path)).toContain('reason')
  })

  it('answers 422 per field when a rule is broken', async () => {
    const { status, body } = await request(crm, {
      requestedBy: ardy,
      reason: 'Too late',
      changes: [
        { itemId: item['Development complete'], to: { start: '2027-01-08', end: '2027-01-11' } },
        { itemId: crypto.randomUUID(), to: { start: '2027-01-04', end: '2027-01-08' } },
        { itemId: item['Pipeline board'], to: { start: '2026-09-07', end: '2026-10-02' } },
        { itemId: item['Lead capture'], to: { start: '2026-12-11', end: '2026-11-02' } },
      ],
    })
    expect(status).toBe(422)
    expect(body.error.fields).toEqual({
      requestedBy: 'Only people on this project can ask for a baseline change.',
      reason: 'Write at least 15 characters, so the approver knows why the dates move.',
      'changes.0.to': 'A milestone is a single day: use the same start and end.',
      'changes.1.itemId': 'This item is not in the project’s schedule.',
      'changes.2.to': 'The item already has these baseline dates.',
      'changes.3.to': 'The end is before the start.',
    })
    expect((await request(crm, { requestedBy: rangga, reason: REASON, changes: [] })).body.error.fields).toEqual({ changes: 'Pick at least one item to move.' })
  })

  let v2: string
  it('sends a request as Pending v2, with the item names and old dates from the schedule', async () => {
    const { status, body } = await request(crm, {
      requestedBy: rangga,
      reason: `  ${REASON}  `,
      changes: [
        { itemId: item['Customer 360 view'], to: { start: '2026-11-23', end: '2027-01-08' } },
        { itemId: item['Development complete'], to: { start: '2027-01-08', end: '2027-01-08' } },
      ],
    })
    expect(status).toBe(201)
    v2 = body.data.id
    expect(body.data).toMatchObject({
      version: 2,
      status: 'Pending',
      reason: REASON,
      requestedBy: { id: rangga, name: 'Rangga Aditama' },
      decidedBy: null,
      decidedAt: null,
      changes: [
        { itemId: item['Customer 360 view'], name: 'Customer 360 view', from: { start: '2026-11-23', end: '2026-12-31' }, to: { start: '2026-11-23', end: '2027-01-08' } },
        { itemId: item['Development complete'], name: 'Development complete', from: { start: '2026-12-31', end: '2026-12-31' }, to: { start: '2027-01-08', end: '2027-01-08' } },
      ],
    })
    // The schedule keeps baseline v1 and shows the request.
    const { body: gantt } = await schedule(crm)
    expect(gantt.data.baseline.version).toBe(1)
    expect(gantt.data.pending).toMatchObject({ id: v2, version: 2 })
    expect((await itemRow('Customer 360 view')).baselineEnd).toBe('2026-12-31')
  })

  it('takes one waiting request at a time', async () => {
    const { status, body } = await request(crm, { requestedBy: rangga, reason: REASON, changes: [{ itemId: item['Go-live'], to: { start: '2027-02-05', end: '2027-02-05' } }] })
    expect(status).toBe(409)
    expect(body.error).toEqual({ code: 'revision_pending', message: 'Baseline v2 is already waiting for approval. Decide on it first.' })
  })

  it('lets only a PM of the project decide, and a rejection needs a note', async () => {
    await handle.db.insert(projectMembers).values({ projectId: crm, userId: ardy, projectRole: 'dev', allocationPercent: 50 })
    const byDev = await decide(crm, v2, { status: 'Approved', decidedBy: ardy })
    expect(byDev.status).toBe(422)
    expect(byDev.body.error.fields).toEqual({ decidedBy: 'Only a PM of this project can approve or reject a baseline change.' })
    const noNote = await decide(crm, v2, { status: 'Rejected', decidedBy: rangga, note: '  ' })
    expect(noNote.body.error.fields).toEqual({ note: 'Write why the change is rejected; the requester sees it.' })
    expect((await decide(crm, v2, { status: 'Maybe', decidedBy: rangga })).status).toBe(400)
  })

  it('approves v2: the items take the new dates and keep their work days, every item is on v2', async () => {
    const { status, body } = await decide(crm, v2, { status: 'Approved', decidedBy: rangga, note: 'Agreed with the vendor.' })
    expect(status).toBe(200)
    expect(body.data.revision).toMatchObject({ id: v2, status: 'Approved', decidedBy: { id: rangga }, decisionNote: 'Agreed with the vendor.' })
    expect(body.data.baseline).toMatchObject({ version: 2, moved: 2 })

    expect(await itemRow('Customer 360 view')).toMatchObject({ baselineStart: '2026-11-23', baselineEnd: '2027-01-08', durationDays: 29, baselineVersion: 2 })
    expect(await itemRow('Development complete')).toMatchObject({ baselineStart: '2027-01-08', baselineEnd: '2027-01-08', durationDays: 0, baselineVersion: 2 })
    expect(await itemRow('Pipeline board')).toMatchObject({ baselineStart: '2026-09-07', durationDays: null, baselineVersion: 2 })

    // The cached critical path is the one the Gantt works out today.
    const { body: gantt } = await schedule(crm)
    expect(gantt.data.baseline.version).toBe(2)
    expect(gantt.data.pending).toBeNull()
    const critical = gantt.data.phases.flatMap((p: { items: { id: string; critical: boolean }[] }) => p.items).filter((r: { critical: boolean }) => r.critical).map((r: { id: string }) => r.id)
    const cached = await handle.db.select({ id: ganttItems.id }).from(ganttItems).where(and(eq(ganttItems.projectId, crm), eq(ganttItems.isCriticalPath, true)))
    expect(cached.map(r => r.id).sort()).toEqual([...critical].sort())
    expect(body.data.baseline.critical).toBe(critical.length)
  })

  it('refuses to decide a revision twice', async () => {
    const { status, body } = await decide(crm, v2, { status: 'Rejected', decidedBy: rangga, note: 'Changed my mind.' })
    expect(status).toBe(409)
    expect(body.error).toEqual({ code: 'revision_decided', message: 'Baseline v2 was already approved.' })
  })

  it('rejects v3 and leaves the baseline as it was', async () => {
    const sent = await request(crm, { requestedBy: ardy, reason: 'UAT users are on leave in the first January week.', changes: [{ itemId: item['UAT with Sales & Service'], to: { start: '2027-01-11', end: '2027-01-27' } }] })
    expect(sent.status).toBe(201)
    const { status, body } = await decide(crm, sent.body.data.id, { status: 'Rejected', decidedBy: rangga, note: 'Plan UAT with the backup users instead.' })
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ revision: { version: 3, status: 'Rejected', requestedBy: { id: ardy } }, baseline: null })
    expect(await itemRow('UAT with Sales & Service')).toMatchObject({ baselineStart: '2027-01-04', baselineEnd: '2027-01-20', baselineVersion: 2 })
    expect((await list(crm)).body.data.map((r: { version: number; status: string }) => `v${r.version} ${r.status}`)).toEqual(['v3 Rejected', 'v2 Approved', 'v1 Approved'])
  })

  it('refuses to approve a request whose items moved since, and saves nothing', async () => {
    const sent = await request(crm, { requestedBy: rangga, reason: 'Go-live window moves to the next release train.', changes: [{ itemId: item['Go-live'], to: { start: '2027-02-05', end: '2027-02-05' } }] })
    await handle.db.update(ganttItems).set({ baselineStart: '2027-02-01', baselineEnd: '2027-02-01' }).where(eq(ganttItems.id, item['Go-live']))
    const { status, body } = await decide(crm, sent.body.data.id, { status: 'Approved', decidedBy: rangga })
    expect(status).toBe(409)
    expect(body.error.code).toBe('revision_stale')
    expect((await list(crm)).body.data[0]).toMatchObject({ version: 4, status: 'Pending' })
    // It can still be rejected, so a new request can be sent.
    expect((await decide(crm, sent.body.data.id, { status: 'Rejected', decidedBy: rangga, note: 'Ask again on the current dates.' })).status).toBe(200)
  })

  it('answers 404 for a revision of another project', async () => {
    const [other] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'HRM-02'))
    const [v1] = (await list(crm)).body.data.slice(-1)
    expect((await decide(other.id, v1.id, { status: 'Approved', decidedBy: rangga })).status).toBe(404)
    expect((await request(crypto.randomUUID(), { requestedBy: rangga, reason: REASON, changes: [] })).status).toBe(404)
  })
})
