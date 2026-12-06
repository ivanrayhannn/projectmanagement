import { useLayoutEffect, useState } from 'react'

// Where a bar or milestone begins and ends on the timeline, in px. A milestone diamond is about
// 17px across, so links stop at its corners.
function ends(row, range, dayPx) {
  if (row.isMilestone) {
    const centre = range.x(row.current.end) + dayPx / 2
    return { start: centre - 9, end: centre + 9 }
  }
  return { start: range.x(row.current.start), end: range.x(row.current.end) + dayPx }
}

/**
 * Elbow path of one link. FS runs from the predecessor's end to the successor's start, SS from start
 * to start, FF from end to end. When an FS successor starts too close (or before), the line steps
 * down between the rows and comes back in from the left.
 */
function linkPath(type, a, b, y1, y2) {
  if (type === 'SS') {
    const x = Math.min(a.start, b.start) - 8
    return `M${a.start} ${y1}H${x}V${y2}H${b.start - 1}`
  }
  if (type === 'FF') {
    const x = Math.max(a.end, b.end) + 8
    return `M${a.end} ${y1}H${x}V${y2}H${b.end + 1}`
  }
  if (b.start - a.end >= 14) return `M${a.end} ${y1}H${a.end + 6}V${y2}H${b.start - 1}`
  const between = y2 > y1 ? y2 - 18 : y2 + 18
  return `M${a.end} ${y1}H${a.end + 6}V${between}H${b.start - 8}V${y2}H${b.start - 1}`
}

/**
 * Dependency lines over the timeline of the Master Schedule. Rows are measured after layout (each
 * item row carries data-item), so the lines follow row heights, the frozen columns and the bars toggle.
 * `layoutKey` changes whenever rows or columns change size.
 */
export default function DependencyLines({ scroller, links, range, dayPx, raised, showCritical, layoutKey }) {
  const [geo, setGeo] = useState(null)

  useLayoutEffect(() => {
    const table = scroller.current?.querySelector('table')
    const head = table?.querySelector('thead .ms-track--head')
    if (!table || !head) return undefined
    const measure = () => {
      const ys = {}
      table.querySelectorAll('tr[data-item]').forEach(tr => {
        ys[tr.dataset.item] = tr.offsetTop + tr.offsetHeight / 2
      })
      setGeo({ left: table.offsetLeft + head.offsetLeft, top: table.offsetTop, height: table.offsetHeight, ys })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(table)
    return () => observer.disconnect()
  }, [scroller, layoutKey])

  if (!geo) return null
  // With the baseline shown, bars sit 4px above the row centre; milestones stay centred.
  const y = row => geo.ys[row.id] - (raised && !row.isMilestone ? 4 : 0)

  return (
    <svg
      className="ms-links"
      style={{ left: geo.left, top: geo.top, width: range.width, height: geo.height }}
      width={range.width}
      height={geo.height}
      aria-hidden="true"
    >
      <defs>
        <marker id="ms-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L6 3L0 6z" className="ms-links__head" />
        </marker>
        <marker id="ms-arrow-critical" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L6 3L0 6z" className="ms-links__head ms-links__head--critical" />
        </marker>
        <marker id="ms-arrow-conflict" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L6 3L0 6z" className="ms-links__head ms-links__head--conflict" />
        </marker>
      </defs>
      {links.map(link => {
        if (geo.ys[link.from.id] == null || geo.ys[link.to.id] == null) return null
        const d = linkPath(link.type, ends(link.from, range, dayPx), ends(link.to, range, dayPx), y(link.from), y(link.to))
        return (
          <path
            key={link.from.id + '>' + link.to.id}
            d={d}
            className={'ms-links__line' + (link.conflict ? ' ms-links__line--conflict' : showCritical && link.critical ? ' ms-links__line--critical' : '')}
            markerEnd={link.conflict ? 'url(#ms-arrow-conflict)' : showCritical && link.critical ? 'url(#ms-arrow-critical)' : 'url(#ms-arrow)'}
          />
        )
      })}
    </svg>
  )
}
