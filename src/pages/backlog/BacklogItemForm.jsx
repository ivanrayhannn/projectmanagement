import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'
import { POINT_SCALE } from '../../data/sprints.js'
import { ISSUE_TYPES } from '../../data/tasks.js'
import { TEAM } from '../../data/team.js'
import { DESCRIPTION_MAX, ESTIMATE_MAX, ITEM_TYPES, TITLE_MAX, deleteBlockers, itemErrors, openSprints } from '../../lib/backlog.js'
import { TODAY, addDays, formatShort } from '../../lib/dates.js'
import { deleteBacklogItem, saveBacklogItem } from '../../store/actions.js'

const TYPE_OPTIONS = ITEM_TYPES.map(id => ({ value: id, label: ISSUE_TYPES.find(t => t.id === id).label }))
const PLACE_OPTIONS = [
  { value: 'bottom', label: 'Bottom' },
  { value: 'top', label: 'Top' },
]
const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low']
const FIELDS = { title: 'title', type: 'type', priority: 'priority', points: 'story points', sprint: 'sprint', assignee: 'assignee', estimate: 'estimate', due: 'due date', description: 'description' }

/**
 * Modal to add a backlog item or change one (PRD Module 7): title, type, priority, story points,
 * where it goes (the backlog, top or bottom, or an open sprint), who works on it, the estimate in
 * hours, the due date and a description. An item without work, sub-tasks or assignments on it can
 * be deleted from here; otherwise the modal says what keeps it.
 */
export default function BacklogItemForm({ open, item, db, projectId, onClose }) {
  return (
    <Modal open={open} onClose={onClose} eyebrow="Backlog & Sprint" title={item ? `Edit ${item.id}` : 'Add backlog item'}>
      {open ? <ItemFields key={item?.id ?? 'new'} item={item} db={db} projectId={projectId} onDone={onClose} /> : null}
    </Modal>
  )
}

