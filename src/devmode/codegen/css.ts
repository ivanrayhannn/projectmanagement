import type { FigDocument, FigNode } from '../model/types'
import { buildTree, headerNote, instanceSummary, textOf, tokenOf, walkTree, type CodeNode } from './shared'
import type { GenerateOptions, Generator } from './types'
import { newWebCtx, rootVars, safeComment, webDecls, type WebCtx } from './web'

// Plain CSS: one class per layer (named from the layer name), for the node and all its descendants.
// Bound tokens become var(--token) with a :root block defining the ones used.

function ruleFor(n: CodeNode, ctx: WebCtx): string[] {
  const lines: string[] = []
  const notes: string[] = []
  if (n.kind === 'text') {
    const text = textOf(n)
    notes.push(`"${safeComment(text.length > 80 ? `${text.slice(0, 80)}…` : text)}"`)
    const token = tokenOf(n, 'characters')
    if (token) notes.push(`Text token: ${safeComment(token.collection ? `${token.collection} / ${token.tokenName}` : token.tokenName)}`)
  }
  const inst = instanceSummary(n)
  if (inst) notes.push(`Instance: ${safeComment(inst)}`)
  if (n.kind === 'vector') notes.push('Vector: export as SVG')
  if (n.kind === 'group') notes.push('Group')
  for (const note of notes) lines.push(`/* ${note} */`)
  lines.push(`.${n.slug} {`)
  for (const d of webDecls(n, ctx)) lines.push(`  ${d.prop}: ${d.value};`)
  lines.push('}')
  return lines
}

export function generateCss(node: FigNode, doc: FigDocument, opts: GenerateOptions = {}): string {
  const root = buildTree(node, doc)
  const ctx = newWebCtx(opts.colorFormat)
  const blocks: string[] = []
  walkTree(root, (n) => blocks.push(ruleFor(n, ctx).join('\n')))
  const vars = rootVars(ctx)
  const head = `/* ${safeComment(headerNote(root))} */`
  return [head, ...(vars.length ? [vars.join('\n')] : []), ...blocks].join('\n\n') + '\n'
}

export const cssGenerator: Generator = {
  id: 'css',
  label: 'CSS',
  language: 'css',
  generate: generateCss,
}
