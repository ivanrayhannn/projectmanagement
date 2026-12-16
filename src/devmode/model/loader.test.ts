import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { zipSync, strToU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { applyEdits, EMPTY_EDITS, withDeleted, withNodePatch } from './edits'
import {
  absoluteBounds,
  absoluteTransform,
  computeAbsoluteBounds,
  pageOf,
  parseFigcraft,
  resolveBoundVariables,
  resolveVariable,
} from './loader'
import type { FigDocument } from './types'

const SAMPLE = fileURLToPath(new URL('../../../design/figcraft/dashboard-mobil/dashboard-mobil.figcraft', import.meta.url))

function makeDoc(): FigDocument {
  return {
    format: 'figcraft',
    version: 1,
    name: 'test',
    pages: [1],
    styles: [],
    comments: [],
    variables: {
      collections: [{ id: 'C:1', name: 'Theme', modes: [{ id: 'C:1/light', name: 'Light' }, { id: 'C:1/dark', name: 'Dark' }] }],
      variables: [
        { id: 'V:1', name: 'color/bg', collection: 'C:1', resolvedType: 'string', values: { 'C:1/light': { type: 'string', value: 'white' }, 'C:1/dark': { type: 'string', value: 'black' } } },
        { id: 'V:2', name: 'alias/bg', collection: 'C:1', resolvedType: 'string', values: { 'C:1/light': { type: 'alias', value: 'V:1' } } },
      ],
    },
    nodes: {
      '1': { id: 1, name: 'Page', type: 'page', children: [2], width: 0, height: 0 },
      '2': { id: 2, name: 'Frame', type: 'frame', parent: 1, children: [3], width: 400, height: 300, transform: [1, 0, 0, 1, 100, 50] },
      '3': { id: 3, name: 'Group', type: 'frame', parent: 2, children: [4], width: 200, height: 100, transform: [1, 0, 0, 1, 20, 30] },
      '4': { id: 4, name: 'Label', type: 'text', parent: 3, width: 50, height: 20, transform: [1, 0, 0, 1, 5, 6], characters: 'x', bound: { characters: 'V:2' } },
    },
  }
}

describe('parseFigcraft', () => {
  it('reads the sample archive', () => {
    const bytes = new Uint8Array(readFileSync(SAMPLE))
    const f = parseFigcraft(bytes, 'dashboard-mobil.figcraft')
    expect(f.document.name).toBe('dashboard-mobil')
    expect(f.document.pages.length).toBe(3)
    expect(Object.keys(f.document.nodes).length).toBeGreaterThan(700)
    expect(f.thumbnail?.length).toBeGreaterThan(0)
    expect(f.key).toMatch(/^dashboard-mobil#[0-9a-f]{8}$/)
  })

  it('accepts a zip built in memory and a bare document.json', () => {
    const json = JSON.stringify(makeDoc())
    const zipped = parseFigcraft(zipSync({ 'document.json': strToU8(json) }), 'a.figcraft')
    const bare = parseFigcraft(strToU8(json), 'a.json')
    expect(zipped.document.nodes['4'].name).toBe('Label')
    expect(bare.key).toBe(zipped.key)
  })

  it('rejects archives without document.json', () => {
    expect(() => parseFigcraft(zipSync({ 'x.txt': strToU8('hi') }))).toThrow(/document.json/)
  })
})

describe('absolute bounds', () => {
  it('composes parent-relative transforms', () => {
    const doc = makeDoc()
    expect(absoluteBounds(doc, 4)).toEqual({ x: 125, y: 86, width: 50, height: 20 })
    expect(absoluteTransform(doc, 2)).toEqual([1, 0, 0, 1, 100, 50])
    expect(absoluteBounds(doc, 1)).toBeNull()
  })

  it('handles scaled parents', () => {
    const doc = makeDoc()
    doc.nodes['3'].transform = [2, 0, 0, 2, 20, 30]
    expect(absoluteBounds(doc, 4)).toEqual({ x: 130, y: 92, width: 100, height: 40 })
  })

  it('computeAbsoluteBounds matches absoluteBounds for every node', () => {
    const doc = makeDoc()
    const all = computeAbsoluteBounds(doc, 1)
    for (const id of [2, 3, 4]) expect(all.get(id)).toEqual(absoluteBounds(doc, id))
  })

  it('matches the reference engine on the sample (Input No Order at 304,252)', () => {
    const { document } = parseFigcraft(new Uint8Array(readFileSync(SAMPLE)))
    expect(absoluteBounds(document, 772)).toEqual({ x: 304, y: 252, width: 252, height: 40 })
    expect(absoluteBounds(document, 222)).toEqual({ x: 1540, y: 1100, width: 1440, height: 900 })
    expect(pageOf(document, 772)).toBe(1)
  })
})

describe('variables', () => {
  it('resolves default mode, explicit mode and aliases', () => {
    const doc = makeDoc()
    expect(resolveVariable(doc, 'V:1')?.value).toBe('white')
    expect(resolveVariable(doc, 'V:1', 'C:1/dark')?.value).toBe('black')
    expect(resolveVariable(doc, 'V:1')?.modeName).toBe('Light')
    expect(resolveVariable(doc, 'V:2')?.value).toBe('white')
    expect(resolveVariable(doc, 'missing')).toBeUndefined()
  })

  it('resolves bound properties of a node in the sample', () => {
    const { document } = parseFigcraft(new Uint8Array(readFileSync(SAMPLE)))
    const r = resolveBoundVariables(document, document.nodes['29'])
    expect(r.characters.variable.name).toBe('Field/No. Order')
    expect(r.characters.value).toBe('No. Order')
    expect(r.characters.collectionName).toBe('Label field')
  })
})

describe('applyEdits', () => {
  it('leaves the original untouched and shares unchanged nodes', () => {
    const doc = makeDoc()
    const before = JSON.stringify(doc)
    const out = applyEdits(doc, withNodePatch(EMPTY_EDITS, 4, { characters: 'y' }))
    expect(out.nodes['4'].characters).toBe('y')
    expect(JSON.stringify(doc)).toBe(before)
    expect(out.nodes['3']).not.toBe(doc.nodes['3']) // ancestors get new objects
    expect(out.nodes['1']).not.toBe(doc.nodes['1'])
    expect(applyEdits(doc, EMPTY_EDITS)).toBe(doc)
  })

  it('deletes subtrees and unlinks them from the parent', () => {
    const doc = makeDoc()
    const out = applyEdits(doc, withDeleted(EMPTY_EDITS, [3]))
    expect(out.nodes['3']).toBeUndefined()
    expect(out.nodes['4']).toBeUndefined()
    expect(out.nodes['2'].children).toEqual([])
    expect(doc.nodes['2'].children).toEqual([3])
  })
})
