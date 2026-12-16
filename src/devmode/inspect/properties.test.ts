import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { getNode, parseFigcraft } from '../model/loader'
import type { FigDocument, FigNode } from '../model/types'
import { cssColor, formatColor, rgbToHsl, toHex, toHsl, toRgb, withOpacity } from './color'
import { formatLetterSpacing, formatLineHeight, formatPadding, formatShadow, formatTokenValue } from './format'
import { extractInspectData, findToken, parseVariantName } from './properties'

const SAMPLE = fileURLToPath(new URL('../../../design/figcraft/dashboard-mobil/dashboard-mobil.figcraft', import.meta.url))

const red = { r: 1, g: 0, b: 0, a: 1 }
const solid = (r: number, g: number, b: number, a = 1, opacity = 1) => ({ type: 'solid', color: { r, g, b, a }, opacity, visible: true, blend: 'normal' })

function makeDoc(): FigDocument {
  const nodes: Record<string, FigNode> = {
    '1': { id: 1, name: 'Page', type: 'page', children: [2, 20], width: 0, height: 0 },
    '2': {
      id: 2, name: 'Card', type: 'frame', parent: 1, children: [3, 4, 5], width: 400, height: 300, transform: [1, 0, 0, 1, 100, 50],
      layout: { mode: 'vertical', wrap: false, gap: 12, cross_gap: 10, padding: [8, 16, 24, 16], main_align: 'start', cross_align: 'center' },
      fills: [solid(1, 1, 1)],
    },
    '3': {
      id: 3, name: 'Box', type: 'rectangle', parent: 2, width: 120, height: 80, transform: [1, 0, 0, 1, 16, 8],
      fills: [solid(1, 0, 0, 1, 0.5)],
      strokes: [solid(0, 0, 1)],
      stroke: { weight: 2, align: 'outside', dashes: [4, 2] },
      corners: { radii: [4, 8, 8, 4], smoothing: 0 },
      opacity: 0.8,
      blend: 'multiply',
      effects: [
        { type: 'dropShadow', color: { r: 0, g: 0, b: 0, a: 0.25 }, offset: [0, 4], radius: 12, spread: 2, visible: true },
        { type: 'layerBlur', radius: 6 },
      ],
      child_layout: { sizing_h: 'fill', sizing_v: 'fixed', min_w: 50, max_w: null },
    },
    '4': {
      id: 4, name: 'Title', type: 'text', parent: 2, width: 200, height: 24, transform: [1, 0, 0, 1, 16, 100],
      characters: 'Halo dunia', align_h: 'center',
      style: {
        font_family: 'Inter', font_style: 'Semi Bold Italic', font_size: 16,
        line_height: { unit: 'percent', value: 150 }, letter_spacing: { unit: 'pixels', value: 0.5 },
        decoration: 'underline', case: 'upper', fills: null, link: null,
      },
      fills: [solid(0.2, 0.4, 0.6)],
      bound: { characters: 'V:text', fills: 'V:brand' },
      text_style: 'S:heading',
    },
    '5': { id: 5, name: 'Rotated', type: 'rectangle', parent: 2, width: 10, height: 10, transform: [0, -1, 1, 0, 30, 40] },
    // Component set with two variants, and an instance of one of them.
    '20': { id: 20, name: 'Button', type: 'componentSet', parent: 1, children: [21, 22], width: 300, height: 60 },
    '21': { id: 21, name: 'Type=Primary, Size=L', type: 'component', parent: 20, width: 100, height: 40, props: { Label: { type: 'text', default: 'Button' }, Icon: { type: 'boolean', default: true } }, description: 'Tombol utama' },
    '22': { id: 22, name: 'Type=Secondary, Size=L', type: 'component', parent: 20, width: 100, height: 40 },
    '30': {
      id: 30, name: 'Btn Simpan', type: 'instance', parent: 2, component: 21, source: 21, width: 100, height: 40,
      props: { Label: 'Simpan' }, overrides: ['name', 'size'],
    },
  }
  return {
    format: 'figcraft', version: 1, name: 't', pages: [1], comments: [],
    styles: [{ id: 'S:heading', name: 'Heading/H3', type: 'text', style: { font_size: 16 } }],
    variables: {
      collections: [{ id: 'C:1', name: 'Brand', modes: [{ id: 'C:1/m', name: 'Default' }] }],
      variables: [
        { id: 'V:text', name: 'copy/title', collection: 'C:1', resolvedType: 'string', values: { 'C:1/m': { type: 'string', value: 'Halo dunia' } } },
        { id: 'V:brand', name: 'color/brand', collection: 'C:1', resolvedType: 'color', values: { 'C:1/m': { type: 'color', value: { r: 0.2, g: 0.4, b: 0.6, a: 1 } } } },
        { id: 'V:gap', name: 'space/md', collection: 'C:1', resolvedType: 'float', values: { 'C:1/m': { type: 'alias', value: 'V:gap2' } } },
        { id: 'V:gap2', name: 'space/base', collection: 'C:1', resolvedType: 'float', values: { 'C:1/m': { type: 'float', value: 12 } } },
      ],
    },
    nodes,
  }
}

