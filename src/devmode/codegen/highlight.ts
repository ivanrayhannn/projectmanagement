import type { CodeLanguage } from './types'

// Lightweight regex syntax highlighter for the Code tab. Produces token spans per line; no DOM.

export type TokenClass =
  | 'comment' | 'string' | 'number' | 'keyword' | 'tag' | 'attr' | 'prop' | 'selector'
  | 'func' | 'type' | 'var' | 'punct' | 'plain'

export interface Span { text: string; cls: TokenClass }

type Rule = [RegExp, TokenClass]

const NUM = /-?(?:\d+\.?\d*|\.\d+)(?:px|em|rem|%|deg|s|ms|f|dp|sp)?\b/
const DQ = /"(?:[^"\\\n]|\\.)*"/
const SQ = /'(?:[^'\\\n]|\\.)*'/

const RULES: Record<CodeLanguage, Rule[]> = {
  css: [
    [/\/\*[\s\S]*?(?:\*\/|$)/, 'comment'],
    [DQ, 'string'],
    [SQ, 'string'],
    [/--[\w-]+/, 'var'],
    [/@[\w-]+/, 'keyword'],
    [/(?:^|(?<=\n))[ \t]*[.#:]?[\w-]+(?:[\w\-.#:]*)(?=\s*\{)/, 'selector'],
    [/[\w-]+(?=\s*:(?!:))/, 'prop'],
    [/#[0-9a-fA-F]{3,8}\b/, 'number'],
    [/[\w-]+(?=\()/, 'func'],
    [NUM, 'number'],
    [/[{}():;,]/, 'punct'],
  ],
  html: [
    [/<!--[\s\S]*?(?:-->|$)/, 'comment'],
    [/<\/?[A-Za-z][\w:-]*|\/?>/, 'tag'],
    [/[\w:-]+(?==)/, 'attr'],
    [DQ, 'string'],
    [SQ, 'string'],
  ],
  jsx: [
    [/\/\/[^\n]*/, 'comment'],
    [/\/\*[\s\S]*?(?:\*\/|$)/, 'comment'],
    [/<\/?[A-Za-z][\w.:-]*|\/?>/, 'tag'],
    [/\b(?:export|default|function|return|const|let|var|import|from|if|else|null|true|false|undefined)\b/, 'keyword'],
    [/[\w:-]+(?==)/, 'attr'],
    [DQ, 'string'],
    [SQ, 'string'],
    [/`(?:[^`\\]|\\.)*`/, 'string'],
    [/\b[A-Z]\w*/, 'type'],
    [NUM, 'number'],
    [/[{}()]/, 'punct'],
  ],
  swift: [
    [/\/\/[^\n]*/, 'comment'],
    [/\/\*[\s\S]*?(?:\*\/|$)/, 'comment'],
    [DQ, 'string'],
    [/\b(?:import|struct|enum|class|var|let|static|some|func|return|private|public|true|false|nil)\b/, 'keyword'],
    [/\b[A-Z]\w*/, 'type'],
    [/\.[a-z]\w*/, 'func'],
    [NUM, 'number'],
    [/[{}()[\]]/, 'punct'],
  ],
  kotlin: [
    [/\/\/[^\n]*/, 'comment'],
    [/\/\*[\s\S]*?(?:\*\/|$)/, 'comment'],
    [DQ, 'string'],
    [/@\w+/, 'keyword'],
    [/\b(?:fun|val|var|const|object|class|import|package|return|to|true|false|null)\b/, 'keyword'],
    [/\b[A-Z]\w*/, 'type'],
    [/\b[a-z]\w*(?=\s*=[^=])/, 'attr'],
    [/\.[a-z]\w*/, 'func'],
    [NUM, 'number'],
    [/[{}()[\]]/, 'punct'],
  ],
}

const compiled = new Map<CodeLanguage, { re: RegExp; classes: TokenClass[] }>()

function compile(lang: CodeLanguage) {
  let c = compiled.get(lang)
  if (!c) {
    const rules = RULES[lang] ?? []
    const re = new RegExp(rules.map(([r]) => `(${r.source})`).join('|'), 'g')
    c = { re, classes: rules.map(([, cls]) => cls) }
    compiled.set(lang, c)
  }
  return c
}

/** Tokenize the whole text (so block comments spanning lines work). */
export function tokenize(code: string, lang: CodeLanguage): Span[] {
  const { re, classes } = compile(lang)
  const out: Span[] = []
  let last = 0
  re.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(code))) {
    if (m[0] === '') {
      re.lastIndex++
      continue
    }
    if (m.index > last) out.push({ text: code.slice(last, m.index), cls: 'plain' })
    // Rules contain no capturing groups of their own, so group i+1 belongs to rule i.
    let cls: TokenClass = 'plain'
    for (let i = 0; i < classes.length; i++) {
      if (m[i + 1] !== undefined) {
        cls = classes[i]
        break
      }
    }
    out.push({ text: m[0], cls })
    last = m.index + m[0].length
  }
  if (last < code.length) out.push({ text: code.slice(last), cls: 'plain' })
  return out
}

/** Highlighted spans grouped by line (a trailing newline does not add an empty line). */
export function highlightLines(code: string, lang: CodeLanguage): Span[][] {
  const text = code.endsWith('\n') ? code.slice(0, -1) : code
  const lines: Span[][] = [[]]
  for (const span of tokenize(text, lang)) {
    const parts = span.text.split('\n')
    parts.forEach((p, i) => {
      if (i > 0) lines.push([])
      if (p) lines[lines.length - 1].push({ text: p, cls: span.cls })
    })
  }
  return lines
}
