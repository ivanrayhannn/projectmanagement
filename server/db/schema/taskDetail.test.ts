import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { activityLogs, attachments, comments, projects, taskAcceptanceCriteria, taskLinks, tasks, users } from './index'

// The database keeps the Issue / Task Detail records consistent: checklist, links, discussion,
// files and the append-only activity log.
describe.skipIf(!testDatabaseUrl)('task detail schema (acceptance criteria, links, comments, attachments, activity logs)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let db: typeof handle.db
  let projectA: string
  let projectB: string
  let pm: string
  let dev: string

  // Postgres error code of a failed statement: 23503 foreign key, 23505 unique, 23514 check, 23001 restrict.
  async function failure(promise: Promise<unknown>) {
    try {
      await promise
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string; constraint?: string } }
      return { code: e.cause?.code ?? e.code, constraint: e.cause?.constraint }
    }
    throw new Error('Expected the statement to fail')
  }

  let n = 0
  const addTask = (projectId: string, extra: Partial<typeof tasks.$inferInsert> = {}) =>
    db.insert(tasks).values({ code: `TSK-${(n += 1)}`, projectId, title: 'Lead capture form', ...extra }).returning().then(r => r[0])

  beforeAll(async () => {
    handle = await demoDatabase()
    db = handle.db
    const list = await db.select({ id: projects.id }).from(projects).orderBy(projects.code).limit(2)
    ;[projectA, projectB] = list.map(p => p.id)
    ;[pm, dev] = (await db.select({ id: users.id }).from(users).orderBy(users.name).limit(2)).map(u => u.id)
  })
  beforeEach(async () => {
    await db.execute(sql`truncate table activity_logs, tasks cascade`)
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('stores an issue’s checklist, link, comment with mentions, file and activity', async () => {
    const story = await addTask(projectA, { type: 'Story' })
    const bug = await addTask(projectA, { type: 'Bug', priority: 'Urgent', title: 'Lead form loses the phone number' })
    const [met] = await db.insert(taskAcceptanceCriteria).values({ taskId: story.id, text: 'A lead is saved with its source', isMet: true, metBy: dev, metAt: new Date() }).returning()
    const [open] = await db.insert(taskAcceptanceCriteria).values({ taskId: story.id, text: 'Duplicates are flagged', orderIndex: 1 }).returning()
    const [link] = await db.insert(taskLinks).values({ sourceTaskId: bug.id, targetTaskId: story.id, linkType: 'blocks', createdBy: dev }).returning()
    const [comment] = await db.insert(comments).values({ taskId: story.id, authorId: dev, body: '@Rangga the source list is ready', mentions: [pm] }).returning()
    const [file] = await db.insert(attachments).values({ projectId: projectA, taskId: story.id, fileName: 'lead-form.png', fileUrl: 'projects/a/lead-form.png', fileSize: 48213, mimeType: 'image/png', uploadedBy: dev }).returning()
    const [entry] = await db.insert(activityLogs).values({ projectId: projectA, entityType: 'task', entityId: story.id, action: 'status', summary: 'Status Open → In progress', actorId: dev, before: { status: 'open' }, after: { status: 'progress' } }).returning()

    expect(met).toMatchObject({ isMet: true, metBy: dev })
    expect(open).toMatchObject({ isMet: false, metBy: null, metAt: null, orderIndex: 1 })
    expect(link).toMatchObject({ linkType: 'blocks', sourceTaskId: bug.id })
    expect(comment.mentions).toEqual([pm])
    expect(file).toMatchObject({ fileSize: 48213, taskId: story.id })
    expect(entry).toMatchObject({ entityType: 'task', action: 'status', before: { status: 'open' } })
  })

  it('records who met a criterion and when, only while it is met', async () => {
    const story = await addTask(projectA)
    expect(await failure(db.insert(taskAcceptanceCriteria).values({ taskId: story.id, text: 'Saved', isMet: true }))).toEqual({ code: '23514', constraint: 'task_acceptance_criteria_met' })
    expect(await failure(db.insert(taskAcceptanceCriteria).values({ taskId: story.id, text: 'Saved', metBy: dev, metAt: new Date() }))).toMatchObject({ constraint: 'task_acceptance_criteria_met' })
    expect(await failure(db.insert(taskAcceptanceCriteria).values({ taskId: story.id, text: '  ' }))).toMatchObject({ constraint: 'task_acceptance_criteria_text_present' })
  })

  it('links a pair of issues once, whatever the type or direction, and never an issue to itself', async () => {
    const a = await addTask(projectA)
    const b = await addTask(projectB)
    await db.insert(taskLinks).values({ sourceTaskId: a.id, targetTaskId: b.id, linkType: 'relates' })
    expect(await failure(db.insert(taskLinks).values({ sourceTaskId: b.id, targetTaskId: a.id, linkType: 'duplicates' }))).toEqual({ code: '23505', constraint: 'task_links_pair_uq' })
    expect(await failure(db.insert(taskLinks).values({ sourceTaskId: a.id, targetTaskId: a.id, linkType: 'blocks' }))).toEqual({ code: '23514', constraint: 'task_links_not_self' })
  })

  it('keeps comments with a body and a list of mentions', async () => {
    const task = await addTask(projectA)
    expect(await failure(db.insert(comments).values({ taskId: task.id, authorId: dev, body: ' ' }))).toMatchObject({ constraint: 'comments_body_present' })
    expect(await failure(db.execute(sql`insert into comments (task_id, author_id, body, mentions) values (${task.id}, ${dev}, 'Hi', '{}'::jsonb)`))).toMatchObject({ constraint: 'comments_mentions_array' })
    expect((await db.insert(comments).values({ taskId: task.id, authorId: dev, body: 'No mention' }).returning())[0].mentions).toEqual([])
  })

  it('attaches a file to an issue of its own project or to the project itself', async () => {
    const other = await addTask(projectB)
    const file = { projectId: projectA, fileName: 'FSD Lead v1.2.docx', fileUrl: 'projects/a/fsd.docx', fileSize: 1024, uploadedBy: pm }
    expect(await failure(db.insert(attachments).values({ ...file, taskId: other.id }))).toEqual({ code: '23503', constraint: 'attachments_task_fk' })
    expect((await db.insert(attachments).values(file).returning())[0].taskId).toBeNull()
    expect(await failure(db.insert(attachments).values({ ...file, fileSize: -1 }))).toMatchObject({ constraint: 'attachments_file_size' })
  })

  it('removes an issue’s checklist, links, comments and files with it', async () => {
    const task = await addTask(projectA)
    const other = await addTask(projectA)
    await db.insert(taskAcceptanceCriteria).values({ taskId: task.id, text: 'Saved' })
    await db.insert(taskLinks).values({ sourceTaskId: other.id, targetTaskId: task.id, linkType: 'relates' })
    await db.insert(comments).values({ taskId: task.id, authorId: dev, body: 'Done?' })
    await db.insert(attachments).values({ projectId: projectA, taskId: task.id, fileName: 'a.png', fileUrl: 'a.png', fileSize: 1, uploadedBy: dev })
    await db.delete(tasks).where(eq(tasks.id, task.id))
    const counts = await db.execute<{ n: number }>(sql`select (select count(*) from task_acceptance_criteria) + (select count(*) from task_links) + (select count(*) from comments) + (select count(*) from attachments) as n`)
    expect(Number(counts.rows[0].n)).toBe(0)
  })

  it('never changes an activity entry, and names its action plainly', async () => {
    const task = await addTask(projectA)
    const [entry] = await db.insert(activityLogs).values({ projectId: projectA, entityType: 'task', entityId: task.id, action: 'comment', summary: 'Commented', actorId: dev }).returning()
    expect(await failure(db.update(activityLogs).set({ summary: 'Edited' }).where(eq(activityLogs.id, entry.id)))).toMatchObject({ code: '23001' })
    expect(await failure(db.insert(activityLogs).values({ projectId: projectA, entityType: 'task', entityId: task.id, action: 'Status Changed', summary: 'x' }))).toMatchObject({ constraint: 'activity_logs_action_format' })
  })
})
