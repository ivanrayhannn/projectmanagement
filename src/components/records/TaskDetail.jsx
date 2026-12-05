import { useState } from 'react'
import Icon from '../ui/Icon.jsx'
import Tag from '../ui/Tag.jsx'
import TargetLink from '../ui/TargetLink.jsx'
import Modal, { Field } from '../ui/Modal.jsx'
import { PRIORITY_TONE } from '../ui/TaskCard.jsx'
import { MemberSelect, PRIORITIES, TargetSelect } from './TaskFields.jsx'
import LogWorkFields from './LogWorkFields.jsx'
import { useDb } from '../../store/db.js'
import { logWork, updateTask } from '../../store/actions.js'
import { memberById, parseTargetKey } from '../../data/lookup.js'
import { TASK_STATUSES } from '../../data/tasks.js'
import { WORKLOG_STATUS } from '../../data/worklogs.js'
import { formatShort } from '../../lib/dates.js'
import { setHashParams } from '../../lib/useHashRoute.js'

function TaskEditor({ task, onLogged }) {
  const [status, setStatus] = useState(task.status)
  const [mode, setMode] = useState('edit')
  const db = useDb()
  const logs = db.worklogs.filter(w => w.taskId === task.id)
  const logged = logs.reduce((sum, w) => sum + w.hours, 0)

  function save(event) {
    event.preventDefault()
    const v = Object.fromEntries(new FormData(event.currentTarget))
    updateTask(task.id, {
      title: v.title,
      status: v.status,
      assignee: v.assignee,
      priority: v.priority,
      estimate: Number(v.estimate),
      due: v.due,
      target: parseTargetKey(v.target),
      blocker: v.status === 'pending' ? v.blocker : undefined,
    }, `${task.id} saved`)
  }

  function submitLog(event) {
    event.preventDefault()
    logWork(Object.fromEntries(new FormData(event.currentTarget)))
    setMode('edit')
    onLogged?.()
  }

  return (
    <>
      <div className="wrap-row">
        <Tag tone={TASK_STATUSES.find(s => s.id === task.status).tone}>{TASK_STATUSES.find(s => s.id === task.status).label}</Tag>
        <Tag tone={PRIORITY_TONE[task.priority]}>{task.priority}</Tag>
        <TargetLink target={task.target} />
      </div>

      <div className="record-block">
        <span className="label-mono section-label">Quick status</span>
        <div className="action-row">
          {TASK_STATUSES.filter(s => s.id !== task.status && s.id !== 'pending').map(s => (
            <button key={s.id} type="button" className="btn btn--secondary btn--sm" onClick={() => updateTask(task.id, { status: s.id }, `${task.id} → ${s.label}`)}>
              <Icon name={s.id === 'done' ? 'circle-check' : 'arrow-right'} />
              {s.label}
            </button>
          ))}
          {task.ticketId ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setHashParams({ task: null, ticket: task.ticketId })}>
              <Icon name="ticket" />
              Ticket {task.ticketId}
            </button>
          ) : null}
        </div>
      </div>

      {mode === 'log' ? (
        <form className="form" onSubmit={submitLog}>
          <h3 className="label-mono section-label field--wide">Log work on {task.id}</h3>
          <LogWorkFields taskId={task.id} member={task.assignee} />
          <div className="form__actions">
            <button type="button" className="btn btn--secondary" onClick={() => setMode('edit')}>Cancel</button>
            <button type="submit" className="btn btn--primary">Log hours</button>
          </div>
        </form>
      ) : (
        <form className="form" onSubmit={save}>
          <Field label="Title" wide>
            <input className="input" name="title" required defaultValue={task.title} />
          </Field>
          <Field label="Status">
            <select className="input" name="status" value={status} onChange={e => setStatus(e.target.value)}>
              {TASK_STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Priority">
            <select className="input" name="priority" defaultValue={task.priority}>
              {PRIORITIES.map(p => <option key={p}>{p}</option>)}
            </select>
          </Field>
          {status === 'pending' ? (
            <Field label="Blocker" wide hint="Pending tasks must say what they are waiting for">
              <input className="input" name="blocker" required defaultValue={task.blocker} placeholder="e.g. Waiting for client data" />
            </Field>
          ) : null}
          <Field label="Assignee">
            <MemberSelect defaultValue={task.assignee} />
          </Field>
          <Field label="Due date">
            <input className="input" type="date" name="due" required defaultValue={task.due} />
          </Field>
          <Field label="Estimate (hours)">
            <input className="input" type="number" name="estimate" min="0.5" step="0.5" required defaultValue={task.estimate} />
          </Field>
          <Field label="Charged to">
            <TargetSelect defaultValue={`${task.target.type}:${task.target.id}`} />
          </Field>
          <div className="form__actions">
            <button type="button" className="btn btn--secondary" onClick={() => setMode('log')}>
              <Icon name="clock" />
              Log work
            </button>
            <button type="submit" className="btn btn--primary">Save changes</button>
          </div>
        </form>
      )}

      <div className="record-block">
        <span className="label-mono section-label">Work history · {logged} h of {task.estimate} h estimate</span>
        {logs.length === 0 ? <p className="hint">No hours logged yet.</p> : (
          <ul className="record-list">
            {logs.map(w => (
              <li key={w.id}>
                <span>
                  <span className="mono-faint">{formatShort(w.date)} · {memberById[w.member].name.split(' ')[0]}</span>
                  <br />
                  {w.activity}
                </span>
                <span className="wrap-row">
                  <span className="mono">{w.hours} h</span>
                  <Tag tone={WORKLOG_STATUS[w.status].tone}>{WORKLOG_STATUS[w.status].label}</Tag>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

/** Task side panel, opened anywhere with ?task=<id> in the URL (board, assignments, MA, tickets…). */
export default function TaskDetail({ taskId }) {
  const db = useDb()
  const task = taskId ? db.tasks.find(t => t.id === taskId) : null
  const [version, setVersion] = useState(0)
  return (
    <Modal side open={Boolean(task)} onClose={() => setHashParams({ task: null })} eyebrow={task ? `${task.id} · ${memberById[task.assignee].name}` : ''} title={task?.title ?? ''}>
      {task ? <TaskEditor key={task.id + ':' + task.status + ':' + version} task={task} onLogged={() => setVersion(v => v + 1)} /> : null}
    </Modal>
  )
}
