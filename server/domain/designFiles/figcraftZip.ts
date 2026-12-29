import { createHash } from 'node:crypto'
import { strToU8, unzipSync, zipSync } from 'fflate'

// Checks on uploaded design files. A .figcraft is a zip holding document.json (the document) and
// usually thumbnail.png. A Figma .fig is a zip holding canvas.fig, or in older files a bare
// fig-kiwi canvas. The bytes decide what a file is; its name's extension is never trusted.

/** Largest design file accepted, upload or save (bytes). */
export const MAX_DESIGN_FILE_BYTES = 50 * 1024 * 1024
/** Largest document.json read out of a .figcraft (bytes, uncompressed), against zip bombs. */
export const MAX_DOCUMENT_JSON_BYTES = 256 * 1024 * 1024
/** Largest thumbnail.png kept for the Home grid (bytes); a larger one is not stored. */
export const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

export const sha256Hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const isZip = (bytes: Uint8Array) => bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
const isKiwi = (bytes: Uint8Array) => Buffer.from(bytes.subarray(0, 8)).toString('latin1') === 'fig-kiwi'

/** Names of the entries in a zip, without inflating them; null when it is not a readable zip. */
function zipEntries(bytes: Uint8Array): string[] | null {
  const names: string[] = []
  try {
    unzipSync(bytes, {
      filter: file => {
        names.push(file.name)
        return false
      },
    })
  } catch {
    return null
  }
  return names
}

/** What the bytes are: a .figcraft, a Figma .fig, or neither. */
export function detectDesignFormat(bytes: Uint8Array): 'figcraft' | 'fig' | null {
  if (isKiwi(bytes)) return 'fig'
  if (!isZip(bytes)) return null
  const names = zipEntries(bytes)
  if (!names) return null
  if (names.includes('document.json')) return 'figcraft'
  if (names.includes('canvas.fig')) return 'fig'
  return null
}

const ZIP64_MARK = 0xffffffff

/**
 * Real uncompressed sizes of zip64 entries, by name, read from the central directory. FigCraft
 * writes document.json with zip64 sizes (0xFFFFFFFF in the 32-bit fields, the size in the zip64
 * extra field), and fflate's filter only sees the 32-bit value, so the size check needs this.
 * Entries without a readable zip64 size are left out (the caller treats them as too large).
 */
function zip64Sizes(bytes: Uint8Array): Map<string, number> {
  const sizes = new Map<string, number>()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) return sizes
  const count = view.getUint16(eocd + 10, true)
  let at = view.getUint32(eocd + 16, true)
  for (let n = 0; n < count && at + 46 <= bytes.length && view.getUint32(at, true) === 0x02014b50; n++) {
    const usize = view.getUint32(at + 24, true)
    const nameLen = view.getUint16(at + 28, true)
    const extraLen = view.getUint16(at + 30, true)
    const commentLen = view.getUint16(at + 32, true)
    if (usize === ZIP64_MARK && at + 46 + nameLen + extraLen <= bytes.length) {
      const name = Buffer.from(bytes.subarray(at + 46, at + 46 + nameLen)).toString('utf8')
      for (let e = at + 46 + nameLen; e + 4 <= at + 46 + nameLen + extraLen;) {
        const id = view.getUint16(e, true)
        const len = view.getUint16(e + 2, true)
        // Zip64 extra: the uncompressed size comes first (it is the field marked 0xFFFFFFFF).
        if (id === 0x0001 && len >= 8) {
          const size = Number(view.getBigUint64(e + 4, true))
          if (Number.isSafeInteger(size)) sizes.set(name, size)
          break
        }
        e += 4 + len
      }
    }
    at += 46 + nameLen + extraLen + commentLen
  }
  return sizes
}

export type FigcraftCheck = { ok: true; thumbnail: Buffer | null } | { ok: false; reason: 'not_zip' | 'no_document' | 'document_too_large' | 'document_invalid'; message: string }

/**
 * A .figcraft that can be stored: a zip with a document.json that is a JSON object. Returns its
 * thumbnail.png too (null when missing, not a PNG or too large).
 */
export function checkFigcraft(bytes: Uint8Array): FigcraftCheck {
  if (!isZip(bytes)) return { ok: false, reason: 'not_zip', message: 'File bukan .figcraft: isinya bukan arsip zip.' }
  let tooLarge = false
  let entries: Record<string, Uint8Array>
  let zip64: Map<string, number> | null = null
  const sizeOf = (file: { name: string; originalSize: number }) => {
    if (file.originalSize !== ZIP64_MARK) return file.originalSize
    zip64 ??= zip64Sizes(bytes)
    return zip64.get(file.name) ?? Number.POSITIVE_INFINITY
  }
  try {
    entries = unzipSync(bytes, {
      filter: file => {
        if (file.name !== 'document.json' && file.name !== 'thumbnail.png') return false
        if (file.name === 'document.json' && sizeOf(file) > MAX_DOCUMENT_JSON_BYTES) {
          tooLarge = true
          return false
        }
        return file.name === 'document.json' || sizeOf(file) <= MAX_THUMBNAIL_BYTES
      },
    })
  } catch {
    return { ok: false, reason: 'not_zip', message: 'File bukan .figcraft: arsip zip-nya rusak.' }
  }
  if (tooLarge) return { ok: false, reason: 'document_too_large', message: 'Isi file .figcraft terlalu besar.' }
  const doc = entries['document.json']
  if (!doc) return { ok: false, reason: 'no_document', message: 'File bukan .figcraft: document.json tidak ada di dalamnya.' }
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(doc).toString('utf8'))
  } catch {
    return { ok: false, reason: 'document_invalid', message: 'File .figcraft rusak: document.json bukan JSON yang valid.' }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, reason: 'document_invalid', message: 'File .figcraft rusak: document.json tidak berisi dokumen.' }
  const thumb = entries['thumbnail.png']
  const thumbnail = thumb && thumb.length <= MAX_THUMBNAIL_BYTES && PNG_MAGIC.equals(Buffer.from(thumb.subarray(0, 8))) ? Buffer.from(thumb) : null
  return { ok: true, thumbnail }
}

/**
 * The .figcraft with the document name in document.json set to name. FigCraft shows that name on
 * the editor tab, so a new or duplicated file opens under its Studio name. Every other entry is
 * kept as it is. Returns null when the bytes cannot be read or rewritten (the caller keeps them).
 */
export function withDocumentName(bytes: Uint8Array, name: string): Buffer | null {
  try {
    const entries = unzipSync(bytes)
    const raw = entries['document.json']
    if (!raw) return null
    const doc = JSON.parse(Buffer.from(raw).toString('utf8'))
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null
    doc.name = name
    // Images and the thumbnail are already compressed; store them as they are.
    const out: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {}
    for (const [entry, data] of Object.entries(entries)) out[entry] = entry === 'document.json' ? strToU8(JSON.stringify(doc)) : [data, { level: 0 }]
    return Buffer.from(zipSync(out, { level: 6 }))
  } catch {
    return null
  }
}
