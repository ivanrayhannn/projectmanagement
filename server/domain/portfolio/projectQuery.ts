import { z } from 'zod'
import { projectCategory, projectStatus } from '../../db/schema'

// Sort keys match the Portfolio Dashboard table (src/pages/portfolio-dashboard), written "key-dir".
export const PROJECT_SORT_KEYS = ['status', 'name', 'progress', 'target', 'overdue'] as const
export type ProjectSortKey = (typeof PROJECT_SORT_KEYS)[number]
export type ProjectSort = { key: ProjectSortKey; dir: 'asc' | 'desc' }

const isoDate = z.iso.date({ message: 'Use a date like 2026-11-26.' })

/**
 * Query of GET /api/portfolio/projects. Every filter is optional and they combine with AND.
 * q: text in the project name, code or PIC name. asOf: the date whose snapshot to read
 * (default today in Asia/Jakarta).
 */
export const projectListQuery = z.object({
  category: z.enum(['all', ...projectCategory.enumValues], { message: 'Use all, after-order, before-order or cr.' }).default('all'),
  status: z.enum(projectStatus.enumValues, { message: 'Use on-track, at-risk, delayed or closed.' }).optional(),
  pic: z.uuid({ message: 'Use the PIC user id.' }).optional(),
  q: z.string().trim().max(80, { message: 'Keep the search under 80 characters.' }).optional().transform(v => v || undefined),
  sort: z
    .string()
    .default('status-asc')
    .transform((value, ctx): ProjectSort => {
      const [key, dir] = value.split('-')
      if ((PROJECT_SORT_KEYS as readonly string[]).includes(key) && (dir === 'asc' || dir === 'desc')) return { key: key as ProjectSortKey, dir }
      ctx.addIssue({ code: 'custom', message: `Use one of ${PROJECT_SORT_KEYS.join(', ')} with -asc or -desc, e.g. progress-desc.` })
      return z.NEVER
    }),
  limit: z.coerce.number({ message: 'Use a whole number.' }).int({ message: 'Use a whole number.' }).min(1).max(100).default(50),
  offset: z.coerce.number({ message: 'Use a whole number.' }).int({ message: 'Use a whole number.' }).min(0).default(0),
  asOf: isoDate.optional(),
})

export type ProjectListQuery = z.infer<typeof projectListQuery>

/** Parses URL search params; repeated params take the first value. */
export function parseProjectListQuery(params: URLSearchParams) {
  const raw: Record<string, string> = {}
  for (const key of params.keys()) if (!(key in raw)) raw[key] = params.get(key) as string
  return projectListQuery.safeParse(raw)
}
