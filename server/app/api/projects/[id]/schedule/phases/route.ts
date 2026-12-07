import { getDb } from '../../../../../../db/client'
import { projectId } from '../../../../../../domain/ids'
import { listPhaseNames, phaseNamesBody, renamePhases } from '../../../../../../domain/schedule/phaseNames'
import { internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No project with this id.'

/**
 * GET /api/projects/{id}/schedule/phases
 * The project's names for its seven schedule phases, in order: `{ phase, label, renamed }`.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = projectId.safeParse((await params).id)
  if (!id.success) return notFound(NOT_FOUND)
  try {
    const result = await listPhaseNames(getDb(), id.data)
    return result ? ok(result) : notFound(NOT_FOUND)
  } catch (error) {
    return internalError('GET /api/projects/{id}/schedule/phases', 'The phase names could not be loaded. Try again.', error)
  }
}

/**
 * PUT /api/projects/{id}/schedule/phases
 * Names phases the project's way: `{ changedBy, phases: [{ phase, label }] }`; a phase left out keeps
 * its name, and its standard name puts it back. Only a PM of the project. Names are up to 40
 * characters and unique in the project, ignoring case (422 on `phases.{i}.label`). Logged.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = projectId.safeParse((await params).id)
  if (!id.success) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = phaseNamesBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await renamePhases(getDb(), id.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PUT /api/projects/{id}/schedule/phases', 'The phase names could not be saved. Try again.', error)
  }
}
