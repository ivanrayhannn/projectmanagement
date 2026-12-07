import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'
import { formatShort } from '../../lib/dates.js'
import { nextWorkDay, isWorkDay, workDaysIn } from '../../lib/dailyProgress.js'
import { NOTE_MAX, PEOPLE_MAX, allocationErrors, assignableTargets, isActive, overloadCheck } from '../../lib/resources.js'
import { assignPeople, removeAllocation, updateAllocation } from '../../store/actions.js'
import OverloadWarning from './OverloadWarning.jsx'

const TARGET_OPTIONS = [
  { value: 'function', label: 'Function' },
  { value: 'task', label: 'Task' },
]
const FIELDS = { projectId: 'project', targetId: 'function or task', from: 'start', to: 'end', note: 'note', rows: 'people' }

/**
 * Side panel to assign people to a function or task of a project (PRD Module 4): several people at
 * once, each with the share of their work day it takes, over one period. With `allocation` it
 * changes that one assignment, or removes it; `person` starts a new one with that person.
 */
export default function AllocationForm({ open, onClose, allocation, projectId, person, db, today }) {
  return (
    <Modal side open={open} onClose={onClose} eyebrow="Resources · Assignments" title={allocation ? `Edit ${allocation.id}` : 'Assign people'}>
      {open ? <AllocationFields allocation={allocation} projectId={projectId} person={person} db={db} today={today} onDone={onClose} /> : null}
    </Modal>
  )
}

