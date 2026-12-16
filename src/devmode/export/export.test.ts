import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { parseFigcraft } from '../model/loader'
import type { FigDocument } from '../model/types'
import { embedFonts, type FontFaceSource } from './fonts'
import { exportNodeSvg, nodeToSvgString, resizeSvg } from './svg'
import { dedupeFileNames, planExportFiles, scaleSuffix, slugify, uniqueBases, zipBytes, zipFileName } from './zip'

const SAMPLE = fileURLToPath(new URL('../../../design/figcraft/dashboard-mobil/dashboard-mobil.figcraft', import.meta.url))
const solid = (r: number, g: number, b: number) => ({ type: 'solid', color: { r, g, b, a: 1 }, opacity: 1, visible: true })

function makeDoc(): FigDocument {
  const nodes: Record<string, unknown> = {
    1: { id: 1, name: 'Page', type: 'page', children: [2, 5], width: 0, height: 0 },
    2: {
      id: 2, name: 'Card', type: 'frame', parent: 1, children: [3, 4], width: 200, height: 120,
      transform: [1, 0, 0, 1, 300, 400], fills: [solid(1, 1, 1)], clip: true,
      corners: { radii: [8, 8, 8, 8], smoothing: 0 },
      effects: [{ type: 'dropShadow', radius: 8, offset: [0, 2], color: { r: 0, g: 0, b: 0, a: 0.2 }, visible: true }],
    },
    3: { id: 3, name: 'Box', type: 'rectangle', parent: 2, width: 50, height: 30, transform: [1, 0, 0, 1, 10, 20], fills: [solid(1, 0, 0)] },
    4: {
      id: 4, name: 'Label', type: 'text', parent: 2, width: 80, height: 17, transform: [1, 0, 0, 1, 70, 20], characters: 'Halo <&>',
      fills: [solid(0, 0, 0)],
      style: { font_family: 'Inter', font_style: 'Semi Bold', font_size: 14, line_height: { unit: 'auto' }, letter_spacing: { unit: 'percent', value: 0 }, decoration: 'none', case: 'original', fills: null, link: null },
    },
    5: { id: 5, name: 'Solo', type: 'rectangle', parent: 1, width: 116, height: 40, transform: [1, 0, 0, 1, 12, 34], fills: [solid(0, 0, 1)] },
  }
  return { format: 'figcraft', version: 1, name: 't', pages: [1], nodes: nodes as FigDocument['nodes'], styles: [], comments: [], variables: { collections: [], variables: [] } }
}

