import { NextResponse } from 'next/server'
import { getDb } from '../../../../../db/client'
import { bulkUpdateBody, bulkUpdateFunctions } from '../../../../../domain/functions/bulkUpdate'
import { loadFunctionTree } from '../../../../../domain/functions/functionTree'
import { projectId } from '../../../../../domain/ids'
import { internalError, invalidBody, notFound, ok } from '../../../../../http/responses'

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

/**
 * PATCH /api/projects/{id}/functions
 * Bulk edit: sets pic, type, complexity, status and/or progress on the functions in `ids`, each
 * checked with the single-edit rules. All or nothing: 422 lists every function that cannot take
 * the values. With ?dryRun=true nothing is saved; the answer shows each change and the rolled-up
 * progress before and after, for the review step.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = projectId.safeParse((await params).id)
  if (!parsed.success) return notFound('No project with this id.')
  const dryRun = ['true', '1'].includes(new URL(request.url).searchParams.get('dryRun') ?? '')

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = bulkUpdateBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await bulkUpdateFunctions(getDb(), parsed.data, body.data.ids, body.data.set, { dryRun })
    if (result.kind === 'not_found') {
      if (!result.missing) return notFound('No project with this id.')
      return NextResponse.json({ error: { code: 'not_found', message: 'Some functions are not in this project.', missing: result.missing } }, { status: 404 })
    }
    if (result.kind === 'invalid') {
      const failing = result.rows.filter(r => r.errors.length)
      return NextResponse.json(
        {
          error: {
            code: 'invalid_rows',
            message: `${failing.length} of ${result.rows.length} functions can’t take these values. Nothing was saved.`,
            rows: failing.map(({ id, code, name, errors }) => ({ id, code, name, errors })),
          },
        },
        { status: 422 },
      )
    }
    const { kind: _kind, ...data } = result
    return ok({ data })
  } catch (error) {
    return internalError('PATCH /api/projects/{id}/functions', 'The functions could not be saved. Nothing was changed. Try again.', error)
  }
}
