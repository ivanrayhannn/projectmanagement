import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { FigDocument, FigNode, NodeId } from '../model/types'
import { NodesContext, NodeView } from '../canvas/render/NodeView'

export interface SvgExportOptions {
  /**
   * Prefix that replaces the renderer's "fc-" ids (gradients, filters, clip paths) so the SVG can sit
   * next to the canvas, or another export, in one HTML page without id clashes. Default: a fresh
   * "fcx<n>-" per call.
   */
  idPrefix?: string
}

export interface SvgExport {
  svg: string
  width: number
  height: number
}

let exportCounter = 0
const XML_NS = 'http://www.w3.org/2000/svg'

/**
 * Standalone SVG of a node and its descendants, rendered by the canvas renderer (NodeView) so the
 * output matches what the canvas shows. The node is placed at the origin: its own transform is
 * dropped and the viewBox is `0 0 width height`; children keep their positions relative to it.
 *
 * Fonts are referenced by font-family only and are not embedded: a viewer without the font
 * (Inter) installed falls back to system-ui. svgToPng (png.ts) embeds Inter before rasterising.
 * Effects that extend past the node box (drop shadows) are clipped by the viewBox.
 */
export function exportNodeSvg(nodeId: NodeId, doc: FigDocument, opts: SvgExportOptions = {}): SvgExport {
  const node = doc.nodes[String(nodeId)]
  if (!node) throw new Error(`Node ${nodeId} tidak ditemukan`)
  // Place the root at 0,0. A hidden root is still exported (exporting it was asked for explicitly).
  const root: FigNode = { ...node, transform: undefined, visible: true }
  const nodesRef = { current: doc.nodes }
  const w = round(node.width)
  const h = round(node.height)
  // The <svg> root is rendered by React too, so the renderer knows it is in the SVG namespace.
  const markup = renderToStaticMarkup(
    createElement(
      'svg',
      { xmlns: XML_NS, width: w, height: h, viewBox: `0 0 ${w} ${h}`, fill: 'none' },
      createElement(NodesContext.Provider, { value: nodesRef }, createElement(NodeView, { node: root, fontsVersion: 0 })),
    ),
  )
  const prefix = opts.idPrefix ?? `fcx${++exportCounter}-`
  const svg = markup
    .replace(/(id="|url\(#)fc-/g, `$1${prefix}`)
    // Canvas-only details: node id attributes and transparent hit areas.
    .replace(/ data-node-(id|type)="[^"]*"/g, '')
    .replace(/<rect width="[^"]*" height="[^"]*" fill="transparent"\/>/g, '')
  return { svg, width: node.width, height: node.height }
}

/** SVG markup of a node subtree, see exportNodeSvg. */
export function nodeToSvgString(nodeId: NodeId, doc: FigDocument, opts?: SvgExportOptions): string {
  return exportNodeSvg(nodeId, doc, opts).svg
}

/** Returns the svg with its width/height attributes replaced (the viewBox stays the same). */
export function resizeSvg(svg: string, width: number, height: number): string {
  return svg.replace(/^<svg([^>]*?) width="[^"]*" height="[^"]*"/, `<svg$1 width="${round(width)}" height="${round(height)}"`)
}

function round(v: number) {
  return Math.round(v * 1000) / 1000
}
