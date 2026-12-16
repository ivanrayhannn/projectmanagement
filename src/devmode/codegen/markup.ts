import { declsToClasses } from './tailwind'
import { fmt, instanceSummary, textOf, tokenOf, vectorPath, type CodeNode } from './shared'
import { safeComment, vectorFill, vectorStroke, webDecls, type WebCtx } from './web'

// Element tree shared by the Tailwind (HTML) and React (JSX) generators.

export interface El {
  tag: string
  classes: string[]
  /** Attribute name (HTML spelling) -> value. */
  attrs: [string, string][]
  text?: string
  children: El[]
  /** Comment printed as the element's first child (instances) or before it. */
  comment?: string
}

export function buildMarkup(n: CodeNode, ctx: WebCtx): El {
  const classes = declsToClasses(webDecls(n, ctx))
  const inst = instanceSummary(n)
  const comment = inst ? `Instance: ${safeComment(inst)}` : undefined
  if (n.kind === 'vector') {
    const path = vectorPath(n.node.network)
    const stroke = vectorStroke(n, ctx)
    const attrs: [string, string][] = [['d', path || `M0 0H${fmt(n.width)}V${fmt(n.height)}H0Z`], ['fill', vectorFill(n, ctx)]]
    if (stroke && !n.data.appearance.fills.some((f) => f.visible)) attrs.push(['stroke', stroke.color], ['stroke-width', stroke.width])
    return {
      tag: 'svg',
      classes,
      attrs: [['width', fmt(n.width)], ['height', fmt(n.height)], ['viewBox', `0 0 ${fmt(n.width)} ${fmt(n.height)}`], ['fill', 'none'], ['aria-hidden', 'true']],
      children: [{ tag: 'path', classes: [], attrs, children: [] }],
      comment,
    }
  }
  if (n.kind === 'text') {
    const token = tokenOf(n, 'characters')
    const attrs: [string, string][] = token ? [['data-token', token.tokenName]] : []
    return { tag: 'p', classes, attrs, text: textOf(n), children: [], comment }
  }
  return {
    tag: 'div',
    classes,
    attrs: [],
    children: n.children.map((c) => buildMarkup(c, ctx)),
    comment,
  }
}

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escAttr = (s: string) => escHtml(s).replace(/"/g, '&quot;')
const ind = (l: number) => '  '.repeat(l)

export function printHtml(el: El, level: number): string[] {
  const attrs = [...(el.classes.length ? [['class', el.classes.join(' ')]] : []), ...el.attrs].map(([k, v]) => ` ${k}="${escAttr(v)}"`).join('')
  const open = `${ind(level)}<${el.tag}${attrs}>`
  const out: string[] = []
  if (el.comment) out.push(`${ind(level)}<!-- ${el.comment.replace(/--/g, '-')} -->`)
  if (el.text != null) {
    out.push(`${open}${escHtml(el.text).replace(/\n/g, '<br>')}</${el.tag}>`)
    return out
  }
  if (!el.children.length) {
    out.push(el.tag === 'path' ? `${ind(level)}<path${attrs} />` : `${open}</${el.tag}>`)
    return out
  }
  out.push(open)
  for (const c of el.children) out.push(...printHtml(c, level + 1))
  out.push(`${ind(level)}</${el.tag}>`)
  return out
}

const JSX_ATTR: Record<string, string> = { class: 'className', 'stroke-width': 'strokeWidth', 'fill-rule': 'fillRule', 'clip-rule': 'clipRule', viewbox: 'viewBox' }

/** JSX text child: plain when safe, else a string expression. */
export function jsxText(s: string): string {
  if (s === '') return ''
  if (/[{}<>&\n\r\t"']|^\s|\s$/.test(s)) return `{${JSON.stringify(s)}}`
  return s
}

export function printJsx(el: El, level: number): string[] {
  const attrs = [...(el.classes.length ? [['class', el.classes.join(' ')]] : []), ...el.attrs]
    .map(([k, v]) => ` ${JSX_ATTR[k] ?? k}=${/["\\\n{}]/.test(v) ? `{${JSON.stringify(v)}}` : `"${v}"`}`)
    .join('')
  const comment = el.comment ? `${ind(level + 1)}{/* ${el.comment} */}` : undefined
  if (el.text != null) {
    const text = jsxText(el.text)
    if (!comment) return [`${ind(level)}<${el.tag}${attrs}>${text}</${el.tag}>`]
    return [`${ind(level)}<${el.tag}${attrs}>`, comment, `${ind(level + 1)}${text}`, `${ind(level)}</${el.tag}>`]
  }
  if (!el.children.length && !comment) return [`${ind(level)}<${el.tag}${attrs} />`]
  const out = [`${ind(level)}<${el.tag}${attrs}>`]
  if (comment) out.push(comment)
  for (const c of el.children) out.push(...printJsx(c, level + 1))
  out.push(`${ind(level)}</${el.tag}>`)
  return out
}
