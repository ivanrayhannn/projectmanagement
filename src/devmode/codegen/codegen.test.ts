import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'
import { describe, expect, it } from 'vitest'
import { getNode, parseFigcraft } from '../model/loader'
import type { FigDocument, FigNode } from '../model/types'
import { createDevModeStore } from '../store'
import { memoryStorage, storageKeys } from '../store/storage'
import { generateCompose } from './compose'
import { generateCss } from './css'
import { highlightLines, tokenize } from './highlight'
import { getGenerator, getGenerators } from './index'
import { generateReact } from './react'
import { buildTree, pascalCase, r2, slugify, TokenTable } from './shared'
import { generateSwiftUI } from './swiftui'
import { declsToClasses, generateTailwind } from './tailwind'

const SAMPLE = fileURLToPath(new URL('../../../design/figcraft/dashboard-mobil/dashboard-mobil.figcraft', import.meta.url))

const solid = (r: number, g: number, b: number, a = 1, opacity = 1) => ({ type: 'solid', color: { r, g, b, a }, opacity, visible: true, blend: 'normal' })
const textStyle = (over: Record<string, unknown> = {}) => ({
  font_family: 'Inter', font_style: 'Regular', font_size: 14,
  line_height: { unit: 'auto' }, letter_spacing: { unit: 'percent', value: 0 },
  decoration: 'none', case: 'original', fills: null, link: null, ...over,
})
const hug = { sizing_h: 'hug', sizing_v: 'hug', absolute: false }
const fixed = { sizing_h: 'fixed', sizing_v: 'fixed', absolute: false }

