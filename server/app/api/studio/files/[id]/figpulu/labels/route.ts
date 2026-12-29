import { figpuluRoutes } from '../../../../../../../http/studioFigpulu'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/studio/files/{id}/figpulu/labels: my Figpulu labels on this file, else the owner's
 * ({ data, updatedAt, userId, own }); data null when nobody saved any.
 * PUT /api/studio/files/{id}/figpulu/labels (owner, editor): body is the JSON object to keep (at most
 * 1 MB).
 */
export const { GET, PUT } = figpuluRoutes('labels')
