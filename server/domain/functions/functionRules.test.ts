import { describe, expect, it } from 'vitest'
import { validateFunction } from '../../../src/lib/functionRules.js'
import { parentStatus, validateFunctionChanges, type FunctionPatchBody, type FunctionValues } from './functionRules'

const current: FunctionValues = {
  name: 'Lead capture', code: 'CRM-LD-01', pic: 'pic-id', type: 'Screen', complexity: 'Medium', description: null,
  mandays: 4, status: 'in-progress', progress: 40, doc: null,
}

// The same edit through the screen's validateFunction (form strings) and the server's rules.
function both(body: FunctionPatchBody, { isParent = false, taken = [] as string[] } = {}) {
  const v = { ...current, ...body }
  const form = {
    name: v.name, code: v.code, pic: 'ilham', type: v.type, complexity: v.complexity, description: v.description ?? '',
    mandays: String(v.mandays), status: v.status, progress: String(v.progress),
    docKind: v.doc?.kind ?? '', docName: v.doc?.name ?? '', docVersion: v.doc?.version ?? '',
  }
  const siblings = [{ id: 'self', code: current.code }, ...taken.map((code, i) => ({ id: `other-${i}`, code }))]
  const screen = validateFunction(form, { fn: { id: 'self' }, siblings, isParent }).errors
  const server = validateFunctionChanges(current, body, { isParent, codeTaken: code => taken.includes(code), picExists: true }).errors
  return { screen, server }
}

describe('validateFunctionChanges', () => {
  const cases: [string, FunctionPatchBody][] = [
    ['blank name', { name: '  ' }],
    ['long name', { name: 'x'.repeat(121) }],
    ['blank code', { code: '' }],
    ['bad code', { code: 'crm ld 01' }],
    ['bad type and complexity', { type: 'Widget', complexity: 'Huge' }],
    ['long description', { description: 'x'.repeat(1001) }],
    ['zero man-days', { mandays: 0 }],
    ['too many man-days', { mandays: 300 }],
    ['quarter man-day', { mandays: 1.25 }],
    ['unknown status', { status: 'blocked' }],
    ['fractional progress', { progress: 12.5 }],
    ['done below 100', { status: 'done', progress: 90 }],
    ['not started above 0', { status: 'not-started', progress: 10 }],
    ['100 while in progress', { status: 'in-progress', progress: 100 }],
    ['incomplete document', { doc: { kind: 'BRD', name: ' ', version: 'v1' } }],
    ['valid edit', { name: 'Lead capture form', status: 'in-review', progress: 100, doc: { kind: 'FSD', name: 'FSD.docx', version: '1.2.0' } }],
  ]
  for (const [label, body] of cases) {
    it(`gives the screen's messages: ${label}`, () => {
      const { screen, server } = both(body)
      expect(server).toEqual(screen)
    })
  }

  it('refuses a code used by another function of the project, ignoring case', () => {
    const { screen, server } = both({ code: 'crm-ld-02' }, { taken: ['CRM-LD-02'] })
    expect(server).toEqual(screen)
    expect(server.code).toBe('CRM-LD-02 is already used in this project.')
  })

  it('keeps the function its own code', () => {
    expect(both({ code: 'crm-ld-01' }).server).toEqual({})
  })

  it('stores upper-case codes and trimmed text, with an empty description as null', () => {
    const { changes } = validateFunctionChanges(current, { code: ' crm-ld-09 ', name: ' Lead form ', description: '  ' }, { isParent: false, codeTaken: () => false, picExists: true })
    expect(changes).toMatchObject({ code: 'CRM-LD-09', name: 'Lead form', description: null, mandays: 4, status: 'in-progress', progress: 40 })
  })

  it('refuses man-days, status and progress on a function with sub-functions', () => {
    const { errors } = validateFunctionChanges(current, { mandays: 3, status: 'done', progress: 100 }, { isParent: true, codeTaken: () => false, picExists: true })
    expect(Object.keys(errors)).toEqual(['mandays', 'status', 'progress'])
    const { changes } = validateFunctionChanges(current, { name: 'Lead capture (all channels)' }, { isParent: true, codeTaken: () => false, picExists: true })
    expect(changes).not.toHaveProperty('progress')
  })

  it('refuses a PIC that is not an active user', () => {
    expect(validateFunctionChanges(current, { pic: 'nobody' }, { isParent: false, codeTaken: () => false, picExists: false }).errors).toEqual({ pic: 'Choose a PIC from the team.' })
  })
})

describe('parentStatus', () => {
  it('follows the sub-functions', () => {
    expect(parentStatus(['done', 'done'])).toBe('done')
    expect(parentStatus(['not-started', 'not-started'])).toBe('not-started')
    expect(parentStatus(['in-review', 'done'])).toBe('in-review')
    expect(parentStatus(['done', 'not-started'])).toBe('in-progress')
  })
})
