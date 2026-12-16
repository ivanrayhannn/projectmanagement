import { embedFonts, type EmbedResult } from './fonts'
import { resizeSvg } from './svg'

export interface PngResult {
  blob: Blob
  width: number
  height: number
  fonts: Omit<EmbedResult, 'svg'>
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Gagal memuat SVG untuk rasterisasi'))
    img.src = src
  })
}

/**
 * Rasterises an SVG to PNG at `scale` (output = round(width*scale) x round(height*scale) px).
 * Fonts used by the SVG are inlined first (see embedFonts) because an SVG loaded through <img>
 * cannot reach web fonts. The SVG's own size is set to the output size so the vector is drawn at
 * full resolution instead of being upscaled. Uses OffscreenCanvas when available.
 */
export async function svgToPngResult(svgString: string, width: number, height: number, scale = 1): Promise<PngResult> {
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const { svg, embedded, missing } = await embedFonts(resizeSvg(svgString, w, h))
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = await loadImage(url)
    let blob: Blob | null
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(w, h)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas 2D tidak tersedia')
      ctx.drawImage(img, 0, 0, w, h)
      blob = await canvas.convertToBlob({ type: 'image/png' })
    } else {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas 2D tidak tersedia')
      ctx.drawImage(img, 0, 0, w, h)
      blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
    }
    if (!blob) throw new Error('Gagal membuat PNG')
    return { blob, width: w, height: h, fonts: { embedded, missing } }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** PNG Blob of an SVG, see svgToPngResult. */
export async function svgToPng(svgString: string, width: number, height: number, scale = 1): Promise<Blob> {
  return (await svgToPngResult(svgString, width, height, scale)).blob
}
