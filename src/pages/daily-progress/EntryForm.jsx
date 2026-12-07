import { useState } from 'react'
import Modal from '../../components/ui/Modal.jsx'
import { DAILY_TASKS } from '../../data/dailyProgress.js'
import { SCHEDULE_PHASES } from '../../data/schedule.js'
import { memberById } from '../../data/lookup.js'
import { formatShort, toDate } from '../../lib/dates.js'
import { ACTIVITY_MAX, BLOCKER_MAX, editableUntil, entryErrors, lastOnTask, openDays } from '../../lib/dailyProgress.js'
import { saveDailyEntry } from '../../store/actions.js'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const FIELDS = { date: 'day', taskId: 'task', hours: 'hours', progress: 'progress', activity: 'what you did', blocker: 'blocker' }

/**
 * Side panel to log a day's work on one task (PRD Module 5): hours, the task's progress after it,
 * what was done and any blocker. `entry` edits an entry that is still open (H+1); without it a new
 * entry is made for `member` on `date`.
 */
export default function EntryForm({ open, onClose, project, member, entry, date, entries, today, labels }) {
  return (
    <Modal side open={open} onClose={onClose} eyebrow={`${project.code} · Daily Progress`} title={entry ? `Edit ${entry.id}` : 'Log progress'}>
      {open ? <EntryFields project={project} member={member} entry={entry} date={date} entries={entries} today={today} labels={labels} onDone={onClose} /> : null}
    </Modal>
  )
}

function EntryFields({ project, member, entry, date, entries, today, labels, onDone }) {
  const days = openDays(today)
  const [draft, setDraft] = useState(() => ({
    id: entry?.id,
    member: entry?.member ?? member,
    date: entry?.date ?? (days.includes(date) ? date : today),
    taskId: entry?.taskId ?? '',
    hours: entry ? String(entry.hours) : '',
    progress: entry ? String(entry.progress) : '',
    activity: entry?.activity ?? '',
    blocker: entry?.blocker ?? '',
  }))
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)
  const send = useSend(entry ? `entry:${entry.id}` : `entry:new:${member}`)

  const change = (field, value) => {
    const next = { ...draft, [field]: value }
    // A new task starts from its last logged progress.
    if (field === 'taskId' && !entry && draft.progress === '') {
      const last = lastOnTask(entries, value, next.date)
      if (last) next.progress = String(last.progress)
    }
    setDraft(next)
    if (tried) setErrors(entryErrors(next, entries, today))
  }

  const submit = event => {
    event.preventDefault()
    const found = entryErrors(draft, entries, today)
    setTried(true)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    send.run(() => saveDailyEntry({ ...draft, projectId: project.id }) && onDone())
  }

  const last = draft.taskId ? lastOnTask(entries, draft.taskId, draft.date, draft.id) : null
  const dayHours = entries.filter(e => e.id !== draft.id && e.member === draft.member && e.date === draft.date).reduce((s, e) => s + e.hours, 0)
  const person = memberById[draft.member]
  const field = (name, label, control, note) => (
    <label className={'field' + (['activity', 'blocker'].includes(name) ? ' field--wide' : '') + (errors[name] ? ' field--invalid' : '')}>
      <span className="field__label">{label}</span>
      {control}
      <span id={`dp-note-${name}`} className={errors[name] ? 'field__error' : 'hint'}>{errors[name] ?? note}</span>
    </label>
  )
  const props = name => ({
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': `dp-note-${name}`,
  })

  return (
    <form className="form dp-form" onSubmit={submit} noValidate>
      <p className="form__note">
        {person?.name ?? draft.member}, {project.name}. An entry can be changed until the next work day; after that a change needs PM approval.
      </p>

      {field('date', 'Day', (
        <select className="input" value={draft.date} onChange={e => change('date', e.target.value)} {...props('date')} disabled={Boolean(entry)}>
          {(entry ? [entry.date] : days).map(d => (
            <option key={d} value={d}>{WEEKDAYS[toDate(d).getUTCDay()]} {formatShort(d)}{d === today ? ' (today)' : ''}</option>
          ))}
        </select>
      ), entry ? `Open until ${formatShort(editableUntil(entry.date))}` : dayHours ? `${dayHours} h already logged that day` : 'Today or the work day before')}

      {field('taskId', 'Task', (
        <select className="input" value={draft.taskId} onChange={e => change('taskId', e.target.value)} {...props('taskId')}>
          <option value="">Choose a task</option>
          {SCHEDULE_PHASES.filter(phase => DAILY_TASKS.some(t => t.phase === phase)).map(phase => (
            <optgroup key={phase} label={labels[phase]}>
              {DAILY_TASKS.filter(t => t.phase === phase).map(t => <option key={t.id} value={t.id}>{t.id} · {t.title}</option>)}
            </optgroup>
          ))}
        </select>
      ), last ? `Last logged ${last.progress}% on ${formatShort(last.date)}` : 'Tasks of this project')}

      {field('hours', 'Hours', (
        <input className="input" type="number" inputMode="decimal" min="0.25" max="24" step="0.25" value={draft.hours} onChange={e => change('hours', e.target.value)} {...props('hours')} />
      ), 'Quarter hours, like 1.5')}

      {field('progress', 'Progress after this work (%)', (
        <input className="input" type="number" inputMode="numeric" min="0" max="100" step="1" value={draft.progress} onChange={e => change('progress', e.target.value)} {...props('progress')} />
      ), last && draft.progress !== '' && Number(draft.progress) < last.progress ? `Lower than the ${last.progress}% logged before; say why in the activity.` : '0 to 100')}

      {field('activity', 'What you did', (
        <textarea className="input" rows={3} maxLength={ACTIVITY_MAX + 50} value={draft.activity} onChange={e => change('activity', e.target.value)} {...props('activity')} />
      ), `${draft.activity.trim().length} of ${ACTIVITY_MAX} characters`)}

      {field('blocker', 'Blocker (optional)', (
        <textarea className="input" rows={2} maxLength={BLOCKER_MAX + 50} value={draft.blocker} onChange={e => change('blocker', e.target.value)} {...props('blocker')} />
      ), 'What stops you, and who can unblock it. The PM sees blockers in the weekly report.')}

      <SendError send={send} />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
        <SendButton send={send} label={entry ? 'Save changes' : 'Log progress'} />
      </div>
      <span className="sr-only" role="status">{tried && Object.keys(errors).length ? `${Object.keys(errors).length} ${Object.keys(errors).length === 1 ? 'field needs' : 'fields need'} a fix: ${Object.keys(FIELDS).filter(f => errors[f]).map(f => FIELDS[f]).join(', ')}.` : ''}</span>
    </form>
  )
}
