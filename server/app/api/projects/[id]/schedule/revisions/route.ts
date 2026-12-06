import { getDb } from '../../../../../../db/client'
import { projectId } from '../../../../../../domain/ids'
import { listRevisions, requestRevision, revisionRequestBody } from '../../../../../../domain/schedule/revisions'
import { conflict, created, internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/projects/{id}/schedule/revisions
 * The project's baseline revisions, newest first, each with the items it moves and who asked and
 * decided. 404 when the project does not exist.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = projectId.safeParse((await params).id)
  if (!parsed.success) return notFound('No project with this id.')
  try {
    const result = await listRevisions(getDb(), parsed.data)
    return result ? ok(result) : notFound('No project with this id.')
  } catch (error) {
    return internalError('GET /api/projects/{id}/schedule/revisions', 'The baseline revisions could not be loaded. Try again.', error)
  }
}

/**
 * POST /api/projects/{id}/schedule/revisions
 * Asks for a new baseline: who asks, why, and the new dates of the items that move. It waits as
 * Pending for a PM (201). 409 `revision_pending` while another request waits; 422 per field when a
 * rule is broken.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = projectId.safeParse((await params).id)
  if (!parsed.success) return notFound('No project with this id.')

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = revisionRequestBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await requestRevision(getDb(), parsed.data, body.data)
    if (result.kind === 'not_found') return notFound('No project with this id.')
    if (result.kind === 'conflict') return conflict(result.code, result.message)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return created({ data: result.data })
  } catch (error) {
    return internalError('POST /api/projects/{id}/schedule/revisions', 'The baseline change request could not be sent. Try again.', error)
  }
}
