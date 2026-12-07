import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, projects, schedulePhaseNames, users } from '../../../../../../db/schema'
import { loadGanttTimeline } from '../../../../../../domain/schedule/loadSchedule'
import { demoDatabase, testDatabaseUrl } from '../../../../../../test/database'

const url = (id: string) => `http://localhost/api/projects/${id}/schedule/phases`
const json = async (response: Response) => ({ status: response.status, body: await response.json() })
const get = async (id: string) => {
  const { GET } = await import('./route')
  return json(await GET(new NextRequest(url(id)), { params: Promise.resolve({ id }) }))
}
const put = async (id: string, body: unknown) => {
  const { PUT } = await import('./route')
  return json(await PUT(new NextRequest(url(id), { method: 'PUT', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) }))
}

describe('phase name routes: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect((await get('crm')).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('/api/projects/{id}/schedule/phases', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  let rangga: string
  let ardy: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    ;[{ id: crm }] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const person = async (name: string) => (await handle.db.select({ id: users.id }).from(users).where(eq(users.name, name)))[0].id
    ;[rangga, ardy] = [await person('Rangga Aditama'), await person('Ardy Saputra')]
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('lists the seven phases under their standard names until the project names them', async () => {
    const { status, body } = await get(crm)
    expect(status).toBe(200)
    expect(body.data.phases.map((p: { label: string }) => p.label)).toEqual(['Requirement', 'Design', 'Development', 'SIT', 'UAT', 'Go-Live', 'Hypercare'])
    expect(body.data.phases.every((p: { renamed: boolean }) => !p.renamed)).toBe(true)
  })

  it('lets a PM name phases the project’s way; the schedule shows the names', async () => {
    const { status, body } = await put(crm, { changedBy: rangga, phases: [{ phase: 'Requirement', label: ' UR · User Requirement ' }, { phase: 'Design', label: 'DR · Design Requirement' }] })
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ result: 'saved', changes: ['Requirement renamed to UR · User Requirement', 'Design renamed to DR · Design Requirement'] })
    expect(body.data.phases.slice(0, 3)).toEqual([
      { phase: 'Requirement', label: 'UR · User Requirement', renamed: true },
      { phase: 'Design', label: 'DR · Design Requirement', renamed: true },
      { phase: 'Development', label: 'Development', renamed: false },
    ])
    const timeline = await loadGanttTimeline(handle.db, crm, { asOf: '2026-11-26' }, { today: '2026-11-26' })
    expect(timeline!.data.phases.slice(0, 2).map(p => [p.name, p.label])).toEqual([['Requirement', 'UR · User Requirement'], ['Design', 'DR · Design Requirement']])
    const [entry] = await handle.db.select({ summary: activityLogs.summary, entityType: activityLogs.entityType }).from(activityLogs).where(eq(activityLogs.entityId, crm))
    expect(entry).toEqual({ entityType: 'project', summary: `Phase names: ${body.data.changes.join('; ')}` })
  })

  it('refuses names already used, blank or too long, and people who are not its PM', async () => {
    const { status, body } = await put(crm, {
      changedBy: ardy,
      phases: [{ phase: 'Development', label: 'ur · user requirement' }, { phase: 'SIT', label: '  ' }, { phase: 'UAT', label: 'x'.repeat(41) }],
    })
    expect(status).toBe(422)
    expect(body.error.fields).toEqual({
      changedBy: 'Only a PM of this project can name its phases.',
      'phases.0.label': '“UR · User Requirement” is already the name of Requirement.',
      'phases.1.label': 'Give the phase a name.',
      'phases.2.label': 'Keep it to 40 characters.',
    })
    expect((await put(crm, { changedBy: rangga, phases: [{ phase: 'Build', label: 'PU' }] })).status).toBe(400)
  })

  it('puts a phase back under its standard name, and answers unchanged for the same names', async () => {
    expect((await put(crm, { changedBy: rangga, phases: [{ phase: 'Design', label: 'DR · Design Requirement' }] })).body.data.result).toBe('unchanged')
    const { body } = await put(crm, { changedBy: rangga, phases: [{ phase: 'Design', label: 'Design' }] })
    expect(body.data.changes).toEqual(['DR · Design Requirement renamed to Design'])
    expect(await handle.db.select({ phase: schedulePhaseNames.phase }).from(schedulePhaseNames).where(eq(schedulePhaseNames.projectId, crm))).toEqual([{ phase: 'Requirement' }])
  })
})
