import { strToU8, zipSync, type Zippable } from 'fflate'

export type ExportFormat = 'png' | 'svg'

/** One export setting row, as in Figma: a format and the scales to export it at. */
export interface ExportSetting {
  format: ExportFormat
  /** Ignored for SVG (vector output, always one file). */
  scales: number[]
}

export interface PlannedFile {
  nodeId: number
  format: ExportFormat
  scale: number
  fileName: string
}

/** File-name slug of a layer name: "Btn Cari" -> "btn-cari". Never empty. */
export function slugify(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '')
  return s || 'layer'
}

/** "" for 1x, "@2x", "@1.5x"... */
export function scaleSuffix(scale: number): string {
  return scale === 1 ? '' : `@${Math.round(scale * 100) / 100}x`
}

/** Makes every base unique by appending -1, -2... to repeats (first occurrence keeps its name). */
export function uniqueBases(bases: string[]): string[] {
  const used = new Set<string>()
  return bases.map((b) => {
    let name = b
    for (let i = 1; used.has(name); i++) name = `${b}-${i}`
    used.add(name)
    return name
  })
}

/**
 * Final guard on full file names: a repeated "name@2x.png" becomes "name-1@2x.png", "name-2@2x.png"
 * (the counter goes before the scale suffix and the extension).
 */
export function dedupeFileNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((n) => {
    if (!used.has(n)) {
      used.add(n)
      return n
    }
    const m = /^(.*?)((?:@[\d.]+x)?(?:\.[a-z0-9]+)?)$/i.exec(n)!
    let out = n
    for (let i = 1; used.has(out); i++) out = `${m[1]}-${i}${m[2]}`
    used.add(out)
    return out
  })
}

/**
 * Files for nodes x settings x scales, with unique names: each node gets a unique slug of its layer
 * name (repeated layer names get -1, -2...), PNG files a scale suffix, SVG none.
 */
export function planExportFiles(nodes: { id: number; name: string }[], settings: ExportSetting[]): PlannedFile[] {
  const bases = uniqueBases(nodes.map((n) => slugify(n.name)))
  const files: Omit<PlannedFile, 'fileName'>[] = []
  const names: string[] = []
  nodes.forEach((n, ni) => {
    for (const s of settings) {
      const scales = s.format === 'svg' ? [1] : [...new Set(s.scales)].filter((x) => x > 0)
      for (const scale of scales) {
        files.push({ nodeId: n.id, format: s.format, scale })
        names.push(`${bases[ni]}${s.format === 'svg' ? '' : scaleSuffix(scale)}.${s.format}`)
      }
    }
  })
  const unique = dedupeFileNames(names)
  return files.map((f, i) => ({ ...f, fileName: unique[i] }))
}

export interface ZipEntry {
  name: string
  data: Uint8Array | string
}

/** ZIP archive bytes. Duplicate names are made unique; PNGs are stored (already compressed). */
export function zipBytes(entries: ZipEntry[]): Uint8Array {
  const names = dedupeFileNames(entries.map((e) => e.name))
  const z: Zippable = {}
  entries.forEach((e, i) => {
    const data = typeof e.data === 'string' ? strToU8(e.data) : e.data
    z[names[i]] = [data, { level: /\.(png|jpe?g|webp)$/i.test(names[i]) ? 0 : 6 }]
  })
  return zipSync(z)
}

export function zipBlob(entries: ZipEntry[]): Blob {
  return new Blob([zipBytes(entries) as BlobPart], { type: 'application/zip' })
}

/** Name of the ZIP for an export: the single node's slug, or "<first>-dan-<n>-lainnya". */
export function zipFileName(nodes: { name: string }[]): string {
  const first = slugify(nodes[0]?.name ?? 'ekspor')
  return nodes.length > 1 ? `${first}-dan-${nodes.length - 1}-lainnya.zip` : `${first}.zip`
}
