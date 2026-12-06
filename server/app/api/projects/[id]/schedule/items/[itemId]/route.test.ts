import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ganttItems, projects, users } from '../../../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../../../test/database'

const patch = async (id: string, itemId: string, body: unknown) => {
  const { PATCH } = await import('./route')
  const request = new NextRequest(`http://localhost/api/projects/${id}/schedule/items/${itemId}`, { method: 'PATCH', body: JSON.stringify(body) })
  const response = await PATCH(request, { params: Promise.resolve({ id, itemId }) })
  return { status: response.status, body: await response.json() }
}

describe('PATCH /api/projects/{id}/schedule/items/{itemId}: ids', () => {
  it('answers 404 for ids that are not UUIDs', async () => {
    expect(await patch('crm', 'go-live', {})).toEqual({ status: 404, body: { error: { code: 'not_found', message: 'No schedule item with this id in the project.' } } })
  })
})

describe.skipIf(!testDatabaseUrl)('PATCH /api/projects/{id}/schedule/items/{itemId}', () => {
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

  const baselineOf = async (id: string) => {
    const [row] = await handle.db.select({ start: ganttItems.baselineStart, end: ganttItems.baselineEnd, version: ganttItems.baselineVersion }).from(ganttItems).where(eq(ganttItems.id, id))
    return row
  }

  describe('on a schedule with an approved baseline', () => {
    it('keeps finished items as history', async () => {
      const { status, body } = await patch(crm, item['Requirement workshops'], { changedBy: rangga, start: '2026-06-01', end: '2026-06-26' })
      expect(status).toBe(409)
      expect(body.error).toEqual({ code: 'item_finished', message: 'Requirement workshops is finished; its dates are history and do not move.' })
    })

    it('answers 422 for dates the bar cannot take', async () => {
      const started = await patch(crm, item['Quotation builder'], { changedBy: rangga, start: '2026-10-26', end: '2027-01-08' })
      expect(started.status).toBe(422)
      expect(started.body.error.fields).toEqual({ start: 'Quotation builder started on 2026-10-21; only its finish can change.' })
      expect((await patch(crm, item['Go-live'], { changedBy: rangga, start: '2027-02-05', end: '2027-02-08' })).body.error.fields).toEqual({
        end: 'A milestone is a single day: use the same start and end.',
      })
      expect((await patch(crm, item['UAT with Sales & Service'], { changedBy: rangga, start: '2027-01-20', end: '2027-01-04' })).body.error.fields).toEqual({
        end: 'The end is before the start.',
      })
      expect((await patch(crm, item['Go-live'], { changedBy: rangga, start: '05-02-2027', end: '2027-02-05' })).status).toBe(400)
    })

    it('saves nothing for the baseline dates themselves', async () => {
      const { status, body } = await patch(crm, item['Go-live'], { changedBy: rangga, start: '2027-01-29', end: '2027-01-29' })
      expect(status).toBe(200)
      expect(body.data).toEqual({ result: 'unchanged', item: { id: item['Go-live'], name: 'Go-live', baseline: { start: '2027-01-29', end: '2027-01-29', version: 1 } } })
    })

    it('without a reason, answers what a baseline change request would send and changes nothing', async () => {
      const { status, body } = await patch(crm, item['Quotation builder'], { changedBy: rangga, start: '2026-10-21', end: '2027-01-08' })
      expect(status).toBe(409)
      expect(body.error).toMatchObject({
        code: 'revision_required',
        baseline: 1,
        change: { itemId: item['Quotation builder'], name: 'Quotation builder', from: { start: '2026-10-19', end: '2026-12-18' }, to: { start: '2026-10-21', end: '2027-01-08' } },
      })
      expect(await baselineOf(item['Quotation builder'])).toEqual({ start: '2026-10-19', end: '2026-12-18', version: 1 })
    })

    it('checks the request like the baseline revision endpoint does', async () => {
      const { status, body } = await patch(crm, item['Quotation builder'], { changedBy: ardy, start: '2026-10-21', end: '2027-01-08', reason: 'Late' })
      expect(status).toBe(422)
      expect(body.error.fields).toEqual({
        changedBy: 'Only people on this project can ask for a baseline change.',
        reason: 'Write at least 15 characters, so the approver knows why the dates move.',
      })
    })

    it('with a reason, sends the change for approval and keeps the baseline until then', async () => {
      const reason = 'Quotation templates wait for the pricing rules from Finance.'
      const { status, body } = await patch(crm, item['Quotation builder'], { changedBy: rangga, start: '2026-10-21', end: '2027-01-08', reason })
      expect(status).toBe(202)
      expect(body.data.result).toBe('requested')
      expect(body.data.revision).toMatchObject({
        version: 2,
        status: 'Pending',
        reason,
        requestedBy: { id: rangga },
        changes: [{ itemId: item['Quotation builder'], from: { start: '2026-10-19', end: '2026-12-18' }, to: { start: '2026-10-21', end: '2027-01-08' } }],
      })
      expect(await baselineOf(item['Quotation builder'])).toEqual({ start: '2026-10-19', end: '2026-12-18', version: 1 })
    })

    it('moves no bar while a request waits', async () => {
      const { status, body } = await patch(crm, item['Go-live'], { changedBy: rangga, start: '2027-02-05', end: '2027-02-05', reason: 'Go-live moves with the release train.' })
      expect(status).toBe(409)
      expect(body.error.code).toBe('revision_pending')
    })
  })

  describe('on a draft schedule', () => {
    let hrm: string
    let pic: string
    let build: string
    beforeAll(async () => {
      ;[{ id: hrm, picId: pic }] = await handle.db.select({ id: projects.id, picId: projects.picId }).from(projects).where(eq(projects.code, 'HRM-02'))
      ;[{ id: build }] = await handle.db
        .insert(ganttItems)
        .values({ projectId: hrm, phase: 'Development', name: 'Payroll engine', orderIndex: 1, baselineStart: '2027-01-04', baselineEnd: '2027-01-29' })
        .returning({ id: ganttItems.id })
      await handle.db
        .insert(ganttItems)
        .values({ projectId: hrm, phase: 'Development', name: 'Payroll ready', orderIndex: 2, isMilestone: true, baselineStart: '2027-01-29', baselineEnd: '2027-01-29', dependsOnId: build, dependencyType: 'FS' })
    })

    it('lets only a PM of the project plan it', async () => {
      const { status, body } = await patch(hrm, build, { changedBy: ardy, start: '2027-01-04', end: '2027-02-05' })
      expect(status).toBe(422)
      expect(body.error.fields).toEqual({ changedBy: 'Only a PM of this project can plan its schedule.' })
    })

    it('takes the new dates at once and refreshes the critical path', async () => {
      const { status, body } = await patch(hrm, build, { changedBy: pic, start: '2027-01-04', end: '2027-02-05' })
      expect(status).toBe(200)
      expect(body.data).toMatchObject({ result: 'applied', item: { id: build, baseline: { start: '2027-01-04', end: '2027-02-05', version: null } } })
      expect(await baselineOf(build)).toEqual({ start: '2027-01-04', end: '2027-02-05', version: null })
      const cached = await handle.db.select({ critical: ganttItems.isCriticalPath }).from(ganttItems).where(eq(ganttItems.projectId, hrm))
      expect(cached.filter(r => r.critical)).toHaveLength(body.data.critical)
    })
  })
})
