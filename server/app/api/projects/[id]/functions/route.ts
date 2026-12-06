import { getDb } from '../../../../../db/client'
import { loadFunctionTree } from '../../../../../domain/functions/functionTree'
import { projectId } from '../../../../../domain/ids'
import { internalError, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/projects/{id}/functions
 * The Function List of a project: modules with their functions and sub-functions, each with
 * rolled-up man-days and progress. 404 when the project does not exist.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = projectId.safeParse((await params).id)
  if (!parsed.success) return notFound('No project with this id.')
  try {
    const tree = await loadFunctionTree(getDb(), parsed.data)
    return tree ? ok(tree) : notFound('No project with this id.')
  } catch (error) {
    return internalError('GET /api/projects/{id}/functions', 'The function list could not be loaded. Try again.', error)
  }
}
