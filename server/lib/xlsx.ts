import { strFromU8, unzipSync } from 'fflate'

// Cell values of an .xlsx workbook, for imports on the server. Reads only what an import needs
// (sheet names and visibility, shared strings, cell values), the same way the browser reader
// src/lib/xlsx/read.js does: numbers stay numbers, booleans become TRUE / FALSE, empty cells are
// skipped. Shapes, styles and formulas are ignored (a formula cell gives its cached value).

export type CellValue = string | number
export type Sheet = { name: string; hidden: boolean; rows: CellValue[][] }

/** Uncompressed size we are willing to inflate: a small .xlsx can hide a very large sheet. */
const MAX_UNZIPPED = 64 * 1024 * 1024

export class WorkbookError extends Error {}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }
const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (_, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()],
  )

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of tag.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) out[m[1].replace(/^\w+:/, '')] = decode(m[2])
  return out
}

// Text of every <t> in a fragment, without phonetic runs (<rPh>).
const texts = (xml: string) =>
  [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g)]
    .map(m => decode(m[1] ?? ''))
    .join('')

function columnIndex(ref: string): number | null {
  const m = /^([A-Z]+)\d*$/.exec(ref)
  if (!m) return null
  let col = 0
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64)
  return col - 1
}

function resolve(target: string) {
  if (target.startsWith('/')) return target.slice(1)
  const parts = ['xl']
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.') parts.push(seg)
  }
  return parts.join('/')
}

function sheetRows(xml: string, strings: string[]): CellValue[][] {
  const rows: CellValue[][] = []
  let nextRow = 0
  for (const row of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const r = Number(attributes(row[1]).r)
    const index = Number.isInteger(r) && r > 0 ? r - 1 : nextRow
    nextRow = index + 1
    let nextCol = 0
    for (const c of (row[2] ?? '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const attrs = attributes(c[1])
      const col = attrs.r ? columnIndex(attrs.r) : nextCol
      if (col === null) continue
      nextCol = col + 1
      const body = c[2] ?? ''
      const raw = decode(/<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1] ?? '')
      let value: CellValue
      if (attrs.t === 'inlineStr') value = texts(body)
      else if (attrs.t === 's') value = strings[Number(raw)] ?? ''
      else if (attrs.t === 'b') value = raw === '1' ? 'TRUE' : 'FALSE'
      else if (attrs.t === 'str' || attrs.t === 'e') value = raw
      else if (raw === '') value = ''
      else value = Number.isFinite(Number(raw)) ? Number(raw) : raw
      if (value === '') continue
      ;(rows[index] ??= [])[col] = value
    }
  }
  return Array.from(rows, r => r ?? [])
}

/** Every sheet of the workbook with its cell values. Throws WorkbookError with a readable message. */
export function readWorkbook(bytes: Uint8Array): Sheet[] {
  let files: Record<string, Uint8Array>
  let inflated = 0
  try {
    files = unzipSync(bytes, {
      filter: file => {
        const wanted = file.name === 'xl/workbook.xml' || file.name === 'xl/_rels/workbook.xml.rels' || file.name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/[^/]+\.xml$/.test(file.name)
        if (wanted) inflated += file.originalSize
        if (inflated > MAX_UNZIPPED) throw new WorkbookError('This workbook is too large to import. Keep it under 64 MB unzipped.')
        return wanted
      },
    })
  } catch (error) {
    if (error instanceof WorkbookError) throw error
    throw new WorkbookError('This file is not an Excel workbook (.xlsx). Old .xls files must be saved as .xlsx first.')
  }
  if (!files['xl/workbook.xml']) throw new WorkbookError('This file is not an Excel workbook (.xlsx).')

  const strings = files['xl/sharedStrings.xml']
    ? [...strFromU8(files['xl/sharedStrings.xml']).matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map(m => texts(m[1] ?? ''))
    : []
  const rels = new Map<string, string>()
  if (files['xl/_rels/workbook.xml.rels']) {
    for (const m of strFromU8(files['xl/_rels/workbook.xml.rels']).matchAll(/<(?:\w+:)?Relationship\b([^>]*?)\/?>/g)) {
      const a = attributes(m[1])
      if (a.Id && a.Target) rels.set(a.Id, resolve(a.Target))
    }
  }
  return [...strFromU8(files['xl/workbook.xml']).matchAll(/<(?:\w+:)?sheet\b([^>]*?)\/?>/g)].map(m => {
    const a = attributes(m[1])
    const path = rels.get(a.id)
    const xml = path && files[path] ? strFromU8(files[path]) : ''
    return { name: a.name ?? '', hidden: a.state === 'hidden' || a.state === 'veryHidden', rows: xml ? sheetRows(xml, strings) : [] }
  })
}