describe('color', () => {
  it('converts to HEX, RGB(A) and HSL(A)', () => {
    expect(toHex(red)).toBe('#FF0000')
    expect(toHex({ r: 0, g: 0, b: 0, a: 0.5 })).toBe('#00000080')
    expect(toRgb({ r: 0.2, g: 0.4, b: 0.6, a: 1 })).toBe('rgb(51, 102, 153)')
    expect(toRgb({ r: 1, g: 1, b: 1, a: 0.25 })).toBe('rgba(255, 255, 255, 0.25)')
    expect(toHsl(red)).toBe('hsl(0, 100%, 50%)')
    expect(toHsl({ r: 0.2, g: 0.4, b: 0.6, a: 0.5 })).toBe('hsla(210, 50%, 40%, 0.5)')
    expect(rgbToHsl({ r: 0.5, g: 0.5, b: 0.5, a: 1 })).toEqual({ h: 0, s: 0, l: 50, a: 1 })
    expect(rgbToHsl({ r: 0, g: 1, b: 0, a: 1 }).h).toBe(120)
    expect(rgbToHsl({ r: 1, g: 0, b: 1, a: 1 }).h).toBe(300)
  })

  it('formats by selected format and folds opacity into alpha', () => {
    const c = withOpacity(red, 0.5)
    expect(c.a).toBe(0.5)
    expect(formatColor(c, 'hex')).toBe('#FF000080')
    expect(formatColor(c, 'rgb')).toBe('rgba(255, 0, 0, 0.5)')
    expect(formatColor(c, 'hsl')).toBe('hsla(0, 100%, 50%, 0.5)')
    expect(cssColor(c)).toBe('rgba(255, 0, 0, 0.5)')
    // Out-of-range channels are clamped.
    expect(toHex({ r: 2, g: -1, b: 0.5, a: 1 })).toBe('#FF0080')
  })
})

