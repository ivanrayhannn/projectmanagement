import { useEffect, useRef, useState } from 'react'
import { burndown } from '../../lib/backlog.js'
import { TODAY, formatShort } from '../../lib/dates.js'
import { pointsText } from './ItemRow.jsx'

const H = 220
const PAD = { left: 36, right: 16, top: 14, bottom: 30 }

/** A round step for the points axis: 1, 2, 5, 10, 20, … giving about four gridlines. */
function niceStep(max) {
  const raw = Math.max(1, max / 4)
  const power = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map(m => m * power).find(s => s >= raw)
}

function useWidth(ref, fallback) {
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

/**
 * Burndown of the running sprint (PRD Module 7): story points left at the end of each work day
 * against the ideal line from the first day's scope down to 0. When items were added or taken
 * out, the scope shows as a third line. Hover or arrow keys read one day; the table under it
 * holds every number.
 */
export default function BurndownChart({ db, sprint }) {
  const box = useRef(null)
  const width = useWidth(box, 640)
  const [active, setActive] = useState(null)
  const data = burndown(db, sprint, TODAY)
  const { rows, scopeChanged, latest, unestimated } = data
  const past = rows.filter(r => !r.future)

  if (!rows.length || !past.length) {
    return (
      <section className="card bl-burn" aria-labelledby="bl-burn-title">
        <h2 id="bl-burn-title" className="card-title">Burndown</h2>
        <p className="hint">The chart starts on {formatShort(sprint.start)}, the sprint's first work day.</p>
      </section>
    )
  }

  const narrow = width < 520
  const max = Math.max(1, ...past.map(r => r.scope), data.startScope ?? 0)
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step)
  const plotW = Math.max(1, width - PAD.left - PAD.right)
  const plotH = H - PAD.top - PAD.bottom
  const n = rows.length
  const x = i => PAD.left + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1))
  const y = v => PAD.top + plotH - (v / top) * plotH
  const line = (list, key) => list.map((r, i) => `${x(i)},${y(r[key])}`).join(' ')
  // Scope steps: it changes at the end of a day, so the line holds level then jumps.
  const scopePts = past.flatMap((r, i) => (i === 0 ? [`${x(0)},${y(r.scope)}`] : [`${x(i)},${y(past[i - 1].scope)}`, `${x(i)},${y(r.scope)}`])).join(' ')
  const todayIndex = past.length - 1
  const labelEvery = narrow ? Math.ceil(n / 5) : 1
  const shown = active ?? null
  const row = shown != null ? rows[shown] : null

  const pick = event => {
    const rect = event.currentTarget.getBoundingClientRect()
    const scale = width / rect.width
    const i = Math.round((((event.clientX - rect.left) * scale) - PAD.left) / (n === 1 ? 1 : plotW / (n - 1)))
    setActive(Math.min(n - 1, Math.max(0, i)))
  }
  const keys = event => {
    const moves = { ArrowLeft: -1, ArrowRight: 1 }
    if (event.key in moves) setActive(i => Math.min(n - 1, Math.max(0, (i ?? todayIndex) + moves[event.key])))
    else if (event.key === 'Home') setActive(0)
    else if (event.key === 'End') setActive(n - 1)
    else if (event.key === 'Escape') setActive(null)
    else return
    event.preventDefault()
  }

  const describe = r => (r.future
    ? `${formatShort(r.day)}: still to come. Ideal ${r.ideal} points left.`
    : `${formatShort(r.day)}: ${pointsText(r.remaining)} left of ${r.scope}, ideal ${r.ideal}. ${r.done} done.`)
  const behind = latest.remaining - latest.ideal
  const status = behind > 0 ? `${pointsText(Math.round(behind * 10) / 10)} behind the ideal line` : behind < 0 ? `${pointsText(Math.round(-behind * 10) / 10)} ahead of the ideal line` : 'on the ideal line'
  const tipLeft = row ? Math.min(Math.max(x(shown), 90), width - 90) : 0

  return (
    <section className="card bl-burn" aria-labelledby="bl-burn-title">
      <div className="bl-burn__head">
        <h2 id="bl-burn-title" className="card-title">Burndown</h2>
        <span className="meta-text">
          {formatShort(latest.day)}: <strong className="bl-burn__now">{pointsText(latest.remaining)} left</strong> · {status}
        </span>
      </div>

      <ul className="bl-burn__legend" aria-label="Lines">
        <li><svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" className="bl-burn__remaining" /><circle cx="11" cy="5" r="3" className="bl-burn__dot" /></svg>Points left</li>
        <li><svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" className="bl-burn__ideal" /></svg>Ideal</li>
        {scopeChanged ? <li><svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" className="bl-burn__scope" /></svg>Scope</li> : null}
      </ul>

      <div className="bl-burn__plot" ref={box}>
        <svg
          width={width}
          height={H}
          viewBox={`0 0 ${width} ${H}`}
          className="bl-burn__svg"
          role="img"
          tabIndex={0}
          aria-label={`Burndown of ${sprint.name} in story points. Started with ${data.startScope} points; ${describe(latest)} Use the left and right arrow keys to read each day.`}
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
          {rows.map((r, i) => (i % labelEvery === 0 || i === n - 1) && !(i !== n - 1 && n - 1 - i < labelEvery) ? (
            <text key={r.day} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className="bl-burn__tick">{formatShort(r.day)}</text>
          ) : null)}

          {TODAY >= sprint.start && TODAY <= sprint.end ? (
            <g>
              <line x1={x(todayIndex)} y1={PAD.top} x2={x(todayIndex)} y2={y(0)} className="bl-burn__today" />
              <text x={x(todayIndex) + (todayIndex === n - 1 ? -4 : 4)} y={PAD.top + 10} textAnchor={todayIndex === n - 1 ? 'end' : 'start'} className="bl-burn__tick">Today</text>
            </g>
          ) : null}

          <polyline points={line(rows, 'ideal')} className="bl-burn__ideal" />
          {scopeChanged ? <polyline points={scopePts} className="bl-burn__scope" /> : null}
          <polyline points={line(past, 'remaining')} className="bl-burn__remaining" />
          {past.map((r, i) => (
            <circle key={r.day} cx={x(i)} cy={y(r.remaining)} r={shown === i ? 5.5 : 4} className="bl-burn__dot" />
          ))}

          {row ? (
            <g aria-hidden="true">
              <line x1={x(shown)} y1={PAD.top} x2={x(shown)} y2={y(0)} className="bl-burn__cross" />
              <circle cx={x(shown)} cy={y(row.ideal)} r="3.5" className="bl-burn__ideal-dot" />
            </g>
          ) : null}
        </svg>

        {row ? (
          <div className="bl-burn__tip" style={{ left: tipLeft }} aria-hidden="true">
            <strong>{formatShort(row.day)}</strong>
            {row.future ? <span>Still to come</span> : (
              <>
                <span><i className="bl-burn__swatch" />{pointsText(row.remaining)} left</span>
                <span className="meta-text">{row.done} done of {row.scope}</span>
              </>
            )}
            <span className="meta-text">Ideal {row.ideal}</span>
          </div>
        ) : null}
        <span className="sr-only" aria-live="polite">{row ? describe(row) : ''}</span>
      </div>

      {unestimated ? <p className="hint">{unestimated} {unestimated === 1 ? 'item has' : 'items have'} no story points and {unestimated === 1 ? 'is' : 'are'} not in the chart.</p> : null}

      <details className="bl-burn__data">
        <summary>View chart data</summary>
        <div className="table-scroll">
          <table className="chart-data-table">
            <caption>Story points per work day of {sprint.name}</caption>
            <thead>
              <tr><th scope="col">Day</th><th scope="col">Scope</th><th scope="col">Done</th><th scope="col">Left</th><th scope="col">Ideal</th></tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.day}>
                  <th scope="row">{formatShort(r.day)}</th>
                  <td>{r.future ? '–' : r.scope}</td>
                  <td>{r.future ? '–' : r.done}</td>
                  <td>{r.future ? '–' : r.remaining}</td>
                  <td>{r.ideal}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}
