import { useState } from 'react'
import Avatar from '../../components/ui/Avatar.jsx'
import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'
import { memberById } from '../../data/lookup.js'
import { issueType } from '../../data/tasks.js'
import { SPRINT_GOAL_MAX, averageVelocity, newSprintDraft, planSummary, pointsOf, projectItems, sprintErrors } from '../../lib/backlog.js'
import { TODAY, formatDate, formatShort } from '../../lib/dates.js'
import { LOAD_BANDS } from '../../lib/resources.js'
import { saveSprintPlan } from '../../store/actions.js'
import { pointsText } from './ItemRow.jsx'

const FIELDS = { name: 'name', start: 'first day', end: 'last day', goal: 'goal' }
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Side panel to plan a sprint (PRD Module 7): a new one, or a planned one changed. Name, dates and
 * goal; the items it takes, picked from the backlog in rank order; and what they add up to: story
 * points against the team's average velocity, and each person's hours against what they can work
 * in the sprint's work days.
 */
export default function SprintPlanForm({ open, sprint, db, projectId, onClose }) {
  return (
    <Modal side open={open} onClose={onClose} eyebrow="Backlog & Sprint · Sprint planning" title={sprint ? `Plan ${sprint.name}` : 'Plan a new sprint'}>
      {open ? <PlanFields key={sprint?.id ?? 'new'} sprint={sprint} db={db} projectId={projectId} onDone={onClose} /> : null}
    </Modal>
  )
}

