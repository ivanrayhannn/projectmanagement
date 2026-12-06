import { describe, expect, it } from 'vitest'
import { parseProjectListQuery } from './projectQuery'

const parse = (query: string) => parseProjectListQuery(new URLSearchParams(query))

describe('project list query', () => {
  it('defaults to every category, status order, 50 per page', () => {
    const result = parse('')
    expect(result.success && result.data).toEqual({ category: 'all', sort: { key: 'status', dir: 'asc' }, limit: 50, offset: 0 })
  })

  it('reads filters, sort and paging', () => {
    const result = parse('category=cr&status=at-risk&q=%20core%20&sort=progress-desc&limit=10&offset=20&asOf=2026-11-19')
    expect(result.success && result.data).toMatchObject({ category: 'cr', status: 'at-risk', q: 'core', sort: { key: 'progress', dir: 'desc' }, limit: 10, offset: 20, asOf: '2026-11-19' })
  })

  it('treats a blank search as no search', () => {
    const result = parse('q=%20%20')
    expect(result.success && result.data.q).toBeUndefined()
  })

  it('names every invalid parameter', () => {
    const result = parse('category=pipeline&status=done&pic=rangga&sort=budget-asc&limit=500&offset=-1&asOf=26-11-2026')
    expect(result.success).toBe(false)
    const params = result.error!.issues.map(i => i.path[0])
    expect(params).toEqual(expect.arrayContaining(['category', 'status', 'pic', 'sort', 'limit', 'offset', 'asOf']))
  })

  it('rejects a search longer than 80 characters', () => {
    expect(parse('q=' + 'x'.repeat(81)).success).toBe(false)
  })
})
