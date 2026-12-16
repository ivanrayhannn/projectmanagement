import { describe, expect, it } from 'vitest'
import { applyEdits, withDeleted, withNodePatch, EMPTY_EDITS } from '../model/edits'
import type { FigDocument, FigNode } from '../model/types'
import { changeSwatch, diffFrame, formatChangeValue, sameValue } from './diff'
import { takeSnapshot } from './model'

function doc(): FigDocument {
  const nodes: Record<string, FigNode> = {
    '1': { id: 1, name: 'Page', type: 'page', children: [2], width: 0, height: 0 },
    '2': { id: 2, name: 'Frame', type: 'frame', parent: 1, children: [3, 6], width: 400, height: 300, transform: [1, 0, 0, 1, 100, 50] },
    '3': {
      id: 3, name: 'Card', type: 'frame', parent: 2, children: [4, 5], width: 200, height: 100, transform: [1, 0, 0, 1, 10, 10],
      layout: { mode: 'vertical', wrap: false, gap: 8, padding: [12, 12, 12, 12], main_align: 'start', cross_align: 'start' },
    },
    '4': { id: 4, name: 'Box', type: 'rectangle', parent: 3, width: 10, height: 10, transform: [1, 0, 0, 1, 12, 12], fills: [{ type: 'solid', color: { r: 1, g: 0, b: 0, a: 1 } }] },
    '5': {
      id: 5, name: 'Title', type: 'text', parent: 3, width: 40, height: 17, transform: [1, 0, 0, 1, 12, 30], characters: 'Hi',
      style: { font_family: 'Inter', font_style: 'Regular', font_size: 14, line_height: { unit: 'auto' }, letter_spacing: { unit: 'pixels', value: 0 }, decoration: 'none', case: 'original', fills: null, link: null },
    },
    '6': { id: 6, name: 'Icon', type: 'group', parent: 2, children: [7], width: 24, height: 24, transform: [1, 0, 0, 1, 300, 20] },
    '7': { id: 7, name: 'Path', type: 'vector', parent: 6, width: 24, height: 24 },
  }
  return { format: 'figcraft', version: 1, name: 'd', pages: [1], styles: [], comments: [], variables: { collections: [], variables: [] }, nodes }
}

const snap = () => takeSnapshot(2, doc())!
const edit = (patches: [number, Partial<FigNode>][], deleted: number[] = []) => {
  let e = EMPTY_EDITS
  for (const [id, p] of patches) e = withNodePatch(e, id, p)
  if (deleted.length) e = withDeleted(e, deleted)
  return applyEdits(doc(), e)
}

