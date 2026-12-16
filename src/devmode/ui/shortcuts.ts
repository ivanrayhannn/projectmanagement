import { useEffect } from 'react'
import type { DevModeStore } from '../store'

export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

/** Global keyboard shortcuts. Ignored while typing in a field or editing text. */
export function useShortcuts(store: DevModeStore) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = store.getState()
      if (isTypingTarget(e.target) || s.editingTextId != null) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (e.shiftKey && !mod && !e.altKey && e.code === 'KeyD') {
        e.preventDefault()
        s.toggleDevMode()
      } else if (mod && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
      } else if (mod && key === 'y') {
        e.preventDefault()
        s.redo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !mod) {
        if (s.selection.length) {
          e.preventDefault()
          s.deleteNodes(s.selection)
        }
      } else if (e.key === 'Escape') {
        s.select(null)
      } else if (e.shiftKey && e.code === 'Digit1') {
        e.preventDefault()
        s.zoomToFit()
      } else if (mod && e.key === '0') {
        e.preventDefault()
        const { width, height } = s.canvasSize
        s.zoomAt(1 / s.viewport.zoom, width / 2, height / 2)
      } else if (e.key === 'Enter' && s.selection.length === 1) {
        if (s.startTextEdit(s.selection[0])) e.preventDefault()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store])
}
