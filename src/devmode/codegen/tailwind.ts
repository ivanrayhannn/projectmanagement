import type { FigDocument, FigNode } from '../model/types'
import { buildMarkup, printHtml } from './markup'
import { buildTree, headerNote } from './shared'
import type { GenerateOptions, Generator } from './types'
import { newWebCtx, rootVars, safeComment, type Decl } from './web'

// Tailwind: HTML with utility classes. Values are arbitrary (w-[320px], bg-[#C8102E]) so the output
// matches the design exactly. Tokens use the CSS-variable approach: bg-[color:var(--color-primary)],
// with the variables defined once in a <style>:root{...}</style> block (React output uses the same
// classes and lists the variables in a comment).

/** Arbitrary value: spaces become underscores (Tailwind's escape for spaces). */
const arb = (v: string) => v.trim().replace(/\s*,\s*/g, ',').replace(/\s+/g, '_')

/** Type hint for var() values, which Tailwind cannot infer (text-[...] is size or colour). */
function hinted(d: Decl, v = d.value): string {
  if (v.startsWith('var(')) {
    if (d.kind === 'color') return `color:${v}`
    if (d.kind === 'length') return `length:${v}`
    if (d.kind === 'number') return `number:${v}`
  }
  return arb(v)
}

const sized = (prefix: string, v: string, hint?: 'length') => {
  if (v === '0') return `${prefix}-0`
  return `${prefix}-[${hint && v.startsWith('var(') ? `${hint}:` : ''}${arb(v)}]`
}

/** Split a CSS value on top-level spaces (keeps "rgb(1, 2, 3)" and "calc(a / b)" together). */
export function splitTop(v: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of v.trim()) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ' ' && depth === 0) {
      if (cur) out.push(cur)
      cur = ''
    } else cur += ch
  }
  if (cur) out.push(cur)
  return out
}

function boxClasses(prefix: 'p' | 'border' | 'rounded', v: string): string[] {
  const parts = splitTop(v)
  const [t, r = t, b = t, l = r] = parts
  if (prefix === 'rounded') {
    if (parts.length === 1) return [sized('rounded', t, 'length')]
    return [sized('rounded-tl', t, 'length'), sized('rounded-tr', r, 'length'), sized('rounded-br', b, 'length'), sized('rounded-bl', l, 'length')]
  }
  const side = (s: string) => (prefix === 'p' ? `p${s}` : `border-${s}`)
  if (t === r && r === b && b === l) return [sized(prefix, t, 'length')]
  if (t === b && r === l) return [sized(side('y'), t, 'length'), sized(side('x'), r, 'length')]
  return [sized(side('t'), t, 'length'), sized(side('r'), r, 'length'), sized(side('b'), b, 'length'), sized(side('l'), l, 'length')]
}

const JUSTIFY: Record<string, string> = { 'flex-start': 'justify-start', center: 'justify-center', 'flex-end': 'justify-end', 'space-between': 'justify-between' }
const ITEMS: Record<string, string> = { 'flex-start': 'items-start', center: 'items-center', 'flex-end': 'items-end', stretch: 'items-stretch', baseline: 'items-baseline' }
const WEIGHTS: Record<string, string> = {
  '100': 'font-thin', '200': 'font-extralight', '300': 'font-light', '400': 'font-normal', '500': 'font-medium',
  '600': 'font-semibold', '700': 'font-bold', '800': 'font-extrabold', '900': 'font-black',
}

function lineClasses(kind: 'border' | 'outline', v: string): string[] {
  const [w, style, ...rest] = splitTop(v)
  const color = rest.join(' ')
  const out = kind === 'outline' ? ['outline'] : []
  out.push(sized(kind, w, 'length'))
  if (style === 'dashed') out.push(`${kind}-dashed`)
  out.push(`${kind}-[${color.startsWith('var(') ? `color:${color}` : arb(color)}]`)
  return out
}

