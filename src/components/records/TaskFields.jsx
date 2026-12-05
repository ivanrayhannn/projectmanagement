import { Field } from '../ui/Modal.jsx'
import { TEAM } from '../../data/team.js'
import { TASK_STATUSES } from '../../data/tasks.js'
import { targetKey, targetOptions } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { TODAY } from '../../lib/dates.js'

export const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low']

/** Select of every project and MA, grouped. value/defaultValue is a key like "project:crm". */
export function TargetSelect({ name = 'target', defaultValue, includePresales = false, allowEmpty = false, emptyLabel = 'Not routed yet' }) {
  const db = useDb()
  const options = targetOptions(db, { includePresales })
  const groups = [...new Set(options.map(o => o.group))]
  return (
    <select className="input" name={name} defaultValue={defaultValue ?? (allowEmpty ? '' : options[0]?.value)} required={!allowEmpty}>
      {allowEmpty ? <option value="">{emptyLabel}</option> : null}
      {groups.map(group => (
        <optgroup key={group} label={group}>
          {options.filter(o => o.group === group).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

export function MemberSelect({ name = 'assignee', defaultValue }) {
  return (
    <select className="input" name={name} defaultValue={defaultValue ?? TEAM[1].id} required>
      {TEAM.map(m => <option key={m.id} value={m.id}>{m.name} · {m.role}</option>)}
    </select>
  )
}

/** Fields for a new task. initial may carry title, target ({type,id}), assignee, ticketId. */
export function NewTaskFields({ initial = {} }) {
  return (
    <>
      <Field label="Task title" wide>
        <input className="input" name="title" required defaultValue={initial.title} placeholder="What needs to be done" />
      </Field>
      <Field label="Charged to" wide hint="Every task is charged to a project or a maintenance agreement">
        <TargetSelect defaultValue={initial.target ? targetKey(initial.target) : undefined} />
      </Field>
      <Field label="Assignee">
        <MemberSelect defaultValue={initial.assignee} />
      </Field>
      <Field label="Priority">
        <select className="input" name="priority" defaultValue={initial.priority ?? 'Medium'}>
          {PRIORITIES.map(p => <option key={p}>{p}</option>)}
        </select>
      </Field>
      <Field label="Estimate (hours)">
        <input className="input" name="estimate" type="number" min="0.5" step="0.5" required defaultValue={initial.estimate ?? 4} />
      </Field>
      <Field label="Due date">
        <input className="input" name="due" type="date" required defaultValue={initial.due ?? TODAY} />
      </Field>
      <Field label="Status">
        <select className="input" name="status" defaultValue="open">
          {TASK_STATUSES.filter(s => s.id !== 'pending').map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      {initial.ticketId ? (
        <>
          <input type="hidden" name="ticketId" value={initial.ticketId} />
          <p className="form__note">Linked to Freshdesk ticket {initial.ticketId}. Finishing the task marks the ticket resolved.</p>
        </>
      ) : null}
    </>
  )
}
