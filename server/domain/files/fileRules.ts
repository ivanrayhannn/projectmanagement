// Rules for files attached to an issue, the server side of src/lib/fileRules.js (PRD assumptions:
// at most 25 MB a file; pdf, docx, xlsx, png, jpg). The browser runs the same checks for quick
// feedback; these decide. The type stored comes from the extension, never from what the client says.

export const FILE_RULES = { maxFileBytes: 25 * 1024 * 1024, maxNameLength: 120 }

const ZIP = [0x50, 0x4b, 0x03, 0x04]
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Allowed extensions: the label, the signatures the first bytes must start with, the stored type. */
export const FORMATS: Record<string, { label: string; magic: number[][]; mime: string }> = {
  pdf: { label: 'PDF', magic: [[0x25, 0x50, 0x44, 0x46]], mime: 'application/pdf' },
  docx: { label: 'Word document', magic: [ZIP], mime: DOCX },
  xlsx: { label: 'Excel workbook', magic: [ZIP], mime: XLSX },
  png: { label: 'PNG image', magic: [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]], mime: 'image/png' },
  jpg: { label: 'JPEG image', magic: [[0xff, 0xd8, 0xff]], mime: 'image/jpeg' },
  jpeg: { label: 'JPEG image', magic: [[0xff, 0xd8, 0xff]], mime: 'image/jpeg' },
}

export const extensionOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '')

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const article = (word: string) => (/^[AEIOU]/i.test(word) ? 'an' : 'a')

/**
 * Checks that need only the name and size, against the names the issue holds (lower case).
 * Returns the reason the file is refused, or null.
 */
export function checkMeta(file: { name: string; size: number }, takenNames: Set<string>): string | null {
  const { name, size } = file
  const ext = extensionOf(name)
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return 'The file name holds characters that cannot be stored.'
  if (/[\\/]/.test(name) || !name.trim()) return 'Send the file name without folders.'
  if (name.length > FILE_RULES.maxNameLength) return `The name is ${name.length} characters; the limit is ${FILE_RULES.maxNameLength}. Rename the file and try again.`
  if (!FORMATS[ext]) return ext ? `.${ext} files are not allowed.` : 'Files without an extension are not allowed.'
  if (size === 0) return 'The file is empty.'
  if (size > FILE_RULES.maxFileBytes) {
    const limit = formatBytes(FILE_RULES.maxFileBytes)
    return formatBytes(size) === limit ? `It is just over the ${limit} limit for a file.` : `It is ${formatBytes(size)}; a file can be up to ${limit}.`
  }
  if (takenNames.has(name.toLowerCase())) return 'A file with this name is already attached.'
  return null
}

/** Whether the first bytes fit the extension. Returns the reason the content is refused, or null. */
export function checkContent(ext: string, head: Uint8Array): string | null {
  const format = FORMATS[ext]
  if (!format) return 'This file type is not allowed.'
  const fits = format.magic.some(sig => sig.every((byte, i) => head[i] === byte))
  return fits ? null : `The content is not ${article(format.label)} ${format.label}, although the name ends in .${ext}.`
}