function makeDoc(): FigDocument {
  const nodes: Record<string, unknown> = {
    '1': { id: 1, name: 'Page', type: 'page', children: [10, 20, 30, 40, 50], width: 0, height: 0 },
    // (c) horizontal auto layout with text, rectangle, a fill child and a hidden child
    '10': {
      id: 10, name: 'Toolbar Row', type: 'frame', parent: 1, children: [11, 12, 13, 14], width: 400, height: 48, transform: [1, 0, 0, 1, 0, 0],
      layout: { mode: 'horizontal', wrap: false, gap: 12, padding: [8, 16, 8, 16], main_align: 'center', cross_align: 'center' },
      fills: [solid(1, 1, 1)],
    },
    '11': {
      id: 11, name: 'Judul', type: 'text', parent: 10, width: 40, height: 17, transform: [1, 0, 0, 1, 16, 15],
      characters: 'Judul', style: textStyle({ font_style: 'Bold' }), fills: [solid(0, 0, 0)], child_layout: hug,
    },
    '12': {
      id: 12, name: 'Badge', type: 'rectangle', parent: 10, width: 24, height: 24, transform: [1, 0, 0, 1, 68, 12],
      fills: [solid(0, 0.5, 1)], corners: { radii: [12, 12, 12, 12], smoothing: 0 }, child_layout: fixed,
    },
    '13': {
      id: 13, name: 'Grow', type: 'frame', parent: 10, children: [], width: 200, height: 32, transform: [1, 0, 0, 1, 104, 8],
      fills: [solid(0.9, 0.9, 0.9)], child_layout: { sizing_h: 'fill', sizing_v: 'fixed', absolute: false },
    },
    '14': { id: 14, name: 'Hidden Thing', type: 'rectangle', parent: 10, visible: false, width: 10, height: 10, child_layout: fixed },
    // (a) rectangle: fill, stroke, radius, shadow
    '20': {
      id: 20, name: 'Box', type: 'rectangle', parent: 1, width: 120, height: 80, transform: [1, 0, 0, 1, 0, 100],
      fills: [solid(1, 0, 0)],
      strokes: [solid(0, 0, 1)],
      stroke: { weight: 2, align: 'inside', dashes: [] },
      corners: { radii: [8, 8, 8, 8], smoothing: 0 },
      opacity: 0.5,
      effects: [{ type: 'dropShadow', color: { r: 0, g: 0, b: 0, a: 0.25 }, offset: [0, 4], radius: 12, spread: 2, visible: true }],
    },
    // (b) text
    '30': {
      id: 30, name: 'Title', type: 'text', parent: 1, width: 200, height: 24, transform: [1, 0, 0, 1, 0, 200],
      characters: 'Halo <dunia> & {kamu}', align_h: 'center', auto_resize: 'height',
      style: textStyle({ font_style: 'Semi Bold Italic', font_size: 16, line_height: { unit: 'percent', value: 150 }, letter_spacing: { unit: 'pixels', value: 0.5 }, decoration: 'underline', case: 'upper' }),
      fills: [solid(0.2, 0.4, 0.6)],
    },
    // (d) tokens on fill, stroke, radius, gap, padding, font size and text
    '40': {
      id: 40, name: 'Token Card', type: 'frame', parent: 1, children: [41, 42], width: 240, height: 120, transform: [1, 0, 0, 1, 0, 300],
      layout: { mode: 'vertical', wrap: false, gap: 8, padding: [16, 16, 16, 16], main_align: 'start', cross_align: 'start' },
      fills: [solid(0.78, 0.06, 0.18)], strokes: [solid(0.8, 0.8, 0.8)], stroke: { weight: 1, align: 'inside' },
      corners: { radii: [6, 6, 6, 6], smoothing: 0 },
      bound: { fills: 'V:primary', strokes: 'V:border', cornerRadius: 'V:radius', itemSpacing: 'V:space', padding: 'V:pad' },
    },
    '41': {
      id: 41, name: 'Card Label', type: 'text', parent: 40, width: 80, height: 17, transform: [1, 0, 0, 1, 16, 16],
      characters: 'Judul kartu', style: textStyle(), fills: [solid(0, 0, 0)], child_layout: hug,
      bound: { fontSize: 'V:fs', characters: 'V:label' },
    },
    '42': {
      id: 42, name: 'Card Body', type: 'rectangle', parent: 40, width: 208, height: 40, transform: [1, 0, 0, 1, 16, 41],
      fills: [solid(0.95, 0.95, 0.95)], child_layout: { sizing_h: 'fill', sizing_v: 'fixed', absolute: false },
    },
    // Free-positioned frame (no auto layout) with an absolute child and a vector
    '50': {
      id: 50, name: 'Canvas Area', type: 'frame', parent: 1, children: [51, 52], width: 100, height: 100, transform: [1, 0, 0, 1, 0, 500],
      fills: [{ type: 'gradientLinear', stops: [{ position: 0, color: { r: 1, g: 1, b: 1, a: 1 } }, { position: 1, color: { r: 0, g: 0, b: 0, a: 1 } }], visible: true }],
    },
    '51': { id: 51, name: 'Dot', type: 'ellipse', parent: 50, width: 10, height: 10, transform: [1, 0, 0, 1, 30, 40], fills: [solid(0, 1, 0)] },
    '52': {
      id: 52, name: 'Arrow', type: 'vector', parent: 50, width: 10, height: 6, transform: [1, 0, 0, 1, 5, 5], fills: [solid(0.4, 0.4, 0.4)],
      network: { vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 6 }], segments: [{ a: 0, b: 1, ta: [0, 0], tb: [0, 0] }, { a: 1, b: 2, ta: [0, 0], tb: [0, 0] }, { a: 2, b: 0, ta: [0, 0], tb: [0, 0] }], regions: [] },
    },
  }
  const v = (id: string, name: string, type: string, value: unknown) => ({ id, name, collection: 'C:1', resolvedType: type, values: { 'C:1/m': { type, value } } })
  return {
    format: 'figcraft', version: 1, name: 'fixture', pages: [1], comments: [], styles: [],
    variables: {
      collections: [{ id: 'C:1', name: 'Theme', modes: [{ id: 'C:1/m', name: 'Light' }] }],
      variables: [
        v('V:primary', 'Color/Primary', 'color', { r: 0.78, g: 0.06, b: 0.18, a: 1 }),
        v('V:border', 'Color/Border', 'color', { r: 0.8, g: 0.8, b: 0.8, a: 1 }),
        v('V:radius', 'Radius/MD', 'float', 6),
        v('V:space', 'Space/SM', 'float', 8),
        v('V:pad', 'Space/LG', 'float', 16),
        v('V:fs', 'Font/Body', 'float', 14),
        v('V:label', 'Label/Card title', 'string', 'Judul kartu'),
      ],
    },
    nodes: nodes as Record<string, FigNode>,
  }
}

