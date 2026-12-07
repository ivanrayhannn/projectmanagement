import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { addDays, formatDate, formatShort } from '../../lib/dates.js'
import { dayOff } from '../../lib/dailyProgress.js'
import { LOAD_BANDS, loadBand, weekDetail } from '../../lib/resources.js'
import { CompanyBadge } from './ManpowerTable.jsx'

const hoursText = h => `${Number.isInteger(h) ? h : h.toFixed(1)} h`

/**
 * Side panel for one heatmap cell (PRD Module 4): a person's week, day by day, and the assignment
 * lines that fill it with the hours each takes. Over 100% it says how many hours to move. The
 * arrows step to the week before or after; `onWeek` changes the week shown.
 */
export default function WeekPanel({ person, monday, db, thisWeek, canManage, onClose, onWeek, onOpenPerson, onEditAllocation }) {
  const open = Boolean(person && monday)
  return (
    <Modal side open={open} onClose={onClose} eyebrow={person ? `Resources · ${person.name}` : 'Resources'}
      title={monday ? `${monday === thisWeek ? 'This week' : 'Week of'} ${formatShort(monday)}` : ''}
      actions={open ? (
        <>
          <button type="button" className="icon-btn" onClick={() => onWeek(addDays(monday, -7))} aria-label="Week before" title="Week before">
            <Icon name="arrow-left" />
          </button>
          <button type="button" className="icon-btn" onClick={() => onWeek(addDays(monday, 7))} aria-label="Week after" title="Week after">
            <Icon name="arrow-right" />
          </button>
        </>
      ) : null}>
      {open ? <WeekBody person={person} monday={monday} db={db} canManage={canManage} onOpenPerson={onOpenPerson} onEditAllocation={onEditAllocation} /> : null}
    </Modal>
  )
}

