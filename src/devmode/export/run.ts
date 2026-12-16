import type { FigDocument, NodeId } from '../model/types'
import { downloadBlob } from './download'
import { svgToPngResult } from './png'
import { exportNodeSvg, type SvgExport } from './svg'
import { planExportFiles, zipBlob, zipFileName, type ExportSetting, type PlannedFile, type ZipEntry } from './zip'

export interface ExportOutcome {
  fileName: string
  blob: Blob
  files: PlannedFile[]
  /** Font families that could not be embedded in PNGs (rendered with a fallback font). */
  missingFonts: string[]
}

/** Builds the export for nodes x settings: one file as is, several as one ZIP. */
export async function buildExport(doc: FigDocument, nodeIds: NodeId[], settings: ExportSetting[]): Promise<ExportOutcome> {
  const nodes = nodeIds.map((id) => doc.nodes[String(id)]).filter(Boolean)
  const files = planExportFiles(nodes, settings)
  if (!files.length) throw new Error('Tidak ada file untuk diekspor')
  const svgs = new Map<NodeId, SvgExport>()
  const svgOf = (id: NodeId) => {
    let s = svgs.get(id)
    if (!s) svgs.set(id, (s = exportNodeSvg(id, doc)))
    return s
  }
  const missing = new Set<string>()
  const blobs: Blob[] = []
  for (const f of files) {
    const s = svgOf(f.nodeId)
    if (f.format === 'svg') {
      blobs.push(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${s.svg}\n`], { type: 'image/svg+xml' }))
    } else {
      const r = await svgToPngResult(s.svg, s.width, s.height, f.scale)
      r.fonts.missing.forEach((m) => missing.add(m))
      blobs.push(r.blob)
    }
  }
  if (files.length === 1) return { fileName: files[0].fileName, blob: blobs[0], files, missingFonts: [...missing] }
  const entries: ZipEntry[] = await Promise.all(
    files.map(async (f, i) => ({ name: f.fileName, data: new Uint8Array(await blobs[i].arrayBuffer()) })),
  )
  return { fileName: zipFileName(nodes), blob: zipBlob(entries), files, missingFonts: [...missing] }
}

export async function runExport(doc: FigDocument, nodeIds: NodeId[], settings: ExportSetting[]): Promise<ExportOutcome> {
  const out = await buildExport(doc, nodeIds, settings)
  downloadBlob(out.blob, out.fileName)
  return out
}