describe('extractInspectData', () => {
  const doc = makeDoc()
  const data = (id: number) => extractInspectData(getNode(doc, id)!, doc)

  it('rectangle: fill, stroke, per-corner radius, shadow, blur, opacity, sizing', () => {
    const d = data(3)
    expect(d.identity).toMatchObject({ name: 'Box', type: 'rectangle' })
    expect(d.layout).toMatchObject({ width: 120, height: 80, x: 16, y: 8, absoluteX: 116, absoluteY: 58, rotation: 0 })
    expect(d.layout.sizing).toMatchObject({ horizontal: 'fill', vertical: 'fixed', minWidth: 50 })
    expect(d.layout.sizing?.maxWidth).toBeUndefined()
    expect(d.appearance.fills).toHaveLength(1)
    expect(d.appearance.fills[0]).toMatchObject({ kind: 'solid', opacity: 0.5 })
    expect(toHex(d.appearance.fills[0].color!)).toBe('#FF000080')
    expect(toHex(d.appearance.strokes[0].color!)).toBe('#0000FF')
    expect(d.appearance.stroke).toEqual({ weight: 2, align: 'outside', dashes: [4, 2], sides: undefined })
    expect(d.appearance.radius).toEqual({ uniform: null, topLeft: 4, topRight: 8, bottomRight: 8, bottomLeft: 4, smoothing: 0 })
    expect(d.appearance.opacity).toBe(0.8)
    expect(d.appearance.blend).toBe('multiply')
    expect(d.appearance.shadows).toEqual([{ type: 'drop', x: 0, y: 4, blur: 12, spread: 2, color: { r: 0, g: 0, b: 0, a: 0.25 }, blend: 'normal', visible: true }])
    expect(formatShadow(d.appearance.shadows[0], 'rgb')).toBe('0px 4px 12px 2px rgba(0, 0, 0, 0.25)')
    expect(d.appearance.blurs).toEqual([{ type: 'layer', radius: 6, visible: true }])
    expect(d.typography).toBeUndefined()
    expect(d.component).toBeUndefined()
    expect(d.tokens).toEqual([])
  })

  it('text: typography values', () => {
    const t = data(4).typography!
    expect(t).toMatchObject({
      fontFamily: 'Inter', fontStyle: 'Semi Bold Italic', fontWeight: 600, italic: true, fontSize: 16,
      alignH: 'center', alignV: 'top', case: 'upper', decoration: 'underline', characters: 'Halo dunia',
    })
    expect(t.lineHeight).toEqual({ unit: 'percent', value: 150, px: 24 })
    expect(formatLineHeight(t.lineHeight)).toBe('150%')
    expect(t.letterSpacing).toEqual({ unit: 'px', value: 0.5, px: 0.5 })
    expect(formatLetterSpacing(t.letterSpacing)).toBe('0.5px')
    expect(toHex(t.fills[0].color!)).toBe('#336699')
    expect(formatLineHeight({ unit: 'auto', value: null, px: 19.4 })).toBe('Auto')
  })

  it('auto layout frame: direction, gap, padding, alignment', () => {
    const d = data(2)
    expect(d.layout.autoLayout).toEqual({
      direction: 'vertical', gap: 12, crossGap: undefined, padding: { top: 8, right: 16, bottom: 24, left: 16 },
      mainAlign: 'start', crossAlign: 'center', wrap: false, strokesIncluded: undefined,
    })
    expect(formatPadding(d.layout.autoLayout!.padding)).toBe('8px 16px 24px')
    expect(formatPadding({ top: 0, right: 16, bottom: 0, left: 16 })).toBe('0 16px')
    expect(formatPadding({ top: 4, right: 4, bottom: 4, left: 4 })).toBe('4px')
    expect(formatPadding({ top: 1, right: 2, bottom: 3, left: 4 })).toBe('1px 2px 3px 4px')
    expect(d.layout).toMatchObject({ x: 100, y: 50, absoluteX: 100, absoluteY: 50 })
  })

  it('reports rotation in degrees', () => {
    expect(data(5).layout.rotation).toBe(90)
  })

  it('instance: component set name, variant and props', () => {
    const c = data(30).component!
    expect(c).toMatchObject({
      role: 'instance', componentId: 21, componentName: 'Button', componentSetId: 20, componentSetName: 'Button',
      variantName: 'Type=Primary, Size=L', variant: { Type: 'Primary', Size: 'L' }, overrides: ['name', 'size'], description: 'Tombol utama',
    })
    expect(c.props).toEqual([
      { name: 'Label', type: 'text', value: 'Simpan', defaultValue: 'Button', isDefault: false },
      { name: 'Icon', type: 'boolean', value: true, defaultValue: true, isDefault: true },
    ])
    // Main component reports its own definition.
    expect(data(21).component).toMatchObject({ role: 'main', componentName: 'Button', variant: { Type: 'Primary', Size: 'L' } })
    expect(parseVariantName('Plain')).toEqual({})
  })

  it('tokens: bound variables (string, color) and text style', () => {
    const d = data(4)
    expect(d.tokens).toEqual([
      { kind: 'variable', property: 'characters', id: 'V:text', tokenName: 'copy/title', collection: 'Brand', mode: 'Default', valueType: 'string', resolvedValue: 'Halo dunia' },
      { kind: 'variable', property: 'fills', id: 'V:brand', tokenName: 'color/brand', collection: 'Brand', mode: 'Default', valueType: 'color', resolvedValue: { r: 0.2, g: 0.4, b: 0.6, a: 1 } },
      { kind: 'style', property: 'text', id: 'S:heading', tokenName: 'Heading/H3', valueType: 'text', resolvedValue: { font_size: 16 } },
    ])
    expect(d.typography!.token?.tokenName).toBe('copy/title')
    expect(d.appearance.fills[0].token?.tokenName).toBe('color/brand')
    expect(formatTokenValue(d.tokens[1], 'hex')).toBe('#336699')
    expect(formatTokenValue(d.tokens[1], 'hsl')).toBe('hsl(210, 50%, 40%)')
  })

  it('tokens: aliases resolve and indexed/normalized property names match', () => {
    const doc2 = makeDoc()
    doc2.nodes['2'].bound = { itemSpacing: 'V:gap', 'fills/0': 'V:brand' }
    const d = extractInspectData(getNode(doc2, 2)!, doc2)
    const gap = findToken(d.tokens, ['gap', 'item_spacing'])
    expect(gap).toMatchObject({ tokenName: 'space/md', resolvedValue: 12, aliasOf: 'space/base' })
    expect(d.appearance.fills[0].token?.tokenName).toBe('color/brand')
    expect(formatTokenValue(gap!, 'hex')).toBe('12')
  })
})