/** Minimal well-formedness check: every tag is closed in order. */
function assertWellFormed(xml: string) {
  const stack: string[] = []
  for (const m of xml.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    const [, close, name, , self] = m
    if (self) continue
    if (close) expect(stack.pop()).toBe(name)
    else stack.push(name)
  }
  expect(stack).toEqual([])
  expect(xml).not.toMatch(/<[^>]*<|&(?!(amp|lt|gt|quot|#\d+|#x[0-9a-f]+);)/i)
}

const attr = (svg: string, name: string) => new RegExp(`^<svg[^>]* ${name}="([^"]*)"`).exec(svg)?.[1]

describe('SVG export', () => {
  it('rectangle: size and viewBox at the origin, own transform dropped', () => {
    const svg = nodeToSvgString(5, makeDoc(), { idPrefix: 't-' })
    assertWellFormed(svg)
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(attr(svg, 'viewBox')).toBe('0 0 116 40')
    expect(attr(svg, 'width')).toBe('116')
    expect(attr(svg, 'height')).toBe('40')
    expect(svg).not.toContain('matrix(1 0 0 1 12 34)')
    expect(svg).toContain('rgba(0, 0, 255, 1)')
    expect(svg).not.toContain('data-node-id')
  })

  it('frame with children: children relative to the frame, defs with unique ids', () => {
    const doc = makeDoc()
    const a = exportNodeSvg(2, doc)
    const b = exportNodeSvg(2, doc)
    assertWellFormed(a.svg)
    expect(attr(a.svg, 'viewBox')).toBe('0 0 200 120')
    expect(a.width).toBe(200)
    expect(a.svg).not.toContain('matrix(1 0 0 1 300 400)')
    expect(a.svg).toContain('matrix(1 0 0 1 10 20)')
    expect(a.svg).toContain('matrix(1 0 0 1 70 20)')
    // clipPath and shadow filter are defined and referenced with the export prefix
    const ids = [...a.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    expect(ids.some((i) => /clip/.test(i))).toBe(true)
    expect(ids.some((i) => /fx/.test(i))).toBe(true)
    for (const id of ids) expect(a.svg).toContain(`url(#${id})`)
    expect(ids.every((i) => !i.startsWith('fc-'))).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
    // a second export does not reuse the ids
    const idsB = [...b.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    expect(idsB.some((i) => ids.includes(i))).toBe(false)
    // text: escaped, with a font-family
    expect(a.svg).toContain('Halo &lt;&amp;&gt;')
    expect(a.svg).toMatch(/font-family="[^"]*Inter/)
    expect(a.svg).toContain('font-weight="600"')
  })

  it('Btn Cari from the sample file: 116 x 40', () => {
    const { document: doc } = parseFigcraft(new Uint8Array(readFileSync(SAMPLE)), 'dashboard-mobil.figcraft')
    const btn = Object.values(doc.nodes).find((n) => n.name === 'Btn Cari')!
    const svg = nodeToSvgString(btn.id, doc)
    assertWellFormed(svg)
    expect(attr(svg, 'viewBox')).toBe('0 0 116 40')
    expect(svg).toContain('>Cari</tspan>')
  })

  it('resizeSvg changes width/height only', () => {
    const svg = nodeToSvgString(5, makeDoc())
    const big = resizeSvg(svg, 232, 80)
    expect(attr(big, 'width')).toBe('232')
    expect(attr(big, 'height')).toBe('80')
    expect(attr(big, 'viewBox')).toBe('0 0 116 40')
  })

  it('throws for an unknown node', () => {
    expect(() => nodeToSvgString(999, makeDoc())).toThrow()
  })
})

describe('font embedding', () => {
  const faces: FontFaceSource[] = [
    { family: 'Inter Variable', match: /Inter/, url: 'latin.woff2', unicodeRange: 'U+0000-00FF' },
    { family: 'Inter Variable', match: /Inter/, url: 'ext.woff2', unicodeRange: 'U+0100-02BA', needed: (t) => /[Ā-˿]/.test(t) },
  ]
  it('inlines Inter as a data URL and reports other families as missing', async () => {
    const fetched: string[] = []
    const fetcher = async (url: string) => {
      fetched.push(url)
      return new Uint8Array([1, 2, 3]).buffer
    }
    const svg = nodeToSvgString(2, makeDoc()).replace('</svg>', '<text font-family="&quot;Roboto&quot;, sans-serif">x</text></svg>')
    const r = await embedFonts(svg, fetcher, faces)
    expect(r.svg).toMatch(/^<svg[^>]*><defs><style>@font-face\{font-family:"Inter Variable"/)
    expect(r.svg).toContain('data:font/woff2;base64,AQID')
    expect(r.embedded).toEqual(['Inter Variable'])
    expect(r.missing).toEqual(['Roboto'])
    expect(fetched).toEqual(['latin.woff2']) // latin-ext not needed for this text
    assertWellFormed(r.svg)
  })
  it('falls back (no change) when the font cannot be loaded', async () => {
    const svg = nodeToSvgString(2, makeDoc())
    const r = await embedFonts(svg, async () => { throw new Error('offline') }, [{ ...faces[0], url: 'fail.woff2' }])
    expect(r.svg).toBe(svg)
    expect(r.missing).toEqual(['Inter Variable'])
  })
})

describe('file names', () => {
  it('slugify', () => {
    expect(slugify('Btn Cari')).toBe('btn-cari')
    expect(slugify('  Ikon / Mobil Ñandú! ')).toBe('ikon-mobil-nandu')
    expect(slugify('***')).toBe('layer')
  })
  it('scale suffix', () => {
    expect(scaleSuffix(1)).toBe('')
    expect(scaleSuffix(2)).toBe('@2x')
    expect(scaleSuffix(1.5)).toBe('@1.5x')
  })
  it('dedupe', () => {
    expect(uniqueBases(['a', 'a', 'b', 'a'])).toEqual(['a', 'a-1', 'b', 'a-2'])
    expect(dedupeFileNames(['x.png', 'x.png', 'x@2x.png', 'x@2x.png', 'x.png'])).toEqual(['x.png', 'x-1.png', 'x@2x.png', 'x-1@2x.png', 'x-2.png'])
  })
  it('plans nodes x settings x scales with unique names', () => {
    const files = planExportFiles(
      [{ id: 1, name: 'Btn Cari' }, { id: 2, name: 'Btn Cari' }, { id: 3, name: 'Logo' }],
      [{ format: 'png', scales: [1, 2] }, { format: 'svg', scales: [3] }],
    )
    expect(files.map((f) => f.fileName)).toEqual([
      'btn-cari.png', 'btn-cari@2x.png', 'btn-cari.svg',
      'btn-cari-1.png', 'btn-cari-1@2x.png', 'btn-cari-1.svg',
      'logo.png', 'logo@2x.png', 'logo.svg',
    ])
    expect(files[1]).toMatchObject({ nodeId: 1, format: 'png', scale: 2 })
    expect(files[2]).toMatchObject({ format: 'svg', scale: 1 })
    // a repeated row does not overwrite a file
    const twice = planExportFiles([{ id: 1, name: 'A' }], [{ format: 'png', scales: [2] }, { format: 'png', scales: [2] }])
    expect(twice.map((f) => f.fileName)).toEqual(['a@2x.png', 'a-1@2x.png'])
    expect(planExportFiles([{ id: 1, name: 'A' }], [{ format: 'png', scales: [] }])).toEqual([])
  })
  it('zip file name', () => {
    expect(zipFileName([{ name: 'Btn Cari' }])).toBe('btn-cari.zip')
    expect(zipFileName([{ name: 'Btn Cari' }, { name: 'X' }, { name: 'Y' }])).toBe('btn-cari-dan-2-lainnya.zip')
  })
})

describe('zip', () => {
  it('contains the expected entries', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
    const bytes = zipBytes([
      { name: 'btn-cari.png', data: png },
      { name: 'btn-cari@2x.png', data: png },
      { name: 'btn-cari.svg', data: '<svg/>' },
      { name: 'btn-cari.svg', data: '<svg id="2"/>' },
    ])
    const out = unzipSync(bytes)
    expect(Object.keys(out).sort()).toEqual(['btn-cari-1.svg', 'btn-cari.png', 'btn-cari.svg', 'btn-cari@2x.png'])
    expect([...out['btn-cari@2x.png']]).toEqual([...png])
    expect(strFromU8(out['btn-cari.svg'])).toBe('<svg/>')
    expect(strFromU8(out['btn-cari-1.svg'])).toBe('<svg id="2"/>')
  })
})
