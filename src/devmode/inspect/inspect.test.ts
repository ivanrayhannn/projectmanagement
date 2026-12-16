import { describe, expect, it } from 'vitest'
import { computeAbsoluteBounds } from '../model/loader'
import type { FigDocument } from '../model/types'
import { autoLayoutFrameFor, autoLayoutInputFor, autoLayoutSpacing } from './autolayout'
import { formatNumber, measureBetween } from './measure'

const R = (x: number, y: number, width: number, height: number) => ({ x, y, width, height })

describe('measureBetween', () => {
  it('measures the horizontal gap between side-by-side rects', () => {
    const m = measureBetween(R(0, 0, 100, 50), R(130, 10, 40, 20))
    expect(m.relation).toBe('separate')
    expect(m.lines).toHaveLength(1)
    expect(m.lines[0]).toMatchObject({ axis: 'h', x1: 100, x2: 130, value: 30 })
    // Line runs through the shared vertical range (10..30), no guide needed.
    expect(m.lines[0].y1).toBe(20)
    expect(m.guides).toHaveLength(0)
  })

  it('measures the vertical gap, also when b is above a', () => {
    const m = measureBetween(R(0, 100, 50, 50), R(10, 20, 20, 30.5))
    expect(m.lines).toEqual([{ axis: 'v', x1: 20, y1: 50.5, x2: 20, y2: 100, value: 49.5 }])
  })

  it('adds dashed guides when the rects are not aligned on the other axis', () => {
    const m = measureBetween(R(0, 0, 100, 40), R(150, 100, 50, 50))
    expect(m.relation).toBe('separate')
    const h = m.lines.find((l) => l.axis === 'h')!
    const v = m.lines.find((l) => l.axis === 'v')!
    expect(h).toMatchObject({ x1: 100, x2: 150, y1: 20, value: 50 })
    expect(v).toMatchObject({ y1: 40, y2: 100, x1: 50, value: 60 })
    expect(m.guides).toContainEqual({ x1: 150, y1: 100, x2: 150, y2: 20 })
    expect(m.guides).toContainEqual({ x1: 150, y1: 100, x2: 50, y2: 100 })
  })

  it('measures four sides when one rect is nested in the other', () => {
    const inner = R(20, 10, 60, 30)
    const outer = R(0, 0, 200, 100)
    for (const m of [measureBetween(inner, outer), measureBetween(outer, inner)]) {
      expect(m.relation).toBe('nested')
      const vals = Object.fromEntries(m.lines.map((l) => [`${l.axis}${l.axis === 'h' ? l.x1 : l.y1}`, l.value]))
      expect(vals).toEqual({ v0: 10, h80: 120, v40: 60, h0: 20 })
    }
  })

  it('drops zero-length sides when nested rects share an edge', () => {
    const m = measureBetween(R(0, 0, 50, 100), R(0, 0, 200, 100))
    expect(m.lines).toHaveLength(1)
    expect(m.lines[0]).toMatchObject({ axis: 'h', x1: 50, x2: 200, value: 150 })
  })

  it('measures matching edges for a partial overlap', () => {
    const m = measureBetween(R(0, 0, 100, 100), R(60, 40, 100, 100))
    expect(m.relation).toBe('overlap')
    const h = m.lines.filter((l) => l.axis === 'h').map((l) => [l.x1, l.x2, l.value])
    const v = m.lines.filter((l) => l.axis === 'v').map((l) => [l.y1, l.y2, l.value])
    expect(h).toEqual([[0, 60, 60], [100, 160, 60]])
    expect(v).toEqual([[0, 40, 40], [100, 140, 40]])
    // Lines run through the middle of the overlapping region.
    expect(m.lines.find((l) => l.axis === 'h')!.y1).toBe(70)
    expect(m.lines.find((l) => l.axis === 'v')!.x1).toBe(80)
  })

  it('returns nothing for identical rects and formats numbers with at most 2 decimals', () => {
    expect(measureBetween(R(1, 1, 5, 5), R(1, 1, 5, 5)).lines).toEqual([])
    expect(formatNumber(12)).toBe('12')
    expect(formatNumber(12.345)).toBe('12.35')
    expect(formatNumber(0.1 + 0.2)).toBe('0.3')
  })
})