const doc = makeDoc()
const node = (id: number) => getNode(doc, id)!

/** Braces/parentheses balanced once strings and comments are removed. */
function balanced(code: string, lineComment = '//'): boolean {
  let s = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:[^"\\\n]|\\.)*"/g, '""').replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
  if (lineComment) s = s.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n')
  const pairs: Record<string, string> = { '}': '{', ')': '(', ']': '[' }
  const stack: string[] = []
  for (const ch of s) {
    if (ch === '{' || ch === '(' || ch === '[') stack.push(ch)
    else if (ch in pairs) {
      if (stack.pop() !== pairs[ch]) return false
    }
  }
  return stack.length === 0
}

function parsesAsTsx(code: string): void {
  transformSync(code, { loader: 'tsx', jsx: 'preserve' })
}

describe('shared helpers', () => {
  it('names, rounding and tree', () => {
    expect(slugify('Btn Cari / Primary')).toBe('btn-cari-primary')
    expect(slugify('1. Initial')).toBe('n-1-initial')
    expect(slugify('Ñandú')).toBe('nandu')
    expect(slugify('')).toBe('layer')
    expect(pascalCase('order / 1. initial')).toBe('Order1Initial')
    expect(pascalCase('123')).toBe('Layer123')
    expect(r2(1.23456)).toBe(1.23)
    expect(r2(-0.001)).toBe(0)
    const t = buildTree(node(10), doc)
    expect(t.children.map((c) => c.name)).toEqual(['Judul', 'Badge', 'Grow']) // hidden child skipped
    expect(t.children[2].sizingH).toBe('fill')
    expect(t.children.every((c) => c.placement === 'flow')).toBe(true)
    const free = buildTree(node(50), doc)
    expect(free.children[0]).toMatchObject({ placement: 'absolute', x: 30, y: 40 })
  })

  it('token table gives stable, unique names', () => {
    const tt = new TokenTable()
    const a = tt.use({ kind: 'variable', property: 'fills', id: 'A', tokenName: 'Color/Primary', collection: 'One', valueType: 'color', resolvedValue: null }, 'color', null)
    const b = tt.use({ kind: 'variable', property: 'fills', id: 'B', tokenName: 'Color/Primary', collection: 'Two', valueType: 'color', resolvedValue: null }, 'color', null)
    expect(a.slug).toBe('color-primary')
    expect(a.camel).toBe('colorPrimary')
    expect(b.slug).toBe('two-color-primary')
    expect(tt.use(a.ref, 'color', null)).toBe(a)
  })
})

