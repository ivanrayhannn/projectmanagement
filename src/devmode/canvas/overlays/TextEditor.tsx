import { useEffect, useRef } from 'react'
import { getNode } from '../../model/loader'
import type { FigNode } from '../../model/types'
import { useStore, useStoreApi } from '../../store/react'
import { useCanvas } from '../CanvasContext'
import { isSolid, rgbaCss, visiblePaints } from '../render/paint'
import { applyCase, fontFamilyCss, fontWeight, layoutText, letterSpacingPx, lineHeightPx, measureText, wrapsText } from '../render/text'

/** Size a text box after an edit: hug width/height when the node hugs its content. */
function sizeAfterEdit(node: FigNode, characters: string): Partial<FigNode> {
  const style = node.style!
  const patch: Partial<FigNode> = { characters }
  const next = { ...node, characters }
  if (!wrapsText(node)) {
    const lines = applyCase(characters, style.case).split('\n')
    patch.width = Math.ceil(Math.max(1, ...lines.map((l) => measureText(l, style))))
    next.width = patch.width
  }
  const lineCount = layoutText(next).lines.length
  if (node.auto_resize !== 'none') patch.height = Math.ceil(lineCount * lineHeightPx(style))
  return patch
}

/** In-place text editor (HTML textarea placed over the text node). */
export function TextEditor() {
  const api = useStoreApi()
  const id = useStore((s) => s.editingTextId)
  const { document, boundsOf, toScreen, viewport } = useCanvas()
  const ref = useRef<HTMLTextAreaElement>(null)
  const node = id != null ? getNode(document, id) : undefined

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.select()
  }, [id])

  if (!node || !node.style) return null
  const b = boundsOf(node.id)
  if (!b) return null
  const r = toScreen(b)
  const style = node.style
  const z = viewport.zoom
  const fill = visiblePaints(node.fills).find(isSolid)

  const commit = () => {
    const el = ref.current
    const s = api.getState()
    if (el && s.editingTextId === node.id) {
      if (el.value !== (node.characters ?? '')) s.updateNode(node.id, sizeAfterEdit(node, el.value))
      s.stopTextEdit()
    }
  }

  return (
    <textarea
      ref={ref}
      className="text-editor"
      data-testid="text-editor"
      defaultValue={node.characters ?? ''}
      spellCheck={false}
      onBlur={commit}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
          e.preventDefault()
          commit()
        }
      }}
      style={{
        left: r.x,
        top: r.y,
        width: Math.max(r.width, 40) + 24 * z,
        height: Math.max(r.height, lineHeightPx(style) * z),
        fontFamily: fontFamilyCss(style.font_family),
        fontWeight: fontWeight(style.font_style),
        fontSize: style.font_size * z,
        lineHeight: `${lineHeightPx(style) * z}px`,
        letterSpacing: letterSpacingPx(style) * z,
        textAlign: (node.align_h === 'center' ? 'center' : node.align_h === 'right' ? 'right' : 'left'),
        textTransform: style.case === 'upper' ? 'uppercase' : style.case === 'lower' ? 'lowercase' : undefined,
        color: fill ? rgbaCss(fill.color, fill.opacity ?? 1) : '#000',
      }}
    />
  )
}
