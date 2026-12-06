import { getDb } from '../../../../../db/client'
import { recordId } from '../../../../../domain/ids'
import { descriptionBody, saveDescription } from '../../../../../domain/tasks/description'
import { internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * PUT /api/tasks/{taskId}/description
 * Replaces an issue's description (Markdown subset, up to 5000 characters; empty removes it) and
 * logs it in the activity trail. 422 `changedBy` when the person may not change the issue.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound('No task with this id.')

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = descriptionBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await saveDescription(getDb(), id.data, body.data)
    if (result.kind === 'not_found') return notFound('No task with this id.')
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PUT /api/tasks/{taskId}/description', 'The description could not be saved. Try again.', error)
  }
}