describe('CSS', () => {
  it('(a) rectangle: fill, stroke, radius, shadow, opacity', () => {
    const css = generateCss(node(20), doc)
    expect(css).toContain('.box {')
    expect(css).toContain('width: 120px;')
    expect(css).toContain('height: 80px;')
    expect(css).toContain('background-color: #FF0000;')
    expect(css).toContain('border: 2px solid #0000FF;')
    expect(css).toContain('border-radius: 8px;')
    expect(css).toContain('box-shadow: 0px 4px 12px 2px #00000040;')
    expect(css).toContain('opacity: 0.5;')
    expect(generateCss(node(20), doc, { colorFormat: 'rgb' })).toContain('background-color: rgb(255, 0, 0);')
  })

  it('(b) text: font properties and content comment', () => {
    const css = generateCss(node(30), doc)
    expect(css).toContain('/* "Halo <dunia> & {kamu}" */')
    expect(css).toContain('font-family: "Inter", sans-serif;')
    expect(css).toContain('font-style: italic;')
    expect(css).toContain('font-weight: 600;')
    expect(css).toContain('font-size: 16px;')
    expect(css).toContain('line-height: 150%;')
    expect(css).toContain('letter-spacing: 0.5px;')
    expect(css).toContain('text-align: center;')
    expect(css).toContain('text-transform: uppercase;')
    expect(css).toContain('text-decoration: underline;')
    expect(css).toContain('color: #336699;')
  })

  it('(c) horizontal auto layout with children', () => {
    const css = generateCss(node(10), doc)
    expect(css).toMatch(/\.toolbar-row \{[^}]*display: flex;[^}]*flex-direction: row;[^}]*justify-content: center;[^}]*align-items: center;[^}]*gap: 12px;[^}]*padding: 8px 16px;/)
    expect(css).toMatch(/\.judul \{[^}]*width: fit-content;/)
    expect(css).toMatch(/\.badge \{[^}]*width: 24px;[^}]*border-radius: 12px;/)
    expect(css).toMatch(/\.grow \{[^}]*flex: 1 1 0;[^}]*height: 32px;/)
    expect(css).not.toContain('hidden-thing')
    expect(balanced(css, '')).toBe(true)
  })

  it('(d) tokens become var(--…) with a :root block', () => {
    const css = generateCss(node(40), doc)
    expect(css).toMatch(/:root \{[^}]*--color-primary: #C70F2E;[^}]*\}/)
    expect(css).toContain('--radius-md: 6px;')
    expect(css).toContain('--space-sm: 8px;')
    expect(css).toContain('--space-lg: 16px;')
    expect(css).toContain('--font-body: 14px;')
    expect(css).toContain('background-color: var(--color-primary);')
    expect(css).toContain('border: 1px solid var(--color-border);')
    expect(css).toContain('border-radius: var(--radius-md);')
    expect(css).toContain('gap: var(--space-sm);')
    expect(css).toContain('padding: var(--space-lg);')
    expect(css).toContain('font-size: var(--font-body);')
    expect(css).toContain('Text token: Theme / Label/Card title')
    expect(css.indexOf(':root')).toBeLessThan(css.indexOf('.token-card'))
  })

  it('free positioning: relative parent, absolute children, gradient', () => {
    const css = generateCss(node(50), doc)
    expect(css).toMatch(/\.canvas-area \{[^}]*position: relative;[^}]*background-image: linear-gradient\(180deg, #FFFFFF 0%, #000000 100%\);/)
    expect(css).toMatch(/\.dot \{[^}]*position: absolute;[^}]*left: 30px;[^}]*top: 40px;[^}]*border-radius: 50%;/)
  })
})

