import { useState } from 'react'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import TaskCard from '../../components/ui/TaskCard.jsx'
import { usageTone } from '../../components/ui/UsageMeter.jsx'
import { TEAM, CURRENT_MEMBER_ID } from '../../data/team.js'
import { TASKS, TASK_STATUSES } from '../../data/tasks.js'
import { WORKLOGS } from '../../data/worklogs.js'
import './assignments.css'

function memberLoad(member) {
  const open = TASKS.filter(t => t.assignee === member.id && t.status !== 'done')
  const planned = open.reduce((sum, t) => sum + t.estimate, 0)
  const logged = WORKLOGS.filter(w => w.member === member.id).reduce((sum, w) => sum + w.hours, 0)
  return { open: open.length, planned, logged, pct: Math.round((planned / member.capacity) * 100) }
}

/** Route "/assignments": team workload and per-person task list ("My tasks" for the signed-in user). */
export default function Assignments() {
  const [selectedId, setSelectedId] = useState(CURRENT_MEMBER_ID)
  const [showDone, setShowDone] = useState('open')
  const selected = TEAM.find(m => m.id === selectedId)
  const isMe = selected.id === CURRENT_MEMBER_ID
  const tasks = TASKS.filter(t => t.assignee === selected.id && (showDone === 'all' || t.status !== 'done'))

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Delivery · Assignment"
          eyebrowIcon="users-round"
          title="Assignment & My Tasks"
          summary="Who is working on what this week. Planned hours come from open task estimates; logged hours from Work History."
        />

        <section aria-label="Team workload" className="as-team">
          {TEAM.map(member => {
            const load = memberLoad(member)
            return (
              <button
                key={member.id}
                type="button"
                className="as-member"
                aria-pressed={member.id === selectedId}
                onClick={() => setSelectedId(member.id)}
              >
                <span className="as-member__id">
                  <Avatar name={member.name} />
                  <span className="as-member__text">
                    <strong>{member.name}{member.id === CURRENT_MEMBER_ID ? ' (you)' : ''}</strong>
                    <span className="hint">{member.role} · {member.group}</span>
                  </span>
                </span>
                <span className="as-member__load">
                  <span className="as-member__nums">
                    <span>{load.planned} / {member.capacity} h planned</span>
                    <span style={{ color: usageTone(load.pct) }}>{load.pct}%</span>
                  </span>
                  <ProgressBar value={load.pct} tone={usageTone(load.pct)} />
                </span>
                <span className="mono-faint">{load.open} open tasks · {load.logged} h logged this week</span>
              </button>
            )
          })}
        </section>

        <section className="card as-tasks" aria-labelledby="as-tasks-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="as-tasks-title" className="card-title">{isMe ? 'My tasks' : `${selected.name.split(' ')[0]}'s tasks`}</h2>
              <span className="hint">{selected.group} · grouped by status</span>
            </div>
            <Segmented
              label="Task filter"
              options={[{ value: 'open', label: 'Open work' }, { value: 'all', label: 'Include done' }]}
              value={showDone}
              onChange={setShowDone}
            />
          </div>
          <div className="as-groups">
            {TASK_STATUSES.filter(s => showDone === 'all' || s.id !== 'done').map(status => {
              const items = tasks.filter(t => t.status === status.id)
              return (
                <div key={status.id} className={'as-group tone-' + status.tone}>
                  <h3 className="as-group__title label-mono">{status.label} · {items.length}</h3>
                  {items.map(task => <TaskCard key={task.id} task={task} showAssignee={false} />)}
                  {items.length === 0 ? <p className="hint">None</p> : null}
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </main>
  )
}
