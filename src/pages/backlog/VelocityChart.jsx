import { useRef, useState } from 'react'
import { formatDate } from '../../lib/dates.js'
import { niceStep, useWidth } from './chart.js'
import { pointsText } from './ItemRow.jsx'

const H = 220
const PAD = { left: 36, right: 16, top: 14, bottom: 30 }
const SHOW = 8 // the last eight closed sprints; older ones stay in the table
const GAP = 2 // surface gap between the two bars of one sprint
const R = 4 // rounded data end

/** A bar from the baseline up to `top`, its data end (the top) rounded. */
function barPath(x, top, w, base) {
  const r = Math.min(R, w / 2, Math.max(0, base - top))
  return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${base} Z`
}

/**
 * Team velocity (PRD Module 7): story points committed at the start of each closed sprint against
 * points completed, oldest on the left, with the average completed over the last three sprints,
 * the number sprint planning measures against. Hover or arrow keys read one sprint; the table
 * holds every closed sprint.
 */
export default function VelocityChart({ closed }) {
  const box = useRef(null)
  const width = useWidth(box, 640)
  const [active, setActive] = useState(null)
  const all = [...closed].reverse() // oldest first
  const rows = all.slice(-SHOW)
  const recent = closed.slice(0, 3)
  const average = recent.length ? Math.round(recent.reduce((s, r) => s + r.done, 0) / recent.length) : null

  if (!rows.length) {
    return (
      <section className="card bl-burn bl-velocity" aria-labelledby="bl-velocity-title">
        <h2 id="bl-velocity-title" className="card-title">Velocity</h2>
        <p className="hint">Shows once the first sprint closes: points committed against points completed, sprint by sprint. Until then, plan by the team's hours.</p>
      </section>
    )
  }

  const n = rows.length
  const max = Math.max(1, ...rows.map(r => Math.max(r.points, r.done)))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step)
  const plotW = Math.max(1, width - PAD.left - PAD.right)
  const plotH = H - PAD.top - PAD.bottom
  const band = plotW / n
  const barW = Math.min(28, Math.max(6, (band * 0.62 - GAP) / 2))
  const center = i => PAD.left + band * (i + 0.5)
  const y = v => PAD.top + plotH - (v / top) * plotH
  const base = y(0)
  const row = active != null ? rows[active] : null
  const share = r => (r.points ? Math.round((r.done / r.points) * 100) : 0)
  const label = r => (width < 420 ? r.sprint.name.replace(/^Sprint\s+/i, 'S') : r.sprint.name)

  const pick = event => {
    const rect = event.currentTarget.getBoundingClientRect()
    const at = (event.clientX - rect.left) * (width / rect.width) - PAD.left
    setActive(Math.min(n - 1, Math.max(0, Math.floor(at / band))))
  }
  const keys = event => {
    const moves = { ArrowLeft: -1, ArrowRight: 1 }
    if (event.key in moves) setActive(i => Math.min(n - 1, Math.max(0, (i ?? n - 1) + moves[event.key])))
    else if (event.key === 'Home') setActive(0)
    else if (event.key === 'End') setActive(n - 1)
    else if (event.key === 'Escape') setActive(null)
    else return
    event.preventDefault()
  }
  const describe = r => `${r.sprint.name}, ${formatDate(r.sprint.start)} to ${formatDate(r.sprint.end)}: ${r.done} of ${pointsText(r.points)} completed (${share(r)}%).`
  // Beside the hovered sprint, not over its bars: on the right when it fits, else on the left.
  const TIP_W = 180
  const tipLeft = row ? (center(active) + band / 2 + 8 + TIP_W <= width ? center(active) + band / 2 + 8 : Math.max(0, center(active) - band / 2 - 8 - TIP_W)) : 0
  const last = rows[n - 1]

  return (
    <section className="card bl-burn bl-velocity" aria-labelledby="bl-velocity-title">
      <div className="bl-burn__head">
        <h2 id="bl-velocity-title" className="card-title">Velocity</h2>
        <span className="meta-text">
          Average <strong className="bl-burn__now">{average != null ? pointsText(average) : '–'}</strong> completed, last {recent.length === 1 ? 'sprint' : `${recent.length} sprints`}
        </span>
      </div>

      <ul className="bl-burn__legend" aria-label="Bars and lines">
        <li><i className="bl-velocity__key bl-velocity__key--committed" aria-hidden="true" />Committed</li>
        <li><i className="bl-velocity__key bl-velocity__key--done" aria-hidden="true" />Completed</li>
        {average != null ? <li><svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" className="bl-velocity__avg" /></svg>Average, last {recent.length}</li> : null}
      </ul>

      <div className="bl-burn__plot" ref={box}>
        <svg
          width={width}
          height={H}
          viewBox={`0 0 ${width} ${H}`}
          className="bl-burn__svg"
          role="img"
          tabIndex={0}
          aria-label={`Velocity, story points committed and completed in the last ${plural(n)}. ${describe(last)}${average != null ? ` Average completed over the last ${recent.length}: ${average} points.` : ''} Use the left and right arrow keys to read each sprint.`}
          onPointerMove={pick}
          onPointerLeave={() => setActive(null)}
          onKeyDown={keys}
          onBlur={() => setActive(null)}
        >
          {ticks.map(t => (
            <g key={t}>
              <line x1={PAD.left} y1={y(t)} x2={width - PAD.right} y2={y(t)} className="bl-burn__grid" />
              <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" className="bl-burn__tick">{t}</text>
            </g>
          ))}
          {active != null ? <rect x={center(active) - band / 2} y={PAD.top} width={band} height={plotH} className="bl-velocity__hover" /> : null}
          {rows.map((r, i) => (
            <g key={r.sprint.id}>
              <path d={barPath(center(i) - GAP / 2 - barW, y(r.points), barW, base)} className="bl-velocity__committed" />
              <path d={barPath(center(i) + GAP / 2, y(r.done), barW, base)} className="bl-velocity__done" />
              <text x={center(i)} y={H - 8} textAnchor="middle" className="bl-burn__tick">{label(r)}</text>
            </g>
          ))}
          {average != null ? (
            <line x1={PAD.left} y1={y(average)} x2={width - PAD.right} y2={y(average)} className="bl-velocity__avg" />
          ) : null}
        </svg>

        {row ? (
          <div className="bl-burn__tip" style={{ left: tipLeft, width: TIP_W, transform: 'none' }} aria-hidden="true">
            <strong>{row.sprint.name}</strong>
            <span className="meta-text">{formatDate(row.sprint.start)} to {formatDate(row.sprint.end)}</span>
            <span><i className="bl-burn__swatch" />{row.done} completed</span>
            <span><i className="bl-burn__swatch bl-burn__swatch--neutral" />{row.points} committed</span>
            <span className="meta-text">{share(row)}% of the commitment{row.sprint.carried ? `, ${row.sprint.carried} ${row.sprint.carried === 1 ? 'item' : 'items'} carried` : ''}</span>
          </div>
        ) : null}
        <span className="sr-only" aria-live="polite">{row ? describe(row) : ''}</span>
      </div>

      <details className="bl-burn__data">
        <summary>View chart data</summary>
        <div className="table-scroll">
          <table className="chart-data-table">
            <caption>Story points per closed sprint, oldest first</caption>
            <thead>
              <tr><th scope="col">Sprint</th><th scope="col">Dates</th><th scope="col">Committed</th><th scope="col">Completed</th><th scope="col">Share</th></tr>
            </thead>
            <tbody>
              {all.map(r => (
                <tr key={r.sprint.id}>
                  <th scope="row">{r.sprint.name}</th>
                  <td>{formatDate(r.sprint.start)} to {formatDate(r.sprint.end)}</td>
                  <td>{r.points}</td>
                  <td>{r.done}</td>
                  <td>{share(r)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

const plural = n => `${n} closed sprint${n === 1 ? '' : 's'}`
