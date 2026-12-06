// Rules for files attached to an issue. Checks run in the browser before anything is sent: the name,
// the extension, the size, the issue's totals, and whether the first bytes match the extension (so a
// program renamed to .pdf is refused). The backend repeats them; the browser check is for quick feedback.

export const RULES = {
  maxFileBytes: 10 * 1024 * 1024,
  maxFiles: 20,
  maxTotalBytes: 50 * 1024 * 1024,
  maxNameLength: 120,
}

// Allowed extensions and the signature their first bytes must start with. `text` files must not hold
// binary data; `zip` covers the Office Open XML formats, which are zip archives.
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const ZIP = [0x50, 0x4b, 0x03, 0x04]
export const FORMATS = {
  pdf: { label: 'PDF', magic: [[0x25, 0x50, 0x44, 0x46]] },
  doc: { label: 'Word document', magic: [OLE] },
  docx: { label: 'Word document', magic: [ZIP] },
  xls: { label: 'Excel workbook', magic: [OLE] },
  xlsx: { label: 'Excel workbook', magic: [ZIP] },
  ppt: { label: 'PowerPoint file', magic: [OLE] },
  pptx: { label: 'PowerPoint file', magic: [ZIP] },
  csv: { label: 'CSV file', text: true },
  txt: { label: 'text file', text: true },
  png: { label: 'PNG image', magic: [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]] },
  jpg: { label: 'JPEG image', magic: [[0xff, 0xd8, 0xff]] },
  jpeg: { label: 'JPEG image', magic: [[0xff, 0xd8, 0xff]] },
  gif: { label: 'GIF image', magic: [[0x47, 0x49, 0x46, 0x38]] },
  webp: { label: 'WebP image', magic: [[0x52, 0x49, 0x46, 0x46]] }, // "RIFF", then "WEBP" at byte 8
  zip: { label: 'ZIP archive', magic: [ZIP, [0x50, 0x4b, 0x05, 0x06]] }, // an empty zip starts PK 05 06
}

export const extensionOf = name => (name.includes('.') ? name.split('.').pop().toLowerCase() : '')

export function formatBytes(bytes) {
  if (bytes == null) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// A size and its limit, unless both round to the same figure ("12.3 MB" against "10.0 MB" is fine,
// "10.0 MB" against "10.0 MB" reads wrong).
const sameFigure = (size, limit) => formatBytes(size) === formatBytes(limit)

const article = word => (/^[AEIOU]/i.test(word) ? 'an' : 'a')

/** One line for the drop zone: what can be attached. */
export const rulesText = () =>
  `PDF, Word, Excel, PowerPoint, CSV, TXT, PNG, JPEG, GIF, WebP or ZIP · up to ${formatBytes(RULES.maxFileBytes)} a file, ${RULES.maxFiles} files and ${formatBytes(RULES.maxTotalBytes)} per issue`

/**
 * Checks that need only the name and size. `taken` is the issue's current state:
 * { names: Set of lower-case names, count, bytes }; it is updated when the file passes, so a batch
 * is checked as a whole. Returns the reason the file is refused, or null.
 */
export function checkMeta(file, taken) {
  const name = file.name
  const ext = extensionOf(name)
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return 'The file name holds characters that cannot be stored.'
  if (name.length > RULES.maxNameLength) return `The name is ${name.length} characters; the limit is ${RULES.maxNameLength}. Rename the file and try again.`
  if (!FORMATS[ext]) return ext ? `.${ext} files are not allowed.` : 'Files without an extension are not allowed.'
  if (file.size === 0) return 'The file is empty.'
  if (file.size > RULES.maxFileBytes) {
    const limit = formatBytes(RULES.maxFileBytes)
    return sameFigure(file.size, RULES.maxFileBytes) ? `It is just over the ${limit} limit for a file.` : `It is ${formatBytes(file.size)}; a file can be up to ${limit}.`
  }
  if (taken.names.has(name.toLowerCase())) return 'A file with this name is already attached.'
  if (taken.count + 1 > RULES.maxFiles) return `This issue already has ${RULES.maxFiles} files, the most it can hold.`
  if (taken.bytes + file.size > RULES.maxTotalBytes) {
    const total = taken.bytes + file.size
    const limit = formatBytes(RULES.maxTotalBytes)
    return sameFigure(total, RULES.maxTotalBytes)
      ? `With it the issue would pass its ${limit} limit. Remove a file first.`
      : `With it the issue would hold ${formatBytes(total)}; the limit is ${limit}. Remove a file first.`
  }
  taken.names.add(name.toLowerCase())
  taken.count += 1
  taken.bytes += file.size
  return null
}

/**
 * Whether the first bytes (a Uint8Array of at least 12, or the whole file if shorter) fit the
 * extension. Returns the reason the content is refused, or null.
 */
export function checkContent(ext, head) {
  const format = FORMATS[ext]
  if (!format) return 'This file type is not allowed.'
  if (format.text) {
    return head.includes(0) ? `The file says .${ext} but holds binary data.` : null
  }
  const starts = sig => sig.every((byte, i) => head[i] === byte)
  const fits = format.magic.some(starts) && (ext !== 'webp' || String.fromCharCode(...head.slice(8, 12)) === 'WEBP')
  return fits ? null : `The content is not ${article(format.label)} ${format.label}, although the name ends in .${ext}.`
}

/** Read the first bytes of a File (1 KB, enough for text and every signature above). */
export async function readHead(file) {
  return new Uint8Array(await file.slice(0, 1024).arrayBuffer())
}
