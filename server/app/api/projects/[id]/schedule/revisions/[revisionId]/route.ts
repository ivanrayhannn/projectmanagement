import { getDb } from '../../../../../../../db/client'
import { projectId } from '../../../../../../../domain/ids'
import { decideRevision, revisionDecisionBody } from '../../../../../../../domain/schedule/revisions'
import { conflict, internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No baseline revision with this id in the project.'

/**
 * PATCH /api/projects/{id}/schedule/revisions/{revisionId}
 * A PM approves or rejects a pending revision. Approving moves the items to their new baseline
 * dates and makes the revision the project's baseline; a rejection needs a note. 409
 * `revision_decided` when it was already decided, `revision_stale` when an item changed since the
 * request; 422 per field when a rule is broken.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; revisionId: string }> }) {
  const ids = await params
  const project = projectId.safeParse(ids.id)
  const revision = projectId.safeParse(ids.revisionId)
  if (!project.success || !revision.success) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = revisionDecisionBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await decideRevision(getDb(), project.data, revision.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'conflict') return conflict(result.code, result.message)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PATCH /api/projects/{id}/schedule/revisions/{revisionId}', 'The decision could not be saved. Nothing was changed. Try again.', error)
  }
}
