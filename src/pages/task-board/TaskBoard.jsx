import { useState } from 'react'
import PageHeader from '../../components/ui/PageHeader.jsx'
import TaskCard from '../../components/ui/TaskCard.jsx'
import { TASKS, TASK_STATUSES } from '../../data/tasks.js'
import { TEAM } from '../../data/team.js'
import { describeTarget } from '../../data/lookup.js'
import './task-board.css'

/** Route "/board": shared ticket & task board (Open → On Progress → Pending → Done), filterable by person and project/MA. */
export default function TaskBoard() {
  const [assignee, setAssignee] = useState('all')
  const [target, setTarget] = useState('all')

  const targets = [...new Map(TASKS.map(t => [`${t.target.type}:${t.target.id}`, describeTarget(t.target)])).entries()]
  const tasks = TASKS.filter(t => (assignee === 'all' || t.assignee === assignee) && (target === 'all' || `${t.target.type}:${t.target.id}` === target))
  const fromTickets = TASKS.filter(t => t.ticketId).length

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Delivery · Ticket & Task Management"
          eyebrowIcon="columns-3"
          title="Ticket & Task Board"
          summary={`${TASKS.length} tasks across projects and maintenance agreements · ${fromTickets} created from Freshdesk tickets`}
          actions={
            <div className="tb-filters">
              <label>
                <span className="sr-only">Assignee</span>
                <select className="select-field" value={assignee} onChange={e => setAssignee(e.target.value)}>
                  <option value="all">Everyone</option>
                  {TEAM.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </label>
              <label>
                <span className="sr-only">Project or MA</span>
                <select className="select-field" value={target} onChange={e => setTarget(e.target.value)}>
                  <option value="all">All projects & MAs</option>
                  {targets.map(([key, info]) => <option key={key} value={key}>{info.code} · {info.label}</option>)}
                </select>
              </label>
            </div>
          }
        />

        <div className="tb-board table-scroll">
          {TASK_STATUSES.map(status => {
            const items = tasks.filter(t => t.status === status.id)
            const hours = items.reduce((sum, t) => sum + t.estimate, 0)
            return (
              <section key={status.id} className={'tb-column tone-' + status.tone} aria-label={status.label}>
                <h2 className="tb-column__title label-mono">
                  <span>{status.label}</span>
                  <span className="tb-column__meta">{items.length} · {hours} h</span>
                </h2>
                {items.map(task => <TaskCard key={task.id} task={task} />)}
                {items.length === 0 ? <p className="empty">Nothing here</p> : null}
              </section>
            )
          })}
        </div>
      </div>
    </main>
  )
}
