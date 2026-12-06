import { and, eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ganttItems, projects, users } from '../../../../../../../../db/schema'
import { setDependency } from '../../../../../../../../domain/schedule/dependencies'
import { loadGanttTimeline } from '../../../../../../../../domain/schedule/loadSchedule'
import { workCalendar } from '../../../../../../../../domain/schedule/workCalendar'
import { demoDatabase, testDatabaseUrl } from '../../../../../../../../test/database'

const put = async (id: string, itemId: string, body: unknown) => {
  const { PUT } = await import('./route')
  const request = new NextRequest(`http://localhost/api/projects/${id}/schedule/items/${itemId}/dependency`, { method: 'PUT', body: JSON.stringify(body) })
  const response = await PUT(request, { params: Promise.resolve({ id, itemId }) })
  return { status: response.status, body: await response.json() }
}

describe('PUT /api/projects/{id}/schedule/items/{itemId}/dependency: ids', () => {
  it('answers 404 for ids that are not UUIDs', async () => {
    expect((await put('crm', 'go-live', {})).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('PUT /api/projects/{id}/schedule/items/{itemId}/dependency', () => {
  const today = '2026-11-26'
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

  const rowsOn = async () => (await loadGanttTimeline(handle.db, crm, { asOf: today }, { today }))!.data.phases.flatMap(p => p.items)
  const link = (name: string, dependsOn: string | null, type?: 'FS' | 'SS' | 'FF') =>
    setDependency(handle.db, crm, item[name], { changedBy: rangga, dependsOn: dependsOn && item[dependsOn], ...(type ? { type } : {}) }, { today })

  it('refuses a body of the wrong shape with 400', async () => {
    const { status, body } = await put(crm, item['Customer 360 view'], { changedBy: rangga, dependsOn: null, type: 'FS' })
    expect(status).toBe(400)
    expect(body.error.issues).toEqual([{ path: 'type', message: 'Leave out type when the item follows nothing.' }])
  })

  it('answers 422 for a person who is not its PM, the item itself, another schedule’s item or a loop', async () => {
    const id = item['UAT with Sales & Service']
    expect((await put(crm, id, { changedBy: ardy, dependsOn: item['SIT sign-off'] })).body.error.fields).toEqual({ changedBy: 'Only a PM of this project can plan its schedule.' })
    expect((await put(crm, id, { changedBy: rangga, dependsOn: id })).body.error.fields).toEqual({ dependsOn: 'An item cannot follow itself.' })
    expect((await put(crm, id, { changedBy: rangga, dependsOn: crypto.randomUUID() })).body.error.fields).toEqual({ dependsOn: 'This item is not in the project’s schedule.' })
    const loop = await put(crm, id, { changedBy: rangga, dependsOn: item['Go-live'] })
    expect(loop.status).toBe(422)
    expect(loop.body.error.fields.dependsOn).toMatch(/^This link would make a loop: UAT with Sales & Service → Go-live → .+ → UAT with Sales & Service\.$/)
  })

  it('keeps a finished item’s link as history', async () => {
    const { status, body } = await put(crm, item['Requirement workshops'], { changedBy: rangga, dependsOn: null })
    expect(status).toBe(409)
    expect(body.error.code).toBe('item_finished')
  })

  it('saves a broken link and proposes dates that keep it, the same length in work days', async () => {
    const result = await link('Customer 360 view', 'SIT cycle 2 (regression)')
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    const rows = await rowsOn()
    const c360 = rows.find(r => r.name === 'Customer 360 view')!
    const sit2 = rows.find(r => r.name === 'SIT cycle 2 (regression)')!
    const cal = workCalendar()
    expect(result.data).toMatchObject({
      result: 'applied',
      item: { id: item['Customer 360 view'], dependsOn: { id: item['SIT cycle 2 (regression)'], name: 'SIT cycle 2 (regression)', type: 'FS' } },
      conflict: true,
      baseline: 1,
    })
    expect(result.data.proposal!.start).toBe(cal.addWorkDays(sit2.current.end, 1))
    expect(cal.workDaysDiff(result.data.proposal!.start, result.data.proposal!.end)).toBe(cal.workDaysDiff(c360.current.start, c360.current.end))
    expect(c360.dependsOn).toEqual({ id: item['SIT cycle 2 (regression)'], type: 'FS' })

    // The cached critical path is the one worked out on the new links.
    const critical = rows.filter(r => r.critical).map(r => r.id).sort()
    const cached = await handle.db.select({ id: ganttItems.id }).from(ganttItems).where(and(eq(ganttItems.projectId, crm), eq(ganttItems.isCriticalPath, true)))
    expect(cached.map(r => r.id).sort()).toEqual(critical)
    expect(result.data.critical).toBe(critical.length)
  })

  it('a started item gets a proposal only when its finish can keep the link', async () => {
    const ss = await link('SLA timer & escalation', 'UAT with Sales & Service', 'SS')
    expect(ss.kind === 'ok' && ss.data).toMatchObject({ conflict: true, proposal: null })
    const ff = await link('SIT cycle 1', 'Quotation builder', 'FF')
    const quotation = (await rowsOn()).find(r => r.name === 'Quotation builder')!
    expect(ff.kind === 'ok' && ff.data).toMatchObject({ conflict: true, proposal: { start: '2026-11-16', end: quotation.current.end } })
  })

  it('answers unchanged for the same link, and clears a link', async () => {
    expect(await link('SIT cycle 1', 'Quotation builder', 'FF')).toMatchObject({ kind: 'ok', data: { result: 'unchanged' } })
    const { status, body } = await put(crm, item['Customer 360 view'], { changedBy: rangga, dependsOn: null })
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ result: 'applied', item: { dependsOn: null }, conflict: false, proposal: null })
    const [row] = await handle.db.select({ dependsOn: ganttItems.dependsOnId, type: ganttItems.dependencyType }).from(ganttItems).where(eq(ganttItems.id, item['Customer 360 view']))
    expect(row).toEqual({ dependsOn: null, type: null })
  })
})
