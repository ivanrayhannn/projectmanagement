import type { FigDocument, FigNode } from '../model/types'
import { buildMarkup, printJsx } from './markup'
import { buildTree, headerNote, pascalCase } from './shared'
import type { GenerateOptions, Generator } from './types'
import { newWebCtx, rootVars, safeComment } from './web'

// React: a function component returning JSX with Tailwind classes (same classes as the Tailwind
// generator). Instances are expanded inline with a comment naming the component and its props.
// Tokens are CSS variables; their definitions are listed as a comment to paste in global CSS.

export function generateReact(node: FigNode, doc: FigDocument, opts: GenerateOptions = {}): string {
  const root = buildTree(node, doc)
  const ctx = newWebCtx(opts.colorFormat)
  const el = buildMarkup(root, ctx)
  const jsx = printJsx(el, 2)
  const name = pascalCase(root.name, 'Layer')
  const lines: string[] = [`// ${safeComment(headerNote(root))}`]
  const vars = rootVars(ctx)
  if (vars.length) {
    lines.push('// Design tokens (add to your global CSS):')
    for (const v of vars) lines.push(`// ${v}`)
  }
  lines.push('', `export function ${name}() {`, '  return (', ...jsx, '  )', '}')
  return lines.join('\n') + '\n'
}

export const reactGenerator: Generator = {
  id: 'react',
  label: 'React',
  language: 'jsx',
  generate: generateReact,
}
