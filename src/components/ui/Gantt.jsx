import { daysBetween, monthEnd, monthLabel, monthRange, TODAY } from '../../lib/dates.js'

/**
 * Month-scale Gantt. rows: [{ id, label, sublabel?, start, end, tone, group? }]
 * Bars are clipped to the visible range; a dashed "Today" line marks TODAY.
 * Rows with a `group` value get a group header when the group changes. Rows with `href` link their label.
 */
export default function Gantt({ rows, from, to, label = 'Timeline' }) {
  const months = monthRange(from, to)
  const rangeStart = months[0] + '-01'
  const rangeEnd = monthEnd(months[months.length - 1])
  const total = daysBetween(rangeStart, rangeEnd) + 1
  const pos = iso => Math.min(100, Math.max(0, (daysBetween(rangeStart, iso) / total) * 100))
  const todayPct = pos(TODAY)
  const todayVisible = TODAY >= rangeStart && TODAY <= rangeEnd

  let lastGroup = null
  return (
    <div className="gantt" role="table" aria-label={label}>
      <div className="gantt__row gantt__row--head" role="row">
        <span className="gantt__label label-mono" role="columnheader">Item</span>
        <div className="gantt__track gantt__months" role="columnheader">
          {months.map(m => <span key={m} className="gantt__month">{monthLabel(m)}</span>)}
          {todayVisible ? <span className="gantt__today-chip" style={{ left: todayPct + '%' }}>Today</span> : null}
        </div>
      </div>
      {rows.map(row => {
        const header = row.group && row.group !== lastGroup ? row.group : null
        lastGroup = row.group ?? lastGroup
        const left = pos(row.start)
        const right = pos(row.end)
        const clippedLeft = row.start < rangeStart
        const clippedRight = row.end > rangeEnd
        return (
          <div key={row.id} className="gantt__group" role="rowgroup">
            {header ? <div className="gantt__group-label label-mono" role="row"><span role="cell">{header}</span></div> : null}
            <div className="gantt__row" role="row">
              <span className="gantt__label" role="rowheader">
                <span className={"gantt__swatch tone-" + row.tone} aria-hidden="true"></span>
                <span className="gantt__label-text">
                  {row.href ? <a href={row.href} className="gantt__link">{row.label}</a> : <span>{row.label}</span>}
                  {row.sublabel ? <span className="mono-faint">{row.sublabel}</span> : null}
                </span>
              </span>
              <div className="gantt__track" role="cell">
                {months.map(m => <span key={m} className="gantt__grid" aria-hidden="true"></span>)}
                {right > left ? (
                  <span
                    className={'gantt__bar tone-' + row.tone + (clippedLeft ? ' is-clipped-left' : '') + (clippedRight ? ' is-clipped-right' : '')}
                    style={{ left: left + '%', width: right - left + '%' }}
                    title={`${row.label}: ${row.start} → ${row.end}`}
                  ></span>
                ) : null}
                {todayVisible ? <span className="gantt__today" style={{ left: todayPct + '%' }} aria-hidden="true"></span> : null}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
