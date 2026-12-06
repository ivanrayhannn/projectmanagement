import { getDb } from '../../../../../../db/client'
import { functionPatchBody } from '../../../../../../domain/functions/functionRules'
import { updateFunction } from '../../../../../../domain/functions/updateFunction'
import { projectId } from '../../../../../../domain/ids'
import { internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No function with this id in the project.'

/**
 * PATCH /api/projects/{id}/functions/{functionId}
 * Edits a function's details: name, code, pic, type, complexity, description, doc, and for a
 * function without sub-functions also mandays, status and progress. Fields left out keep their
 * values. 422 with a message per field when a rule is broken; 404 for an unknown function.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; functionId: string }> }) {
  const ids = await params
  const project = projectId.safeParse(ids.id)
  const fn = projectId.safeParse(ids.functionId)
  if (!project.success || !fn.success) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = functionPatchBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await updateFunction(getDb(), project.data, fn.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PATCH /api/projects/{id}/functions/{functionId}', 'The function could not be saved. Try again.', error)
  }
}
