import { z } from 'zod'
import { projectCategory, projectStatus } from '../../db/schema'

// Sort keys match the Portfolio Dashboard table (src/pages/portfolio-dashboard), written "key-dir".
export const PROJECT_SORT_KEYS = ['status', 'name', 'progress', 'target', 'overdue'] as const
export type ProjectSortKey = (typeof PROJECT_SORT_KEYS)[number]
export type ProjectSort = { key: ProjectSortKey; dir: 'asc' | 'desc' }

const isoDate = z.iso.date({ message: 'Use a date like 2026-11-26.' })

/**
 * Which projects a portfolio view covers. Every filter is optional and they combine with AND.
 * q: text in the project name, code or PIC name. asOf: the date whose snapshot to read
 * (default today in Asia/Jakarta). Shared by the project list and the KPI cards, so both
 * always describe the same projects.
 */
export const portfolioFilters = z.object({
  category: z.enum(['all', ...projectCategory.enumValues], { message: 'Use all, after-order, before-order or cr.' }).default('all'),
  status: z.enum(projectStatus.enumValues, { message: 'Use on-track, at-risk, delayed or closed.' }).optional(),
  pic: z.uuid({ message: 'Use the PIC user id.' }).optional(),
  q: z.string().trim().max(80, { message: 'Keep the search under 80 characters.' }).optional().transform(v => v || undefined),
  asOf: isoDate.optional(),
})

export type PortfolioFilters = z.infer<typeof portfolioFilters>

/** Query of GET /api/portfolio/projects: the filters plus sort and paging. */
export const projectListQuery = portfolioFilters.extend({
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
})

export type ProjectListQuery = z.infer<typeof projectListQuery>

/** URL search params as a plain object; repeated params take the first value. */
export function searchParamsObject(params: URLSearchParams) {
  const raw: Record<string, string> = {}
  for (const key of params.keys()) if (!(key in raw)) raw[key] = params.get(key) as string
  return raw
}

export const parseProjectListQuery = (params: URLSearchParams) => projectListQuery.safeParse(searchParamsObject(params))

export const parsePortfolioFilters = (params: URLSearchParams) => portfolioFilters.safeParse(searchParamsObject(params))
