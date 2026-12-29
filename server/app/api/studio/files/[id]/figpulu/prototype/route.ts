import { figpuluRoutes } from '../../../../../../../http/studioFigpulu'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/studio/files/{id}/figpulu/prototype: my Figpulu prototype on this file, else the owner's
 * ({ data, updatedAt, userId, own }); data null when nobody saved any.
 * PUT /api/studio/files/{id}/figpulu/prototype (owner, editor): body is the JSON object to keep (at most
 * 1 MB; Figpulu format { "v": 2, ... }).
 */
export const { GET, PUT } = figpuluRoutes('prototype')