function ItemFields({ item, db, projectId, onDone }) {
  const sprints = openSprints(db, projectId)
  // A new item is due at the end of its sprint, or two weeks out in the backlog, until the date is set by hand.
  const dueFor = sprintId => db.sprints.find(s => s.id === sprintId)?.end ?? addDays(TODAY, 14)
  const [draft, setDraft] = useState(() => ({
    id: item?.id,
    title: item?.title ?? '',
    type: ITEM_TYPES.includes(item?.type) ? item.type : 'story',
    priority: item?.priority ?? 'Medium',
    points: item?.points != null ? String(item.points) : '',
    sprint: item?.sprint && sprints.some(s => s.id === item.sprint) ? item.sprint : '',
    place: 'bottom',
    assignee: item?.assignee ?? '',
    estimate: item ? String(item.estimate) : '4',
    due: item?.due ?? dueFor(''),
    description: item?.description ?? '',
  }))
  const [dueSet, setDueSet] = useState(Boolean(item))
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const send = useSend(item ? `backlog:${item.id}` : 'backlog:new')
  const check = next => itemErrors(next, { db, projectId, team: TEAM, scale: POINT_SCALE, before: item })
  // A closed sprint cannot take items; an item still in one shows where it is.
  const closedSprint = item?.sprint && !sprints.some(s => s.id === item.sprint) ? db.sprints.find(s => s.id === item.sprint) : null

  const change = (field, value) => {
    const next = { ...draft, [field]: value }
    if (field === 'sprint' && !dueSet) next.due = dueFor(value)
    if (field === 'due') setDueSet(true)
    setDraft(next)
    send.clear()
    if (tried) setErrors(check(next))
  }

  const submit = event => {
    event.preventDefault()
    const found = check(draft)
    setTried(true)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    send.run(() => saveBacklogItem(draft, projectId) && onDone())
  }

  const field = (key, label, control, note, wide = false) => (
    <label className={'field' + (wide ? ' field--wide' : '') + (errors[key] ? ' field--invalid' : '')}>
      <span className="field__label">{label}</span>
      {control}
      <span id={`bl-note-${key}`} className={errors[key] ? 'field__error' : 'hint'}>{errors[key] ?? note}</span>
    </label>
  )
  const props = key => ({ 'aria-invalid': errors[key] ? true : undefined, 'aria-describedby': `bl-note-${key}` })
  const sprint = db.sprints.find(s => s.id === draft.sprint)
  const titleLength = draft.title.trim().length

  return (
    <div className="bl-formwrap">
      <form className="form" onSubmit={submit} noValidate>
        {field('title', 'Title', (
          <input className="input" autoComplete="off" value={draft.title} onChange={e => change('title', e.target.value)} {...props('title')}
            placeholder="Like: Vendor gets an email when an ASN is rejected" />
        ), titleLength > TITLE_MAX - 20 ? `${titleLength} of ${TITLE_MAX} characters` : 'What the user or the team gets, in a few words', true)}

        <div className={'field field--wide' + (errors.type ? ' field--invalid' : '')}>
          <span className="field__label">Type</span>
          <Segmented label="Type" options={TYPE_OPTIONS} value={draft.type} onChange={value => change('type', value)} />
          <span className={errors.type ? 'field__error' : 'hint'}>
            {errors.type ?? { story: 'A piece of value for the user, estimated in story points', task: 'Work the team needs done, like a script or a setup', bug: 'Something that works wrong and needs a fix' }[draft.type]}
          </span>
        </div>

        {field('priority', 'Priority', (
          <select className="input" value={draft.priority} onChange={e => change('priority', e.target.value)} {...props('priority')}>
            {PRIORITIES.map(p => <option key={p}>{p}</option>)}
          </select>
        ), 'How urgent it is; the rank in the backlog sets the order of work')}

        {field('points', 'Story points', (
          <select className="input" value={draft.points} onChange={e => change('points', e.target.value)} {...props('points')}>
            <option value="">Not estimated</option>
            {POINT_SCALE.map(n => <option key={n} value={String(n)}>{n}</option>)}
          </select>
        ), 'Relative size; the team estimates together')}

        {field('sprint', 'Goes into', (
          <select className="input" value={draft.sprint} onChange={e => change('sprint', e.target.value)} {...props('sprint')}>
            <option value="">Backlog</option>
            {sprints.map(s => <option key={s.id} value={s.id}>{s.name} ({s.state === 'active' ? 'running' : 'planned'})</option>)}
          </select>
        ), closedSprint ? `Was in ${closedSprint.name}, which is closed` : sprint ? `${formatShort(sprint.start)} to ${formatShort(sprint.end)}. Goal: ${sprint.goal}` : 'Waits in the backlog until a sprint takes it')}

        {!item && !draft.sprint ? (
          <div className="field">
            <span className="field__label">Place in the backlog</span>
            <Segmented label="Place in the backlog" options={PLACE_OPTIONS} value={draft.place} onChange={value => change('place', value)} />
            <span className="hint">{draft.place === 'top' ? 'Rank 1: the next sprint takes it first' : 'After every item now in the backlog'}</span>
          </div>
        ) : null}

        {field('assignee', 'Assignee', (
          <select className="input" value={draft.assignee} onChange={e => change('assignee', e.target.value)} {...props('assignee')}>
            {draft.assignee ? null : <option value="">Pick a person</option>}
            {TEAM.map(m => <option key={m.id} value={m.id}>{m.name} · {m.role}</option>)}
          </select>
        ), 'Who works on it; can change at sprint planning')}

        {field('estimate', 'Estimate (hours)', (
          <input className="input" type="number" inputMode="decimal" min="0.5" max={ESTIMATE_MAX} step="0.5" value={draft.estimate} onChange={e => change('estimate', e.target.value)} {...props('estimate')} />
        ), 'Hours of work, for timesheets and load')}

        {field('due', 'Due date', (
          <input className="input" type="date" value={draft.due} onChange={e => change('due', e.target.value)} {...props('due')} />
        ), sprint ? `By the end of ${sprint.name}, ${formatShort(sprint.end)}` : 'When it is needed by')}

        {field('description', 'Description (optional)', (
          <textarea className="input" rows={4} value={draft.description} onChange={e => change('description', e.target.value)} {...props('description')} />
        ), `The why and the details; acceptance criteria can be added on the issue. Up to ${DESCRIPTION_MAX} characters.`, true)}

        <SendError send={send} />
        {confirming ? null : (
          <div className="form__actions bl-form__actions">
            {item ? (
              <button type="button" className="btn btn--ghost bl-form__delete" onClick={() => setConfirming(true)}>
                <Icon name="trash-2" />
                Delete
              </button>
            ) : null}
            <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
            <SendButton send={send} label={item ? 'Save changes' : 'Add item'} />
          </div>
        )}
        <span className="sr-only" role="status">
          {tried && Object.keys(errors).length ? `${Object.keys(errors).length} ${Object.keys(errors).length === 1 ? 'field needs' : 'fields need'} a fix: ${Object.keys(FIELDS).filter(f => errors[f]).map(f => FIELDS[f]).join(', ')}.` : ''}
        </span>
      </form>

      {confirming ? <DeleteItem item={item} db={db} onCancel={() => setConfirming(false)} onDone={onDone} /> : null}
    </div>
  )
}

/** Confirm a delete, or say what keeps the item (work logged, sub-tasks, assignments). */
function DeleteItem({ item, db, onCancel, onDone }) {
  const send = useSend(`backlog:delete:${item.id}`)
  const blockers = deleteBlockers(db, item)
  return (
    <section className="form bl-confirm" aria-labelledby="bl-delete-title">
      <div className="field--wide">
        <h3 id="bl-delete-title" className="bl-confirm__title">{blockers.length ? `${item.id} cannot be deleted` : `Delete ${item.id}?`}</h3>
        {blockers.length ? (
          <p className="bl-confirm__warn" role="note">
            <Icon name="triangle-alert" />
            <span>It has {blockers.join(', ')}. Its history has to stay, so it cannot be deleted; set it to Done when the work is finished.</span>
          </p>
        ) : (
          <p className="hint">“{item.title}” leaves the backlog and the board for good, with its comments and links. This cannot be undone.</p>
        )}
      </div>
      <SendError send={send} what="deleted" />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel} autoFocus>
          <Icon name="arrow-left" />
          {blockers.length ? 'Back to the form' : 'Keep it'}
        </button>
        {blockers.length ? null : (
          <SendButton send={send} type="button" className="btn btn--danger" icon="trash-2" label={`Delete ${item.id}`} busyLabel="Deleting…"
            onClick={() => send.run(() => deleteBacklogItem(item.id) && onDone())} />
        )}
      </div>
    </section>
  )
}
