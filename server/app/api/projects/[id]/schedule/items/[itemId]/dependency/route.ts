import { getDb } from '../../../../../../../../db/client'
import { projectId } from '../../../../../../../../domain/ids'
import { dependencyBody, setDependency } from '../../../../../../../../domain/schedule/dependencies'
import { conflict, internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No schedule item with this id in the project.'

/**
 * PUT /api/projects/{id}/schedule/items/{itemId}/dependency
 * Sets the item a schedule item follows and how (`type` FS, SS or FF; FS when left out), or clears
 * it with `dependsOn: null`. A PM of the project only; no baseline revision is needed, since
 * links hold no dates. The answer says whether the link is broken on the current dates and
 * proposes dates that keep it. 422 for itself, another project's item or a loop; 409
 * `item_finished` for a finished item.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  const ids = await params
  const project = projectId.safeParse(ids.id)
  const item = projectId.safeParse(ids.itemId)
  if (!project.success || !item.success) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = dependencyBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await setDependency(getDb(), project.data, item.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    if (result.kind === 'conflict') return conflict(result.code, result.message)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PUT /api/projects/{id}/schedule/items/{itemId}/dependency', 'The link could not be saved. Nothing was changed. Try again.', error)
  }
}
