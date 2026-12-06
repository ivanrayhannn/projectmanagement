import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { holidays, projects, scheduleRevisions, users } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'

const get = async (id: string, query = '') => {
  const { GET } = await import('./route')
  const response = await GET(new NextRequest(`http://localhost/api/projects/${id}/schedule${query}`), { params: Promise.resolve({ id }) })
  return { status: response.status, body: await response.json() }
}

describe('GET /api/projects/{id}/schedule: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect(await get('crm')).toEqual({ status: 404, body: { error: { code: 'not_found', message: 'No project with this id.' } } })
  })
})

describe.skipIf(!testDatabaseUrl)('GET /api/projects/{id}/schedule', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    ;[{ id: crm }] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers the CRM schedule as the Master Schedule screen shows it on 26 Nov 2026', async () => {
    const { status, body } = await get(crm, '?asOf=2026-11-26')
    expect(status).toBe(200)
    const { data } = body
    expect(data.project).toMatchObject({ id: crm, code: 'CRM-P2' })
    expect(data.asOf).toBe('2026-11-26')
    expect(data.phases.map((p: { name: string }) => p.name)).toEqual(['Requirement', 'Design', 'Development', 'SIT', 'UAT', 'Go-Live', 'Hypercare'])
    // The screen's header and critical path note: 24 items, 8 milestones, 01-Jun-2026 to 26-Feb-2027,
    // 8 late; 8 critical items, the worst 2 work days past its latest finish.
    expect(data.summary).toMatchObject({ items: 24, milestones: 8, late: 8, critical: 8, worstFloat: -2, start: '2026-06-01', end: '2027-02-26' })
    expect(data.baseline).toMatchObject({ version: 1, decidedBy: { name: 'Rangga Aditama' } })
    expect(data.pending).toBeNull()
    expect(data.holidays).toEqual([])
    expect(data.links).toHaveLength(23)
  })

  it('gives each item its baseline, actual or forecast dates, link and Function List row', async () => {
    const { body } = await get(crm, '?asOf=2026-11-26')
    const rows = body.data.phases.flatMap((p: { items: unknown[] }) => p.items)
    const byName = (name: string) => rows.find((r: { name: string }) => r.name === name)
    expect(byName('Requirement workshops')).toMatchObject({
      phase: 'Requirement',
      baseline: { start: '2026-06-01', end: '2026-06-19', version: 1 },
      actual: { start: '2026-06-01', end: '2026-06-23' },
      current: { start: '2026-06-01', end: '2026-06-23', forecast: false },
      variance: 2,
      progress: 100,
      state: 'done',
      dependsOn: { id: byName('Project kick-off').id, type: 'FS' },
    })
    expect(byName('Lead capture')).toMatchObject({ function: { code: 'CRM-LD-01', name: 'Lead capture' }, task: null, current: { forecast: true } })
    expect(byName('BRD sign-off')).toMatchObject({ isMilestone: true, days: 0 })
  })

  it('counts project holidays out of the work days and lists them', async () => {
    const [{ id: pm }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Rangga Aditama'))
    await handle.db.insert(holidays).values([
      { holidayDate: '2026-12-25', name: 'Hari Raya Natal' },
      { holidayDate: '2026-12-28', name: 'Site closed', isNational: false, projectId: crm },
    ])
    await handle.db.insert(scheduleRevisions).values({ projectId: crm, version: 2, reason: 'SIT cycle 2 moves a week', requestedBy: pm })
    try {
      const { body } = await get(crm, '?asOf=2026-11-26')
      expect(body.data.holidays).toEqual([
        { date: '2026-12-25', name: 'Hari Raya Natal', projectOnly: false },
        { date: '2026-12-28', name: 'Site closed', projectOnly: true },
      ])
      const sit2 = body.data.phases.find((p: { name: string }) => p.name === 'SIT').items.find((r: { name: string }) => r.name === 'SIT cycle 2 (regression)')
      // 7 to 24 Dec 2026 is 14 work days; Christmas is after it, so the baseline keeps 14.
      expect(sit2.days).toBe(14)
      expect(body.data.pending).toMatchObject({ version: 2, reason: 'SIT cycle 2 moves a week', requestedBy: { name: 'Rangga Aditama' } })
      expect(body.data.baseline.version).toBe(1)
    } finally {
      await handle.db.delete(holidays)
      await handle.db.delete(scheduleRevisions).where(eq(scheduleRevisions.version, 2))
    }
  })

  it('answers an empty schedule for a project without one', async () => {
    const [other] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'EDI-05'))
    const { status, body } = await get(other.id)
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ baseline: null, pending: null, phases: [], links: [], summary: { items: 0, critical: 0, start: null, end: null } })
  })

  it('answers 400 for a date that is not a date, and 404 for a project that does not exist', async () => {
    expect(await get(crm, '?asOf=26-11-2026')).toMatchObject({ status: 400, body: { error: { code: 'invalid_query', issues: [{ param: 'asOf' }] } } })
    expect((await get('00000000-0000-4000-8000-000000000000')).status).toBe(404)
  })
})