/** Tailwind classes for CSS declarations. Unknown properties use arbitrary properties: [prop:value]. */
export function declsToClasses(decls: Decl[]): string[] {
  const out: string[] = []
  for (const d of decls) {
    const v = d.value
    switch (d.prop) {
      case 'position': out.push(v); break
      case 'left': out.push(sized('left', v)); break
      case 'top': out.push(sized('top', v)); break
      case 'display': out.push(v === 'grid' ? 'grid' : 'flex'); break
      case 'flex-direction': out.push(v === 'column' ? 'flex-col' : 'flex-row'); break
      case 'flex-wrap': out.push('flex-wrap'); break
      case 'justify-content': out.push(JUSTIFY[v] ?? `[justify-content:${arb(v)}]`); break
      case 'align-items': out.push(ITEMS[v] ?? `[align-items:${arb(v)}]`); break
      case 'gap': out.push(sized('gap', v, 'length')); break
      case 'row-gap': out.push(sized('gap-y', v, 'length')); break
      case 'column-gap': out.push(sized('gap-x', v, 'length')); break
      case 'padding': out.push(...boxClasses('p', v)); break
      case 'width': out.push(v === 'fit-content' ? 'w-fit' : sized('w', v, 'length')); break
      case 'height': out.push(v === 'fit-content' ? 'h-fit' : sized('h', v, 'length')); break
      case 'min-width': out.push(sized('min-w', v)); break
      case 'max-width': out.push(sized('max-w', v)); break
      case 'min-height': out.push(sized('min-h', v)); break
      case 'max-height': out.push(sized('max-h', v)); break
      case 'flex': out.push(v === '1 1 0' ? 'flex-1' : `flex-[${arb(v)}]`); break
      case 'align-self': out.push(v === 'stretch' ? 'self-stretch' : `self-${v}`); break
      case 'flex-shrink': out.push(v === '0' ? 'shrink-0' : `shrink-[${v}]`); break
      case 'box-sizing': break // Tailwind's preflight already sets border-box everywhere
      case 'background-color': out.push(`bg-[${hinted(d)}]`); break
      case 'background-image': out.push(`bg-[${arb(v)}]`); break
      case 'border': out.push(...lineClasses('border', v)); break
      case 'outline': out.push(...lineClasses('outline', v)); break
      case 'outline-offset': out.push(`outline-offset-[${arb(v)}]`); break
      case 'border-style': out.push(`border-${v}`); break
      case 'border-color': out.push(`border-[${hinted(d)}]`); break
      case 'border-width': out.push(...boxClasses('border', v)); break
      case 'border-radius': out.push(...(v === '50%' ? ['rounded-full'] : boxClasses('rounded', v))); break
      case 'overflow': out.push(`overflow-${v}`); break
      case 'opacity': out.push(`opacity-[${hinted(d)}]`); break
      case 'mix-blend-mode': out.push(`mix-blend-${v}`); break
      case 'box-shadow': out.push(`shadow-[${arb(v)}]`); break
      case 'filter': {
        const m = /^blur\((.+)\)$/.exec(v)
        out.push(m ? `blur-[${m[1]}]` : `[filter:${arb(v)}]`)
        break
      }
      case 'backdrop-filter': {
        const m = /^blur\((.+)\)$/.exec(v)
        out.push(m ? `backdrop-blur-[${m[1]}]` : `[backdrop-filter:${arb(v)}]`)
        break
      }
      case 'transform': {
        const m = /^rotate\((.+)\)$/.exec(v)
        out.push(m ? `rotate-[${m[1]}]` : `[transform:${arb(v)}]`)
        break
      }
      case 'font-family': {
        const fam = /^"([^"]+)"/.exec(v)?.[1]
        out.push(fam ? `font-['${fam.replace(/'/g, '').replace(/\s+/g, '_')}']` : `[font-family:${arb(v)}]`)
        break
      }
      case 'font-style': out.push(v === 'italic' ? 'italic' : 'not-italic'); break
      case 'font-weight': out.push(WEIGHTS[v] ?? `font-[${v}]`); break
      case 'font-size': out.push(`text-[${v.startsWith('var(') ? `length:${v}` : arb(v)}]`); break
      case 'line-height': out.push(v === 'normal' ? 'leading-normal' : `leading-[${arb(v)}]`); break
      case 'letter-spacing': out.push(`tracking-[${arb(v)}]`); break
      case 'text-align': out.push(`text-${v}`); break
      case 'text-transform': out.push(v); break
      case 'text-decoration': out.push(v === 'line-through' ? 'line-through' : 'underline'); break
      case 'color': out.push(`text-[${v.startsWith('var(') ? `color:${v}` : arb(v)}]`); break
      case 'white-space': out.push(`whitespace-${v}`); break
      default: out.push(`[${d.prop}:${arb(v)}]`)
    }
  }
  return out
}

/** `<style>` block with the CSS variables of the tokens used, or nothing. */
export function tokenStyleLines(lines: string[]): string[] {
  return lines.length ? ['<style>', ...lines.map((l) => `  ${l}`), '</style>'] : []
}

export function generateTailwind(node: FigNode, doc: FigDocument, opts: GenerateOptions = {}): string {
  const root = buildTree(node, doc)
  const ctx = newWebCtx(opts.colorFormat)
  const el = buildMarkup(root, ctx)
  const body = printHtml(el, 0)
  const head = `<!-- ${safeComment(headerNote(root)).replace(/--/g, '-')} -->`
  return [head, ...tokenStyleLines(rootVars(ctx)), ...body].join('\n') + '\n'
}

export const tailwindGenerator: Generator = {
  id: 'tailwind',
  label: 'Tailwind',
  language: 'html',
  generate: generateTailwind,
}
