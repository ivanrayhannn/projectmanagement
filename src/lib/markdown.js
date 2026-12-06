// The small Markdown subset of issue descriptions, parsed to plain data (no HTML), so text typed by a
// user can never inject markup. Blocks: paragraphs (blank line between), "- " bullet lists,
// "1. " numbered lists, "### " headings. Inline: **bold**, _italic_ (or *italic*), `code`,
// [label](https://link), @member (a member id after a space or at the start). Only http(s) and
// mailto links are kept; any other target stays plain text.

const SAFE_URL = /^(https?:\/\/|mailto:)[^\s]+$/i

// A mention: @ and a member id, at the start or after a space (so e-mail addresses are left alone).
export const MENTION = /(?<=^|\s)@([a-z][a-z0-9_.-]*)/g

// Inline tokens of one line: { type: 'text' | 'strong' | 'em' | 'code', text }, { type: 'link', text, href }
// or { type: 'mention', id, text } (the renderer decides whether the id is a known member).
export function parseInline(text) {
  const tokens = []
  const pattern = /(\*\*([^*]+)\*\*)|(`([^`]+)`)|(\[([^\]]+)\]\(([^)\s]+)\))|(_([^_]+)_)|(\*([^*]+)\*)|((?<=^|\s)@([a-z][a-z0-9_.-]*[a-z0-9]))/g
  let last = 0
  let match
  while ((match = pattern.exec(text))) {
    if (match.index > last) tokens.push({ type: 'text', text: text.slice(last, match.index) })
    if (match[1]) tokens.push({ type: 'strong', text: match[2] })
    else if (match[3]) tokens.push({ type: 'code', text: match[4] })
    else if (match[5]) {
      tokens.push(SAFE_URL.test(match[7]) ? { type: 'link', text: match[6], href: match[7] } : { type: 'text', text: match[0] })
    } else if (match[8]) tokens.push({ type: 'em', text: match[9] })
    else if (match[10]) tokens.push({ type: 'em', text: match[11] })
    else tokens.push({ type: 'mention', id: match[13], text: match[12] })
    last = pattern.lastIndex
  }
  if (last < text.length) tokens.push({ type: 'text', text: text.slice(last) })
  return tokens
}

const BULLET = /^\s*[-*]\s+(.*)$/
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/
const HEADING = /^#{1,3}\s+(.*)$/

/**
 * Blocks of a description: { type: 'p', lines: [inline[]] }, { type: 'ul' | 'ol', items: [inline[]] },
 * { type: 'h', text: inline[] }. Lines inside a paragraph stay separate (shown with a line break).
 */
export function parseMarkdown(source = '') {
  const blocks = []
  let current = null
  const close = () => {
    if (current) blocks.push(current)
    current = null
  }
  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim()) {
      close()
      continue
    }
    const bullet = line.match(BULLET)
    const numbered = !bullet && line.match(NUMBERED)
    const heading = !bullet && !numbered && line.match(HEADING)
    if (bullet || numbered) {
      const type = bullet ? 'ul' : 'ol'
      if (current?.type !== type) {
        close()
        current = { type, items: [] }
      }
      current.items.push(parseInline((bullet ?? numbered)[1]))
    } else if (heading) {
      close()
      blocks.push({ type: 'h', text: parseInline(heading[1]) })
    } else {
      if (current?.type !== 'p') {
        close()
        current = { type: 'p', lines: [] }
      }
      current.lines.push(parseInline(line.trim()))
    }
  }
  close()
  return blocks
}

/** Plain text of a description, for previews and screen reader labels. */
export function markdownToText(source = '') {
  return parseMarkdown(source)
    .map(block => {
      const join = tokens => tokens.map(t => t.text).join('')
      if (block.type === 'p') return block.lines.map(join).join(' ')
      if (block.type === 'h') return join(block.text)
      return block.items.map(join).join('; ')
    })
    .join(' ')
}

/**
 * Formatting a selection in a textarea, as the toolbar does it. Returns the new value and the
 * selection to restore. `kind`: bold, italic, code, link, ul, ol.
 */
export function applyFormat(value, start, end, kind) {
  const selected = value.slice(start, end)
  const wrap = (before, after, placeholder) => {
    const inner = selected || placeholder
    const next = value.slice(0, start) + before + inner + after + value.slice(end)
    return { value: next, start: start + before.length, end: start + before.length + inner.length }
  }
  if (kind === 'bold') return wrap('**', '**', 'bold text')
  if (kind === 'italic') return wrap('_', '_', 'italic text')
  if (kind === 'code') return wrap('`', '`', 'code')
  if (kind === 'link') {
    const label = selected || 'link text'
    const next = value.slice(0, start) + `[${label}](https://)` + value.slice(end)
    // Select the URL part, ready to paste over.
    const urlStart = start + label.length + 3
    return { value: next, start: urlStart, end: urlStart + 8 }
  }
  // Lists: prefix every line the selection touches.
  const lineStart = value.lastIndexOf('\n', start - 1) + 1
  const lineEndAt = value.indexOf('\n', end)
  const lineEnd = lineEndAt === -1 ? value.length : lineEndAt
  const lines = value.slice(lineStart, lineEnd).split('\n')
  const marked = lines.every(l => (kind === 'ul' ? BULLET : NUMBERED).test(l))
  const nextLines = marked
    ? lines.map(l => l.replace(kind === 'ul' ? /^\s*[-*]\s+/ : /^\s*\d+[.)]\s+/, ''))
    : lines.map((l, i) => (kind === 'ul' ? '- ' : `${i + 1}. `) + l.replace(/^\s*([-*]|\d+[.)])\s+/, ''))
  const block = nextLines.join('\n')
  return { value: value.slice(0, lineStart) + block + value.slice(lineEnd), start: lineStart, end: lineStart + block.length }
}

/** Ids mentioned in a text (each once, in order of first mention). */
export function mentionedIds(text = '') {
  return [...new Set([...text.matchAll(MENTION)].map(m => m[1].replace(/[._-]+$/, '')))]
}

/**
 * The mention being typed at the caret: { query, start } where `start` is the index of the @, or null.
 * "Hi @ba|" → { query: 'ba', start: 3 }.
 */
export function mentionAt(value, caret) {
  const before = value.slice(0, caret)
  const match = before.match(/(?:^|\s)@([a-z0-9_.-]*)$/i)
  return match ? { query: match[1].toLowerCase(), start: caret - match[1].length - 1 } : null
}
