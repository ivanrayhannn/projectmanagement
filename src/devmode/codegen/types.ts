import type { ColorFormat } from '../inspect/color'
import type { FigDocument, FigNode } from '../model/types'

export type CodeLanguage = 'css' | 'html' | 'jsx' | 'swift' | 'kotlin'

export interface GenerateOptions {
  /** Colour notation for CSS-like output (CSS, Tailwind, React). Native targets ignore it. */
  colorFormat?: ColorFormat
}

/** A code generator: pure function from a node (and its subtree) to source text. */
export interface Generator {
  id: string
  label: string
  /** Language used for syntax highlighting. */
  language: CodeLanguage
  generate(node: FigNode, doc: FigDocument, opts?: GenerateOptions): string
}