function AllocationFields({ allocation, projectId, person, db, today, onDone }) {
  const projects = db.projects
  const start = isWorkDay(today) ? today : nextWorkDay(today)
  const [draft, setDraft] = useState(() => ({
    projectId: allocation?.projectId ?? (projectId !== 'all' ? projectId : ''),
    targetType: allocation?.target.type ?? 'function',
    targetId: allocation?.target.id ?? '',
    from: allocation?.from ?? start,
    to: allocation?.to ?? '',
    note: allocation?.note ?? '',
    rows: allocation ? [{ key: 0, person: allocation.person, percent: String(allocation.percent) }] : [{ key: 0, person: person ?? '', percent: '50' }],
  }))
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)
  const [removing, setRemoving] = useState(false)
  // People the draft would take over 100%; while not empty, the overload warning is open.
  const [over, setOver] = useState([])
  const [nextKey, setNextKey] = useState(1)
  const send = useSend(allocation ? `allocation:${allocation.id}` : 'allocation:new')
  const check = next => allocationErrors(next, { db, today, editing: allocation })

  const update = next => {
    setDraft(next)
    send.clear()
    if (tried) setErrors(check(next))
  }
  const change = (field, value) => {
    const next = { ...draft, [field]: value }
    // Another project or kind has other functions and tasks.
    if (field === 'projectId' || field === 'targetType') next.targetId = ''
    update(next)
  }
  const changeRow = (i, field, value) => update({ ...draft, rows: draft.rows.map((r, j) => (j === i ? { ...r, [field]: value } : r)) })
  const addRow = () => {
    update({ ...draft, rows: [...draft.rows, { key: nextKey, person: '', percent: '50' }] })
    setNextKey(k => k + 1)
    requestAnimationFrame(() => document.getElementById(`al-person-${draft.rows.length}`)?.focus())
  }
  const removeRow = i => update({ ...draft, rows: draft.rows.filter((_, j) => j !== i) })

  const submit = event => {
    event.preventDefault()
    const found = check(draft)
    setTried(true)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    const overloaded = overloadCheck(db.allocations, db.manpower, draft, allocation?.id)
    if (overloaded.length) {
      setOver(overloaded)
      return
    }
    save(draft)
  }

  const save = (data, overload = null, overloadReason = '') => {
    const full = { ...data, overload, overloadReason }
    send.run(() => {
      if (allocation ? updateAllocation(allocation.id, full) : assignPeople(full)) {
        setOver([])
        onDone()
      }
    })
  }

  // "Lower to fit" in the warning: the person's share drops to what fits; the warning closes when
  // nobody is over any more, leaving the form to check and send.
  const lowerTo = (personId, percent) => {
    const next = { ...draft, rows: draft.rows.map(r => (r.person === personId ? { ...r, percent: String(percent) } : r)) }
    update(next)
    setOver(overloadCheck(db.allocations, db.manpower, next, allocation?.id))
  }

  const targets = draft.projectId ? assignableTargets(db, draft.projectId) : { functions: [], tasks: [] }
  // An assignment being edited keeps its target even when that is done now.
  const keptTarget = allocation && allocation.target.type === draft.targetType && !(draft.targetType === 'task'
    ? targets.tasks.some(t => t.id === allocation.target.id)
    : targets.functions.some(g => g.items.some(f => f.id === allocation.target.id)))
    ? (draft.targetType === 'task' ? db.tasks.find(t => t.id === allocation.target.id) : db.functions.find(f => f.id === allocation.target.id))
    : null
  const people = db.manpower.filter(m => isActive(m) || m.id === allocation?.person).sort((x, y) => x.name.localeCompare(y.name))
  const days = draft.from && draft.to && draft.to >= draft.from ? workDaysIn(draft.from, draft.to).length : 0
  const rowError = Object.keys(errors).filter(k => k.startsWith('row:')).length
  const errorCount = Object.keys(errors).filter(k => !k.startsWith('row:')).length + rowError

  const field = (key, label, control, note, wide = false) => (
    <label className={'field' + (wide ? ' field--wide' : '') + (errors[key] ? ' field--invalid' : '')}>
      <span className="field__label">{label}</span>
      {control}
      <span id={`al-note-${key}`} className={errors[key] ? 'field__error' : 'hint'}>{errors[key] ?? note}</span>
    </label>
  )
  const props = key => ({
    'aria-invalid': errors[key] ? true : undefined,
    'aria-describedby': `al-note-${key}`,
  })
  const none = draft.targetType === 'task' ? !targets.tasks.length : !targets.functions.length

  return (
    <div className="rs-formwrap">
      <form className="form rs-form" onSubmit={submit} noValidate>
        {field('projectId', 'Project', (
          <select className="input" value={draft.projectId} onChange={e => change('projectId', e.target.value)} {...props('projectId')}>
            <option value="">Choose a project</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </select>
        ), 'Load counts every project a person is on', true)}

        <div className="field field--wide">
          <span className="field__label">Assign to</span>
          <Segmented label="Assign to" options={TARGET_OPTIONS} value={draft.targetType} onChange={value => change('targetType', value)} />
        </div>

        {field('targetId', draft.targetType === 'task' ? 'Task' : 'Function', (
          <select className="input" value={draft.targetId} onChange={e => change('targetId', e.target.value)} {...props('targetId')} disabled={!draft.projectId}>
            <option value="">{!draft.projectId ? 'Choose a project first' : none && !keptTarget ? `No open ${draft.targetType === 'task' ? 'tasks' : 'functions'}` : `Choose a ${draft.targetType}`}</option>
            {keptTarget ? <option value={keptTarget.id}>{keptTarget.code ?? keptTarget.id} · {keptTarget.name ?? keptTarget.title} (done)</option> : null}
            {draft.targetType === 'task'
              ? targets.tasks.map(t => <option key={t.id} value={t.id}>{t.id} · {t.title}</option>)
              : targets.functions.map(g => (
                <optgroup key={g.module.id} label={g.module.name}>
                  {g.items.map(f => <option key={f.id} value={f.id}>{f.code} · {f.name}</option>)}
                </optgroup>
              ))}
          </select>
        ), !draft.projectId ? 'Functions and tasks of the project'
          : none ? `This project has no open ${draft.targetType === 'task' ? 'tasks' : 'functions'}; try ${draft.targetType === 'task' ? 'Function' : 'Task'}.`
            : draft.targetType === 'task' ? 'Open tasks of this project' : 'Functions that are not done, by module', true)}

        {field('from', 'From', (
          <input className="input" type="date" value={draft.from} onChange={e => change('from', e.target.value)} {...props('from')} />
        ), draft.from ? `${isWorkDay(draft.from) ? 'Work day' : 'Not a work day'}, ${formatShort(draft.from)}` : 'First day')}

        {field('to', 'To', (
          <input className="input" type="date" min={draft.from || undefined} value={draft.to} onChange={e => change('to', e.target.value)} {...props('to')} />
        ), days ? `${days} work ${days === 1 ? 'day' : 'days'} in this period` : 'Last day, included')}

        <fieldset className="field--wide rs-people-rows" aria-describedby="al-note-rows">
          <legend className="field__label">People and share of their day</legend>
          {people.length === 0 ? (
            <p className="rs-confirm__warn" role="note">
              <Icon name="triangle-alert" />
              <span>Nobody is active in the manpower list. Add a person or reactivate someone first.</span>
            </p>
          ) : null}
          {draft.rows.map((row, i) => (
            <div key={row.key} className="rs-prow">
              <label className={'field rs-prow__person' + (errors[`row:${i}:person`] ? ' field--invalid' : '')}>
                <span className="sr-only">Person {i + 1}</span>
                <select id={`al-person-${i}`} className="input" value={row.person} onChange={e => changeRow(i, 'person', e.target.value)} {...props(`row:${i}:person`)}>
                  <option value="">Choose a person</option>
                  {people.map(m => <option key={m.id} value={m.id}>{m.name} · {m.role}{isActive(m) ? '' : ' (inactive)'}</option>)}
                </select>
                <span id={`al-note-row:${i}:person`} className={errors[`row:${i}:person`] ? 'field__error' : 'hint'}>
                  {errors[`row:${i}:person`] ?? (row.person ? db.manpower.find(m => m.id === row.person)?.company : '')}
                </span>
              </label>
              <label className={'field rs-prow__pct' + (errors[`row:${i}:percent`] ? ' field--invalid' : '')}>
                <span className="sr-only">Share of the day for person {i + 1}, in percent</span>
                <span className="rs-pct">
                  <input className="input" type="number" inputMode="numeric" min="5" max="100" step="1" value={row.percent} onChange={e => changeRow(i, 'percent', e.target.value)} {...props(`row:${i}:percent`)} />
                  <span aria-hidden="true">%</span>
                </span>
                <span id={`al-note-row:${i}:percent`} className={errors[`row:${i}:percent`] ? 'field__error' : 'hint'}>
                  {errors[`row:${i}:percent`] ?? (row.person && row.percent ? hoursText(db.manpower.find(m => m.id === row.person), row.percent) : '')}
                </span>
              </label>
              {!allocation && draft.rows.length > 1 ? (
                <button type="button" className="icon-btn rs-prow__remove" aria-label={`Remove person ${i + 1}`} onClick={() => removeRow(i)}>
                  <Icon name="x" />
                </button>
              ) : null}
            </div>
          ))}
          {!allocation ? (
            <div className="rs-prow__foot">
              {draft.rows.length < PEOPLE_MAX ? (
                <button type="button" className="btn btn--ghost btn--sm" onClick={addRow}>
                  <Icon name="plus" />
                  Add another person
                </button>
              ) : <span className="hint">{PEOPLE_MAX} people at most in one go.</span>}
              <span id="al-note-rows" className={errors.rows ? 'field__error' : 'hint'}>{errors.rows ?? 'Each person gets their own assignment line.'}</span>
            </div>
          ) : null}
        </fieldset>

        {field('note', 'Note (optional)', (
          <textarea className="input" rows={2} value={draft.note} onChange={e => change('note', e.target.value)} {...props('note')} />
        ), `What they do on it; ${draft.note.trim().length} of ${NOTE_MAX} characters`, true)}

        <SendError send={send} />
        {removing ? null : (
          <div className="form__actions rs-form__actions">
            {allocation ? (
              <button type="button" className="btn btn--ghost rs-form__deactivate" onClick={() => setRemoving(true)}>
                <Icon name="trash-2" />
                Remove
              </button>
            ) : null}
            <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
            <SendButton send={send} label={allocation ? 'Save changes' : draft.rows.length > 1 ? `Assign ${draft.rows.length} people` : 'Assign'} />
          </div>
        )}
        <span className="sr-only" role="status">
          {tried && errorCount ? `${errorCount} ${errorCount === 1 ? 'field needs' : 'fields need'} a fix: ${[...Object.keys(FIELDS).filter(f => errors[f]).map(f => FIELDS[f]), ...(rowError ? ['people'] : [])].join(', ')}.` : ''}
        </span>
      </form>

      <OverloadWarning over={over} editing={Boolean(allocation)} send={send} onLower={lowerTo}
        onBack={() => { setOver([]); send.clear() }} onConfirm={reason => save(draft, over, reason)} />
      {removing ? <RemoveAllocation allocation={allocation} db={db} onCancel={() => setRemoving(false)} onDone={onDone} /> : null}
    </div>
  )
}