describe('diffFrame', () => {
  it('reports no change for an identical frame', () => {
    const d = diffFrame(snap(), doc())
    expect(d.changed).toBe(false)
    expect(d.elements).toEqual([])
    expect(d.frameShift).toEqual({ dx: 0, dy: 0 })
  })

  it('detects position and size changes', () => {
    const d = diffFrame(snap(), edit([[4, { transform: [1, 0, 0, 1, 40, 12], width: 32 }]]))
    expect(d.changed).toBe(true)
    expect(d.elements).toHaveLength(1)
    const el = d.elements[0]
    expect(el).toMatchObject({ nodeId: 4, name: 'Box', kind: 'modified' })
    expect(el.changes.map((c) => [c.path, c.label, c.before, c.after])).toEqual([
      ['transform.x', 'Posisi X', 12, 40],
      ['width', 'Lebar', 10, 32],
    ])
    expect(el.snapshotBounds).toEqual({ x: 122, y: 72, width: 10, height: 10 })
    expect(formatChangeValue('px', 12)).toBe('12px')
  })

  it('detects a fill colour change and formats it', () => {
    const d = diffFrame(snap(), edit([[4, { fills: [{ type: 'solid', color: { r: 0, g: 0.5, b: 1, a: 1 } }] }]]))
    const c = d.elements[0].changes
    expect(c).toHaveLength(1)
    expect(c[0].path).toBe('fills[0].color')
    expect(c[0].label).toBe('Fill')
    expect(formatChangeValue(c[0].type, c[0].before)).toBe('#FF0000')
    expect(formatChangeValue(c[0].type, c[0].after)).toBe('#0080FF')
    expect(formatChangeValue(c[0].type, c[0].after, 'rgb')).toBe('rgb(0, 128, 255)')
    expect(changeSwatch(c[0].type, c[0].after)).toEqual({ r: 0, g: 0.5, b: 1, a: 1 })
  })

  it('detects text and auto layout changes', () => {
    const d = diffFrame(snap(), edit([[5, { characters: 'Halo dunia' }], [3, { layout: { ...doc().nodes['3'].layout!, gap: 16 } }]]))
    expect(d.elements.map((e) => e.nodeId)).toEqual([3, 5])
    expect(d.elements[0].changes.map((c) => [c.path, c.label])).toEqual([['layout.gap', 'Gap']])
    const t = d.elements[1].changes[0]
    expect([t.path, t.label, t.before, t.after]).toEqual(['characters', 'Teks', 'Hi', 'Halo dunia'])
    expect(formatChangeValue(t.type, t.after)).toBe('“Halo dunia”')
  })

  it('reports added and removed subtrees once, at their top node', () => {
    const base = doc()
    const removed = applyEdits(base, withDeleted(EMPTY_EDITS, [6]))
    const d = diffFrame(snap(), removed)
    expect(d.elements).toHaveLength(1)
    expect(d.elements[0]).toMatchObject({ nodeId: 6, kind: 'removed', name: 'Icon', descendants: 1 })
    expect(d.elements[0].snapshotBounds).toEqual({ x: 400, y: 70, width: 24, height: 24 })

    const added: FigDocument = JSON.parse(JSON.stringify(base))
    added.nodes['8'] = { id: 8, name: 'Badge', type: 'frame', parent: 3, children: [9], width: 20, height: 20 }
    added.nodes['9'] = { id: 9, name: 'Dot', type: 'ellipse', parent: 8, width: 4, height: 4 }
    added.nodes['3'].children = [4, 5, 8]
    const a = diffFrame(snap(), added)
    expect(a.elements.map((e) => [e.nodeId, e.kind, e.descendants])).toEqual([[8, 'added', 1]])
    expect(a.counts).toEqual({ added: 1, removed: 0, modified: 0 })
  })

  it('ignores float noise below 0.01 and treats defaults as equal', () => {
    const d = diffFrame(snap(), edit([
      [4, { transform: [1, 0, 0, 1, 12.004, 11.996], width: 10.009, fills: [{ type: 'solid', color: { r: 0.999, g: 0.001, b: 0, a: 1 } }] }],
      [5, { visible: true, opacity: 1 }],
    ]))
    expect(d.changed).toBe(false)
    expect(sameValue(null, undefined)).toBe(true)
    expect(sameValue([1, 2], [1, 2.02])).toBe(false)
  })

  it('tracks frame movement and child order', () => {
    const d = diffFrame(snap(), edit([[2, { transform: [1, 0, 0, 1, 150, 50] }]]))
    expect(d.frameShift).toEqual({ dx: 50, dy: 0 })
    expect(d.elements.map((e) => e.nodeId)).toEqual([2])

    const reordered: FigDocument = JSON.parse(JSON.stringify(doc()))
    reordered.nodes['3'].children = [5, 4]
    const r = diffFrame(snap(), reordered)
    expect(r.elements[0].changes.map((c) => [c.path, c.after])).toEqual([['children', ['Title', 'Box']]])
  })

  it('formats common value types', () => {
    expect(formatChangeValue('padding', [12, 16, 12, 16])).toBe('12px 16px')
    expect(formatChangeValue('radius', [8, 8, 8, 8])).toBe('8px')
    expect(formatChangeValue('percent', 0.5)).toBe('50%')
    expect(formatChangeValue('bool', false)).toBe('Tidak')
    expect(formatChangeValue('enum', 'horizontal')).toBe('Horizontal')
    expect(formatChangeValue('effect', { type: 'dropShadow', offset: [0, 4], radius: 8, spread: 0, color: { r: 0, g: 0, b: 0, a: 0.25 } })).toBe('Drop shadow 0px 4px 8px 0px #00000040')
    expect(formatChangeValue('paint', null)).toBe('—')
  })
})