function PlanFields({ sprint, db, projectId, onDone }) {
  const [draft, setDraft] = useState(() => (sprint
    ? { id: sprint.id, name: sprint.name, goal: sprint.goal ?? '', start: sprint.start, end: sprint.end }
    : newSprintDraft(db, projectId, TODAY)))
  const all = projectItems(db, projectId)
  // What can go in: the items already in this sprint, then the open backlog, in rank order.
  const sprintIds = new Set(db.sprints.filter(s => s.projectId === projectId).map(s => s.id))
  const candidates = all.filter(t => (sprint && t.sprint === sprint.id) || ((!t.sprint || !sprintIds.has(t.sprint)) && t.status !== 'done'))
  const [chosen, setChosen] = useState(() => new Set(sprint ? all.filter(t => t.sprint === sprint.id).map(t => t.id) : []))
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)
  const send = useSend(sprint ? `sprint:${sprint.id}` : 'sprint:new')
  const check = next => sprintErrors(next, { db, projectId, editingId: sprint?.id })

  const velocity = averageVelocity(db, projectId)
  const picked = candidates.filter(t => chosen.has(t.id))
  const summary = planSummary(db, picked, draft)
  const over = velocity != null && summary.points > velocity

  const change = (field, value) => {
    const next = { ...draft, [field]: value }
    setDraft(next)
    send.clear()
    if (tried) setErrors(check(next))
  }
  const toggle = id => {
    const next = new Set(chosen)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setChosen(next)
    send.clear()
  }
  // Take items from the top of the backlog until the next one would pass the average velocity.
  const fillToVelocity = () => {
    const next = new Set(chosen)
    let points = pointsOf(candidates.filter(t => next.has(t.id)))
    for (const t of candidates) {
      if (next.has(t.id)) continue
      if (t.points == null || points + t.points > velocity) break
      next.add(t.id)
      points += t.points
    }
    setChosen(next)
    send.clear()
  }
  const canFill = velocity != null && candidates.some(t => !chosen.has(t.id)) && (() => {
    const first = candidates.find(t => !chosen.has(t.id))
    return first.points != null && summary.points + first.points <= velocity
  })()

  const submit = event => {
    event.preventDefault()
    const found = check(draft)
    setTried(true)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    send.run(() => saveSprintPlan(draft, projectId, picked.map(t => t.id)) && onDone())
  }

  const field = (key, label, control, note, wide = false) => (
    <label className={'field' + (wide ? ' field--wide' : '') + (errors[key] ? ' field--invalid' : '')}>
      <span className="field__label">{label}</span>
      {control}
      <span id={`sp-note-${key}`} className={errors[key] ? 'field__error' : 'hint'}>{errors[key] ?? note}</span>
    </label>
  )
  const props = key => ({ 'aria-invalid': errors[key] ? true : undefined, 'aria-describedby': `sp-note-${key}` })
  const share = velocity ? Math.min(100, Math.round((summary.points / velocity) * 100)) : 0

  return (
    <form className="form bl-plan-form" onSubmit={submit} noValidate>
      {field('name', 'Name', (
        <input className="input" autoComplete="off" value={draft.name} onChange={e => change('name', e.target.value)} {...props('name')} />
      ), 'Like: Sprint 8')}
      <div className="field bl-plan-form__days" aria-live="polite">
        <span className="field__label">Length</span>
        <span className="bl-plan-form__value">{summary.days ? plural(summary.days, 'work day') : '–'}</span>
        <span className="hint">On the company calendar; weekends and holidays left out</span>
      </div>
      {field('start', 'First day', (
        <input className="input" type="date" value={draft.start} onChange={e => change('start', e.target.value)} {...props('start')} />
      ), draft.start ? formatDate(draft.start) : 'The day the sprint starts')}
      {field('end', 'Last day', (
        <input className="input" type="date" value={draft.end} onChange={e => change('end', e.target.value)} {...props('end')} />
      ), draft.end ? formatDate(draft.end) : 'The day of the review')}
      {field('goal', 'Sprint goal', (
        <textarea className="input" rows={2} value={draft.goal} onChange={e => change('goal', e.target.value)} {...props('goal')}
          placeholder="Like: Vendors receive invoices 810 for shipped ASNs" />
      ), `One outcome the team commits to; up to ${SPRINT_GOAL_MAX} characters`, true)}

      <section className="field--wide bl-plan" aria-labelledby="sp-items-title">
        <div className="bl-plan__head">
          <h3 id="sp-items-title" className="bl-plan__title">Items <span className="bl-count">{picked.length}</span></h3>
          {canFill ? (
            <button type="button" className="btn btn--secondary btn--sm" onClick={fillToVelocity}>
              <Icon name="list-checks" />
              Take top items up to {pointsText(velocity)}
            </button>
          ) : null}
        </div>

        <div className={'bl-plan__meter' + (over ? ' is-over' : '')} aria-live="polite">
          <span className="bl-plan__points">
            <strong>{pointsText(summary.points)}</strong> planned
            {velocity != null ? <span className="meta-text"> · average velocity {pointsText(velocity)}</span> : <span className="meta-text"> · no closed sprint yet, so no velocity</span>}
          </span>
          {velocity != null ? <ProgressBar value={share} tone={over ? 'var(--color-danger)' : 'var(--color-positive)'} /> : null}
          {over ? (
            <p className="bl-plan__warn"><Icon name="triangle-alert" /><span>{summary.points - velocity} points more than the team usually completes. Take something out, or agree the stretch with the team.</span></p>
          ) : null}
          {summary.unestimated ? <p className="hint">{plural(summary.unestimated, 'item')} not estimated; the total leaves {summary.unestimated === 1 ? 'it' : 'them'} out.</p> : null}
          {summary.lateDue ? <p className="hint">{plural(summary.lateDue, 'item')} due after {formatShort(draft.end)} will be due on the last day of the sprint.</p> : null}
        </div>

        {candidates.length ? (
          <ul className="bl-plan__list">
            {candidates.map(t => {
              const type = issueType(t)
              const member = memberById[t.assignee]
              const fromSprint = sprint && t.sprint === sprint.id
              return (
                <li key={t.id}>
                  <label className={'bl-pick' + (chosen.has(t.id) ? ' is-on' : '')}>
                    <input type="checkbox" checked={chosen.has(t.id)} onChange={() => toggle(t.id)} />
                    <span className="bl-item__type" title={type.label}><Icon name={type.icon} /><span className="sr-only">{type.label}</span></span>
                    <span className="bl-pick__main">
                      <span className="bl-pick__title"><span className="meta-text">{t.id}</span> {t.title}</span>
                      <span className="meta-text">
                        {fromSprint ? 'In this sprint' : `Backlog rank ${all.filter(x => (!x.sprint || !sprintIds.has(x.sprint)) && x.status !== 'done').indexOf(t) + 1}`}
                        {member ? ` · ${member.name.split(' ')[0]}` : ''} · {t.estimate} h · {t.priority}
                      </span>
                    </span>
                    <span className={'bl-pts' + (t.points == null ? ' bl-pts--none' : '')}>
                      {t.points ?? '–'}<span className="sr-only">{t.points == null ? ' not estimated' : ' story points'}</span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="hint bl-plan__none">The backlog has no open items. Add items first, then plan them in.</p>
        )}
      </section>

      {summary.people.length ? (
        <section className="field--wide bl-plan" aria-labelledby="sp-team-title">
          <h3 id="sp-team-title" className="bl-plan__title">Team hours</h3>
          <p className="hint">Estimates of the items picked against each person's hours over {plural(summary.days, 'work day')}. Work on other projects is not counted here; the Resources page shows it.</p>
          <ul className="bl-plan__team">
            {summary.people.map(p => {
              const member = memberById[p.id]
              return (
                <li key={p.id} className="bl-plan__person">
                  <Avatar name={member?.name ?? p.id} size="sm" />
                  <span className="bl-plan__name">{member?.name ?? p.id}</span>
                  <span className="meta-text">{plural(p.items, 'item')} · {p.hours} of {p.capacity} h</span>
                  {p.band ? <Tag tone={LOAD_BANDS[p.band].tone}>{p.percent}%<span className="sr-only">, {LOAD_BANDS[p.band].text}</span></Tag> : null}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      <SendError send={send} />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
        <SendButton send={send} label={sprint ? 'Save plan' : `Plan ${draft.name.trim() && !errors.name ? draft.name.trim() : 'sprint'}`} />
      </div>
      <span className="sr-only" role="status">
        {tried && Object.keys(errors).length ? `${Object.keys(errors).length} ${Object.keys(errors).length === 1 ? 'field needs' : 'fields need'} a fix: ${Object.keys(FIELDS).filter(f => errors[f]).map(f => FIELDS[f]).join(', ')}.` : ''}
      </span>
    </form>
  )
}
