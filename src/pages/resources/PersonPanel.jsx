import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { FUNCTION_STATUS } from '../../data/functions.js'
import { describeTarget } from '../../data/lookup.js'
import { TASK_STATUSES } from '../../data/tasks.js'
import { formatDate, formatShort, weekStart } from '../../lib/dates.js'
import { LOAD_BANDS, dayLoad, heldBy, isActive, weekLoad } from '../../lib/resources.js'
import { CompanyBadge } from './ManpowerTable.jsx'

const taskStatus = Object.fromEntries(TASK_STATUSES.map(s => [s.id, s]))
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Side panel with everything one person holds (PRD Module 4): their assignment lines now, later
 * and before, and open board tasks or functions they own that have no assignment line, so do not
 * count in their load. `onAssign` opens the assign form for them.
 */
export default function PersonPanel({ person, db, today, canManage, onClose, onAssign, onEditAllocation }) {
  return (
    <Modal side open={Boolean(person)} onClose={onClose} eyebrow="Resources · Person" title={person?.name ?? ''}
      actions={person && canManage && isActive(person) ? (
        <button type="button" className="btn btn--primary btn--sm" onClick={() => onAssign(person.id)}>
          <Icon name="plus" />
          Assign
        </button>
      ) : null}>
      {person ? <PersonBody person={person} db={db} today={today} canManage={canManage} onAssign={onAssign} onEditAllocation={onEditAllocation} /> : null}
    </Modal>
  )
}

function PersonBody({ person, db, today, canManage, onAssign, onEditAllocation }) {
  const held = heldBy(db, person.id, today)
  const week = weekLoad(db.allocations, person, weekStart(today))
  const todayLoad = dayLoad(db.allocations, person.id, today)
  const projectCode = id => db.projects.find(p => p.id === id)?.code ?? id
  const total = held.active.length + held.upcoming.length + held.unplanned.length

  const where = item => {
    if (item.projectId) return projectCode(item.projectId)
    const target = item.kind === 'task' ? describeTarget(item.item?.target) : null
    return target ? target.code : null
  }
  const href = item => (item.kind === 'task'
    ? `#/board?task=${item.id}`
    : `#/functions?project=${item.projectId}&fn=${item.id}`)
  const status = item => {
    if (!item.item) return null
    if (item.kind === 'task') {
      const s = taskStatus[item.item.status]
      return s ? <Tag tone={s.tone}>{s.label}</Tag> : null
    }
    const s = FUNCTION_STATUS[item.item.status]
    return s ? <Tag tone={s.tone}>{s.label}{item.item.status !== 'not-started' ? ` · ${item.item.progress}%` : ''}</Tag> : null
  }

  const row = item => {
    const a = item.allocation
    const meta = [
      where(item),
      a ? `${a.percent}% of the day` : null,
      a ? `${formatShort(a.from)} to ${formatShort(a.to)}` : null,
      !a && item.kind === 'task' && item.item?.due ? `due ${formatShort(item.item.due)}` : null,
      !a && item.kind === 'function' ? 'PIC' : null,
    ].filter(Boolean)
    return (
      <li key={item.key} className="rs-held__item">
        <Icon name={item.kind === 'task' ? 'list-checks' : 'list-tree'} />
        <div className="rs-held__main">
          <span className="rs-held__title">
            <span className="meta-text">{item.kind === 'task' ? 'Task' : 'Function'} {item.code}</span>{' '}
            {item.item ? <a href={href(item)}>{item.name}</a> : <span>{item.name}</span>}
          </span>
          <span className="meta-text">{meta.join(' · ')}</span>
          {a?.note ? <span className="hint">{a.note}</span> : null}
        </div>
        <div className="rs-held__side">
          {status(item)}
          {a && canManage ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onEditAllocation(a.id)} aria-label={`Edit ${a.id}`}>
              <Icon name="pencil" />
              Edit
            </button>
          ) : null}
        </div>
      </li>
    )
  }

  const section = (id, title, items, note) => (
    <section className="rs-held" aria-labelledby={`rs-held-${id}`}>
      <div className="rs-held__head">
        <h3 id={`rs-held-${id}`} className="rs-held__heading">{title} <span className="rs-held__count">{items.length}</span></h3>
        {note ? <span className="hint">{note}</span> : null}
      </div>
      <ul className="rs-held__list">{items.map(row)}</ul>
    </section>
  )

  return (
    <div className="rs-personpanel">
      <div className="rs-person-sum">
        <span className="meta-text">{person.role}</span>
        <CompanyBadge person={person} />
        <dl className="rs-person-sum__facts">
          <div><dt className="label-sm">Capacity</dt><dd>{person.hoursPerDay} h/day</dd></div>
          <div>
            <dt className="label-sm">Today</dt>
            <dd>{todayLoad == null ? 'Not a work day' : `${todayLoad}% booked`}</dd>
          </div>
          <div>
            <dt className="label-sm">This week</dt>
            <dd>{week ? <Tag tone={LOAD_BANDS[week.band].tone}>{week.percent}%<span className="sr-only">, {LOAD_BANDS[week.band].text}</span></Tag> : '–'}</dd>
          </div>
        </dl>
        {!isActive(person) ? (
          <p className="rs-inactive-note" role="note">
            <Icon name="user-round-x" />
            <span>Inactive since {formatDate(person.inactiveSince)}.{person.inactiveReason ? ` ${person.inactiveReason}` : ''} Hand the work below to someone else.</span>
          </p>
        ) : null}
      </div>

      {total === 0 ? (
        <div className="rs-state rs-held__empty">
          <Icon name="list-checks" />
          <p className="rs-state__title">{person.name.split(' ')[0]} holds nothing right now.</p>
          <p className="hint">No assignment line runs now or later, and no open task or function names them.</p>
          {canManage && isActive(person) ? (
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => onAssign(person.id)}>
              <Icon name="plus" />
              Assign to a function or task
            </button>
          ) : null}
        </div>
      ) : null}

      {held.active.length ? section('active', 'Now', held.active, `${plural(held.active.length, 'assignment')} running today`) : null}
      {held.upcoming.length ? section('upcoming', 'Starting later', held.upcoming, 'Counts in the load from its start') : null}
      {held.unplanned.length ? section('unplanned', 'Not in the load', held.unplanned,
        'Open tasks and functions that name them, without an assignment line running now or later, so the heatmap does not count them.') : null}
      {held.ended.length ? (
        <details className="rs-held rs-held--ended">
          <summary className="rs-held__heading">Ended <span className="rs-held__count">{held.ended.length}</span></summary>
          <ul className="rs-held__list">{held.ended.map(row)}</ul>
        </details>
      ) : null}
    </div>
  )
}
