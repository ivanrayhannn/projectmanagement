// Small helpers shared by the sprint charts (burndown, velocity).
import { useEffect, useState } from 'react'

/** A round step for a points axis: 1, 2, 5, 10, 20, … giving about four gridlines. */
export function niceStep(max) {
  const raw = Math.max(1, max / 4)
  const power = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map(m => m * power).find(s => s >= raw)
}

/** The rendered width of `ref`'s element, kept current as it resizes. */
export function useWidth(ref, fallback) {
  const [width, setWidth] = useState(fallback)
  useEffect(() => {
    const node = ref.current
    if (!node) return undefined
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref])
  return width
}