describe('extractInspectData on the sample document', () => {
  const doc = parseFigcraft(new Uint8Array(readFileSync(SAMPLE)), 'dashboard-mobil.figcraft').document
  const data = (id: number) => extractInspectData(getNode(doc, id)!, doc)

  it('text bound to a string variable', () => {
    const d = data(29) // "Label No Order"
    expect(d.typography).toMatchObject({ fontFamily: 'Inter', fontStyle: 'Medium', fontWeight: 500, fontSize: 12, characters: 'No. Order' })
    expect(d.tokens).toEqual([
      { kind: 'variable', property: 'characters', id: 'VariableID:1', tokenName: 'Field/No. Order', collection: 'Label field', mode: 'ID', valueType: 'string', resolvedValue: 'No. Order' },
    ])
    expect(d.layout.sizing).toMatchObject({ horizontal: 'hug', vertical: 'hug' })
  })

  it('instance "Input Dealer" resolves to Input / Kind=Dropdown', () => {
    const d = data(774)
    expect(d.component).toMatchObject({ componentName: 'Input', variant: { Kind: 'Dropdown' }, overrides: ['name', 'size'] })
    expect(d.component!.props[0]).toMatchObject({ name: 'Value', value: 'Semua dealer', defaultValue: 'Placeholder' })
    expect(d.layout.autoLayout).toMatchObject({ direction: 'horizontal', mainAlign: 'spaceBetween', padding: { top: 0, right: 12, bottom: 0, left: 12 } })
    expect(toHex(d.appearance.strokes[0].color!)).toBe('#CBD5E1')
    // No "stroke" object on this node: renderer defaults apply.
    expect(d.appearance.stroke).toEqual({ weight: 1, align: 'inside', dashes: [], sides: undefined })
  })

  it('frame with drop shadow', () => {
    const d = data(730)
    expect(d.appearance.shadows[0]).toMatchObject({ type: 'drop', x: 0, y: 16, blur: 40, spread: 0 })
    expect(d.appearance.radius?.uniform).toBe(16)
  })
})