describe('autoLayoutSpacing', () => {
  it('horizontal frame with 3 children', () => {
    const s = autoLayoutSpacing({
      frame: R(0, 0, 300, 60),
      mode: 'horizontal',
      padding: [10, 20, 10, 20],
      children: [R(150, 10, 50, 40), R(20, 10, 50, 40), R(80, 10, 60, 40)], // unsorted on purpose
    })
    expect(s.padding.map((p) => [p.side, p.value])).toEqual([['top', 10], ['right', 20], ['bottom', 10], ['left', 20]])
    expect(s.padding.find((p) => p.side === 'right')!.rect).toEqual(R(280, 10, 20, 40))
    expect(s.gaps.map((g) => g.rect)).toEqual([R(70, 10, 10, 40), R(140, 10, 10, 40)])
    expect(s.gaps.map((g) => g.value)).toEqual([10, 10])
  })

  it('vertical frame', () => {
    const s = autoLayoutSpacing({
      frame: R(100, 100, 200, 200),
      mode: 'vertical',
      padding: [16, 16, 16, 16],
      children: [R(116, 116, 168, 40), R(116, 168, 100, 50)],
    })
    expect(s.gaps).toEqual([{ kind: 'gap', rect: R(116, 156, 168, 12), value: 12 }])
    expect(s.padding.find((p) => p.side === 'bottom')!.rect).toEqual(R(100, 284, 200, 16))
  })

  it('asymmetric padding skips zero sides', () => {
    const s = autoLayoutSpacing({ frame: R(0, 0, 116, 40), mode: 'horizontal', padding: [0, 16, 4, 12], children: [R(12, 0, 88, 36)] })
    expect(s.padding.map((p) => p.side)).toEqual(['right', 'bottom', 'left'])
    expect(s.padding.find((p) => p.side === 'left')!.rect).toEqual(R(0, 0, 12, 36))
    expect(s.padding.find((p) => p.side === 'right')!.rect).toEqual(R(100, 0, 16, 36))
    expect(s.gaps).toEqual([])
  })
})

describe('autoLayoutFrameFor', () => {
  const doc: FigDocument = {
    format: 'figcraft', version: 1, name: 'd', pages: [1], styles: [], comments: [],
    variables: { collections: [], variables: [] },
    nodes: {
      '1': { id: 1, name: 'Page', type: 'page', children: [2], width: 0, height: 0 },
      '2': {
        id: 2, name: 'Row', type: 'frame', parent: 1, children: [3, 4, 5], width: 200, height: 40, transform: [1, 0, 0, 1, 10, 10],
        layout: { mode: 'horizontal', wrap: false, gap: 8, padding: [4, 8, 4, 8], main_align: 'start', cross_align: 'center' },
      },
      '3': { id: 3, name: 'A', type: 'rectangle', parent: 2, width: 30, height: 32, transform: [1, 0, 0, 1, 8, 4] },
      '4': { id: 4, name: 'B', type: 'rectangle', parent: 2, width: 30, height: 32, transform: [1, 0, 0, 1, 46, 4] },
      '5': { id: 5, name: 'Badge', type: 'rectangle', parent: 2, width: 10, height: 10, transform: [1, 0, 0, 1, 190, 0], child_layout: { sizing_h: 'fixed', sizing_v: 'fixed', absolute: true } },
    },
  }

  it('resolves the frame for the frame itself and for its children, and skips absolute children', () => {
    expect(autoLayoutFrameFor(doc, 2)?.id).toBe(2)
    expect(autoLayoutFrameFor(doc, 3)?.id).toBe(2)
    expect(autoLayoutFrameFor(doc, 1)).toBeUndefined()
    const bounds = computeAbsoluteBounds(doc, 1)
    const input = autoLayoutInputFor(doc, autoLayoutFrameFor(doc, 4)!, (id) => bounds.get(id))!
    expect(input.children).toHaveLength(2)
    const s = autoLayoutSpacing(input)
    expect(s.gaps).toEqual([{ kind: 'gap', rect: R(48, 14, 8, 32), value: 8 }])
    expect(s.padding).toHaveLength(4)
  })
})