function WeekBody({ person, monday, db, canManage, onOpenPerson, onEditAllocation }) {
  const week = weekDetail(db.allocations, person, monday, dayOff)
  const projectCode = id => db.projects.find(p => p.id === id)?.code ?? id
  const target = a => {
    if (a.target.type === 'function') {
      const f = db.functions.find(x => x.id === a.target.id)
      return { kind: 'Function', code: f?.code ?? a.target.id, name: f?.name ?? 'Function not found', href: f ? `#/functions?project=${f.projectId}&fn=${f.id}` : null }
    }
    const t = db.tasks.find(x => x.id === a.target.id)
    return { kind: 'Task', code: a.target.id, name: t?.title ?? 'Task not found', href: t ? `#/board?task=${t.id}` : null }
  }
  const extra = week.percent != null ? Math.round((week.hours - week.capacity) * 10) / 10 : 0
  const free = week.percent != null ? Math.round((week.capacity - week.hours) * 10) / 10 : 0

  return (
    <div className="rs-weekpanel">
      <div className="rs-week-sum">
        <span className="rs-who">
          <span>
            <button type="button" className="rs-person rs-person-link" onClick={() => onOpenPerson(person.id)}>{person.name}</button>
            <span className="meta-text">{person.role} · {person.hoursPerDay} h/day</span>
          </span>
        </span>
        <CompanyBadge person={person} />
        <p className="hint">{formatDate(monday)} to {formatDate(addDays(monday, 4))}</p>
      </div>

      {week.percent == null ? (
        <div className="rs-state rs-held__empty">
          <Icon name="calendar" />
          <p className="rs-state__title">No work days this week.</p>
          <p className="hint">{week.days.filter(d => d.off).map(d => `${d.name} ${formatShort(d.date)}: ${d.off.name}`).join('; ')}</p>
        </div>
      ) : (
        <>
          <dl className="rs-person-sum__facts">
            <div>
              <dt className="label-sm">Load</dt>
              <dd><Tag tone={LOAD_BANDS[week.band].tone}>{week.percent}%<span className="sr-only">, {LOAD_BANDS[week.band].text}</span></Tag></dd>
            </div>
            <div>
              <dt className="label-sm">Booked</dt>
              <dd>{hoursText(week.hours)} of {hoursText(week.capacity)}</dd>
            </div>
            <div>
              <dt className="label-sm">Work days</dt>
              <dd>{week.days.length - week.days.filter(d => d.off).length} of 5</dd>
            </div>
          </dl>

          {week.band === 'over' ? (
            <p className="rs-confirm__warn rs-week-alert" role="note">
              <Icon name="triangle-alert" />
              <span>
                {hoursText(extra)} over capacity this week{week.peak > week.percent ? `, and ${week.peak}% on the busiest day` : ''}.
                {canManage ? ' Lower a share or move a line below to bring it to 100%.' : ' The PM can lower a share or move a line.'}
              </span>
            </p>
          ) : week.peak > 100 ? (
            <p className="rs-confirm__warn rs-week-alert" role="note">
              <Icon name="triangle-alert" />
              <span>The week averages {week.percent}%, but some days go over 100% (up to {week.peak}%).</span>
            </p>
          ) : (
            <p className="hint">{free > 0 ? `${hoursText(free)} free this week.` : 'Fully booked this week.'}</p>
          )}

          <section aria-labelledby="rs-days-title" className="rs-held">
            <h3 id="rs-days-title" className="rs-held__heading">Day by day</h3>
            <ol className="rs-days">
              {week.days.map(d => (
                <li key={d.date} className={'rs-day' + (d.load == null ? ' rs-day--off' : ` rs-heat--${loadBand(d.load)}`)}>
                  <span className="rs-day__name">{d.name} <span className="meta-text">{formatShort(d.date)}</span></span>
                  {d.load == null ? (
                    <span className="rs-day__off">Day off</span>
                  ) : (
                    <span className="rs-day__value">
                      {d.load > 100 ? <Icon name="triangle-alert" /> : null}
                      {d.load}%
                      <span className="sr-only">, {LOAD_BANDS[loadBand(d.load)].text}</span>
                    </span>
                  )}
                </li>
              ))}
            </ol>
            {week.days.some(d => d.off) ? (
              <p className="hint">{week.days.filter(d => d.off).map(d => `${d.name} ${formatShort(d.date)}: ${d.off.name}`).join('; ')}. Days off do not count in the load.</p>
            ) : null}
          </section>

          <section aria-labelledby="rs-lines-title" className="rs-held">
            <div className="rs-held__head">
              <h3 id="rs-lines-title" className="rs-held__heading">Assignments this week <span className="rs-held__count">{week.lines.length}</span></h3>
              <span className="hint">Hours are the share of the day times the work days each line covers this week.</span>
            </div>
            {week.lines.length === 0 ? (
              <p className="hint">Nothing assigned this week.</p>
            ) : (
              <ul className="rs-held__list">
                {week.lines.map(({ allocation: a, days, hours }) => {
                  const t = target(a)
                  return (
                    <li key={a.id} className="rs-held__item">
                      <Icon name={t.kind === 'Task' ? 'list-checks' : 'list-tree'} />
                      <div className="rs-held__main">
                        <span className="rs-held__title">
                          <span className="meta-text">{t.kind} {t.code}</span>{' '}
                          {t.href ? <a href={t.href}>{t.name}</a> : <span>{t.name}</span>}
                        </span>
                        <span className="meta-text">
                          {projectCode(a.projectId)} · {a.percent}% of the day · {days} of {week.days.length - week.days.filter(d => d.off).length} work days · runs {formatShort(a.from)} to {formatShort(a.to)}
                        </span>
                      </div>
                      <div className="rs-held__side">
                        <span className="rs-line-hours">{hoursText(hours)}</span>
                        {canManage ? (
                          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onEditAllocation(a.id)} aria-label={`Edit ${a.id}`}>
                            <Icon name="pencil" />
                            Edit
                          </button>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
                <li className="rs-held__item rs-line-total">
                  <span aria-hidden="true"></span>
                  <span className="rs-held__main">Total</span>
                  <span className="rs-held__side"><span className="rs-line-hours">{hoursText(week.hours)}</span></span>
                </li>
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}