describe('Tailwind', () => {
  it('(a) rectangle', () => {
    const html = generateTailwind(node(20), doc)
    expect(html).toContain('<div class="')
    for (const c of ['w-[120px]', 'h-[80px]', 'bg-[#FF0000]', 'border-[2px]', 'border-[#0000FF]', 'rounded-[8px]', 'shadow-[0px_4px_12px_2px_#00000040]', 'opacity-[0.5]']) {
      expect(html).toContain(c)
    }
  })

  it('(b) text with escaping', () => {
    const html = generateTailwind(node(30), doc)
    expect(html).toContain('>Halo &lt;dunia&gt; &amp; {kamu}</p>')
    for (const c of ["font-['Inter']", 'italic', 'font-semibold', 'text-[16px]', 'leading-[150%]', 'tracking-[0.5px]', 'text-center', 'uppercase', 'underline', 'text-[#336699]']) {
      expect(html).toContain(c)
    }
  })

  it('(c) auto layout row', () => {
    const html = generateTailwind(node(10), doc)
    const first = html.split('\n').find((l) => l.startsWith('<div'))!
    for (const c of ['flex', 'flex-row', 'justify-center', 'items-center', 'gap-[12px]', 'py-[8px]', 'px-[16px]']) expect(first).toContain(c)
    expect(html).toMatch(/<p class="[^"]*w-fit[^"]*">Judul<\/p>/)
    expect(html).toMatch(/<div class="[^"]*flex-1[^"]*h-\[32px\]/)
    expect((html.match(/<div/g) ?? []).length).toBe(3) // row, badge, grow (hidden skipped)
  })

  it('(d) tokens use CSS-variable classes and a <style> block', () => {
    const html = generateTailwind(node(40), doc)
    expect(html).toMatch(/<style>\s*:root \{[\s\S]*--color-primary: #C70F2E;[\s\S]*<\/style>/)
    for (const c of ['bg-[color:var(--color-primary)]', 'border-[color:var(--color-border)]', 'rounded-[length:var(--radius-md)]', 'gap-[length:var(--space-sm)]', 'p-[length:var(--space-lg)]', 'text-[length:var(--font-body)]']) {
      expect(html).toContain(c)
    }
    expect(html).toContain('data-token="Label/Card title"')
  })

  it('maps unknown declarations to arbitrary properties', () => {
    expect(declsToClasses([{ prop: 'mask-type', value: 'alpha' }])).toEqual(['[mask-type:alpha]'])
  })
})

describe('React', () => {
  it('(a) rectangle component is valid TSX', () => {
    const code = generateReact(node(20), doc)
    expect(code).toContain('export function Box() {')
    expect(code).toContain('className="')
    expect(code).toContain('bg-[#FF0000]')
    expect(code).toContain('shadow-[0px_4px_12px_2px_#00000040]')
    parsesAsTsx(code)
  })

  it('(b) text is escaped', () => {
    const code = generateReact(node(30), doc)
    expect(code).toContain('{"Halo <dunia> & {kamu}"}')
    expect(code).toContain('font-semibold')
    parsesAsTsx(code)
  })

  it('(c) auto layout row', () => {
    const code = generateReact(node(10), doc)
    expect(code).toContain('export function ToolbarRow() {')
    expect(code).toMatch(/<div className="[^"]*flex-row[^"]*gap-\[12px\][^"]*py-\[8px\] px-\[16px\]/)
    expect(code).toContain('>Judul</p>')
    expect(code).toMatch(/<div className="[^"]*flex-1[^"]*" \/>/)
    parsesAsTsx(code)
  })

  it('(d) tokens', () => {
    const code = generateReact(node(40), doc)
    expect(code).toContain('// :root {')
    expect(code).toContain('bg-[color:var(--color-primary)]')
    expect(code).toContain('text-[length:var(--font-body)]')
    parsesAsTsx(code)
  })

  it('vectors render as inline SVG', () => {
    const code = generateReact(node(50), doc)
    expect(code).toContain('<svg')
    expect(code).toContain('d="M0 0 L10 0 L5 6 L0 0 Z"')
    parsesAsTsx(code)
  })
})

describe('SwiftUI', () => {
  it('(a) rectangle', () => {
    const code = generateSwiftUI(node(20), doc)
    expect(code).toContain('struct BoxView: View {')
    expect(code).toContain('RoundedRectangle(cornerRadius: 8).fill(Color(red: 1, green: 0, blue: 0))')
    expect(code).toContain('.frame(width: 120, height: 80)')
    expect(code).toContain('.overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Color(red: 0, green: 0, blue: 1), lineWidth: 2))')
    expect(code).toContain('.shadow(color: Color(red: 0, green: 0, blue: 0, opacity: 0.25), radius: 6, x: 0, y: 4)')
    expect(code).toContain('.opacity(0.5)')
    expect(balanced(code)).toBe(true)
  })

  it('(b) text', () => {
    const code = generateSwiftUI(node(30), doc)
    expect(code).toContain('Text("Halo <dunia> & {kamu}")')
    expect(code).toContain('.font(.system(size: 16, weight: .semibold))')
    expect(code).toContain('.italic()')
    expect(code).toContain('.kerning(0.5)')
    expect(code).toContain('.multilineTextAlignment(.center)')
    expect(code).toContain('.textCase(.uppercase)')
    expect(code).toContain('.underline()')
    expect(code).toContain('.foregroundColor(Color(red: 51 / 255, green: 102 / 255, blue: 153 / 255))')
    expect(code).toContain('.frame(width: 200, alignment: .center)')
  })

  it('(c) HStack with spacing, padding and alignment', () => {
    const code = generateSwiftUI(node(10), doc)
    expect(code).toContain('HStack(alignment: .center, spacing: 12) {')
    expect(code).toContain('.padding(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))')
    expect(code).toContain('.frame(width: 400, height: 48, alignment: .center)')
    expect(code).toContain('Text("Judul")')
    expect(code).toContain('.frame(maxWidth: .infinity')
    expect(code).not.toContain('Hidden')
    expect(balanced(code)).toBe(true)
  })

  it('(d) tokens become Theme constants', () => {
    const code = generateSwiftUI(node(40), doc)
    expect(code).toContain('enum Theme {')
    expect(code).toContain('static let colorPrimary = Color(red: 199 / 255, green: 15 / 255, blue: 46 / 255)')
    expect(code).toContain('static let radiusMd: CGFloat = 6')
    expect(code).toContain('static let labelCardTitle = "Judul kartu"')
    expect(code).toContain('VStack(alignment: .leading, spacing: Theme.spaceSm) {')
    expect(code).toContain('.padding(EdgeInsets(top: Theme.spaceLg, leading: Theme.spaceLg, bottom: Theme.spaceLg, trailing: Theme.spaceLg))')
    expect(code).toContain('.fill(Theme.colorPrimary)')
    expect(code).toContain('RoundedRectangle(cornerRadius: Theme.radiusMd)')
    expect(code).toContain('Text(Theme.labelCardTitle)')
    expect(code).toContain('.font(.system(size: Theme.fontBody, weight: .regular))')
    expect(balanced(code)).toBe(true)
  })

  it('free positioning uses ZStack + offset', () => {
    const code = generateSwiftUI(node(50), doc)
    expect(code).toContain('ZStack(alignment: .topLeading) {')
    expect(code).toContain('.offset(x: 30, y: 40)')
    expect(code).toContain('LinearGradient(stops: [')
  })
})

describe('Compose', () => {
  it('(a) rectangle', () => {
    const code = generateCompose(node(20), doc)
    expect(code).toContain('@Composable\nfun Box() {')
    expect(code).toContain('.size(120.dp, 80.dp)')
    expect(code).toContain('.background(Color(0xFFFF0000), RoundedCornerShape(8.dp))')
    expect(code).toContain('.border(2.dp, Color(0xFF0000FF), RoundedCornerShape(8.dp))')
    expect(code).toContain('.shadow(elevation = 6.dp, shape = RoundedCornerShape(8.dp))')
    expect(code).toContain('.alpha(0.5f)')
    expect(balanced(code)).toBe(true)
  })

  it('(b) text', () => {
    const code = generateCompose(node(30), doc)
    expect(code).toContain('text = "Halo <dunia> & {kamu}".uppercase(),')
    expect(code).toContain('fontSize = 16.sp,')
    expect(code).toContain('fontWeight = FontWeight.SemiBold,')
    expect(code).toContain('fontStyle = FontStyle.Italic,')
    expect(code).toContain('letterSpacing = 0.5.sp,')
    expect(code).toContain('lineHeight = 24.sp,')
    expect(code).toContain('textAlign = TextAlign.Center,')
    expect(code).toContain('textDecoration = TextDecoration.Underline,')
    expect(code).toContain('color = Color(0xFF336699),')
  })

  it('(c) Row with spacedBy, padding and alignment', () => {
    const code = generateCompose(node(10), doc)
    expect(code).toContain('Row(')
    expect(code).toContain('horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),')
    expect(code).toContain('verticalAlignment = Alignment.CenterVertically,')
    expect(code).toContain('.padding(start = 16.dp, top = 8.dp, end = 16.dp, bottom = 8.dp)')
    expect(code).toContain('text = "Judul",')
    expect(code).toContain('.weight(1f)')
    expect(balanced(code)).toBe(true)
  })

  it('(d) tokens become AppTokens constants', () => {
    const code = generateCompose(node(40), doc)
    expect(code).toContain('object AppTokens {')
    expect(code).toContain('val colorPrimary = Color(0xFFC70F2E)')
    expect(code).toContain('const val radiusMd = 6f')
    expect(code).toContain('const val labelCardTitle = "Judul kartu"')
    expect(code).toContain('verticalArrangement = Arrangement.spacedBy(AppTokens.spaceSm.dp),')
    expect(code).toContain('.background(AppTokens.colorPrimary, RoundedCornerShape(AppTokens.radiusMd.dp))')
    expect(code).toContain('.border(1.dp, AppTokens.colorBorder, RoundedCornerShape(AppTokens.radiusMd.dp))')
    expect(code).toContain('.padding(start = AppTokens.spaceLg.dp, top = AppTokens.spaceLg.dp, end = AppTokens.spaceLg.dp, bottom = AppTokens.spaceLg.dp)')
    expect(code).toContain('text = AppTokens.labelCardTitle,')
    expect(code).toContain('fontSize = AppTokens.fontBody.sp,')
    expect(balanced(code)).toBe(true)
  })

  it('free positioning uses Box + offset', () => {
    const code = generateCompose(node(50), doc)
    expect(code).toContain('Box(')
    expect(code).toContain('.offset(x = 30.dp, y = 40.dp)')
    expect(code).toContain('Brush.verticalGradient(0f to Color(0xFFFFFFFF), 1f to Color(0xFF000000))')
  })
})

describe('registry, store and highlighter', () => {
  it('registers the five generators in order', () => {
    expect(getGenerators().map((g) => g.id)).toEqual(['css', 'tailwind', 'react', 'swiftui', 'compose'])
    expect(getGenerators().map((g) => g.language)).toEqual(['css', 'html', 'jsx', 'swift', 'kotlin'])
    expect(getGenerator('react')?.label).toBe('React')
  })

  it('persists the chosen generator', () => {
    const storage = memoryStorage()
    const s = createDevModeStore({ storage })
    expect(s.getState().codeGenerator).toBe('css')
    s.getState().setCodeGenerator('swiftui')
    expect(storage.getItem(storageKeys.codeGenerator)).toBe('"swiftui"')
    expect(createDevModeStore({ storage }).getState().codeGenerator).toBe('swiftui')
  })

  it('highlights per language and keeps the text intact', () => {
    for (const g of getGenerators()) {
      const code = g.generate(node(40), doc)
      const spans = tokenize(code, g.language)
      expect(spans.map((s) => s.text).join('')).toBe(code)
      const lines = highlightLines(code, g.language)
      expect(lines.map((l) => l.map((s) => s.text).join('')).join('\n')).toBe(code.replace(/\n$/, ''))
    }
    const css = tokenize('.a {\n  color: #fff; /* x */\n}', 'css')
    expect(css.find((s) => s.text === 'color')?.cls).toBe('prop')
    expect(css.find((s) => s.text === '#fff')?.cls).toBe('number')
    expect(css.find((s) => s.text === '/* x */')?.cls).toBe('comment')
    const kt = tokenize('fun A() { Text(text = "x") }', 'kotlin')
    expect(kt.find((s) => s.text === 'fun')?.cls).toBe('keyword')
    expect(kt.find((s) => s.text === '"x"')?.cls).toBe('string')
  })
})

describe('sample document (smoke)', () => {
  const sample = parseFigcraft(new Uint8Array(readFileSync(SAMPLE)), 'dashboard-mobil.figcraft').document
  const topFrames = sample.pages.flatMap((p) => (getNode(sample, p)?.children ?? []).map((id) => getNode(sample, id)!)).filter(Boolean)

  it('runs every generator on every top-level frame', () => {
    expect(topFrames.length).toBeGreaterThan(0)
    for (const f of topFrames) {
      for (const g of getGenerators()) {
        const out = g.generate(f, sample)
        expect(out.trim().length, `${g.id} ${f.name}`).toBeGreaterThan(0)
        if (g.id === 'css') expect(balanced(out, ''), `css ${f.name}`).toBe(true)
        if (g.id === 'swiftui' || g.id === 'compose') expect(balanced(out), `${g.id} ${f.name}`).toBe(true)
        if (g.id === 'react') parsesAsTsx(out)
      }
    }
  })

  it('uses the text tokens of the sample', () => {
    const label = Object.values(sample.nodes).find((n) => n.name === 'Label No Order')!
    expect(generateCss(label, sample)).toContain('Text token: Label field / Field/No. Order')
    expect(generateSwiftUI(label, sample)).toContain('Text(Theme.fieldNoOrder)')
    expect(generateCompose(label, sample)).toContain('text = AppTokens.fieldNoOrder,')
    expect(generateReact(label, sample)).toContain('data-token="Field/No. Order"')
  })
})