/** Hours a share of the day makes for a person: "4 h a day". */
function hoursText(person, percent) {
  const pct = Number(percent)
  if (!person || !Number.isFinite(pct)) return ''
  const h = Math.round(person.hoursPerDay * pct / 10) / 10
  return `${h} h of ${person.hoursPerDay} h a day`
}

function RemoveAllocation({ allocation, db, onCancel, onDone }) {
  const send = useSend(`allocation:remove:${allocation.id}`)
  const person = db.manpower.find(m => m.id === allocation.person)
  return (
    <div className="rs-confirm" role="group" aria-labelledby="al-remove-title">
      <div className="rs-confirm__head">
        <h3 id="al-remove-title" className="rs-confirm__title">Remove {allocation.id}?</h3>
        <p className="hint">
          {person?.name ?? allocation.person} comes off this work from {formatShort(allocation.from)} to {formatShort(allocation.to)}, and their load drops by {allocation.percent}% on those days.
          To stop it early instead, change the end date.
        </p>
      </div>
      <SendError send={send} what="removed" />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Keep it</button>
        <SendButton send={send} type="button" className="btn btn--danger" icon="trash-2" label="Remove" busyLabel="Removing…"
          onClick={() => send.run(() => removeAllocation(allocation.id) && onDone())} />
      </div>
    </div>
  )
}
