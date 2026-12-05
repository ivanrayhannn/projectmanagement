import { useState } from 'react'
import Icon from '../ui/Icon.jsx'
import Tag from '../ui/Tag.jsx'
import TargetLink from '../ui/TargetLink.jsx'
import Modal, { Field } from '../ui/Modal.jsx'
import { TargetSelect, NewTaskFields } from './TaskFields.jsx'
import { useDb } from '../../store/db.js'
import { confirmTicketOrder, createTask, updateTicket } from '../../store/actions.js'
import { parseTargetKey } from '../../data/lookup.js'
import { TICKET_STATUS } from '../../data/tickets.js'
import { formatLong } from '../../lib/dates.js'
import { setHashParams } from '../../lib/useHashRoute.js'

export const TICKET_PRIORITY_TONE = { Urgent: 'danger', High: 'warning', Medium: 'info', Low: 'neutral' }

function TicketBody({ ticket }) {
  const [mode, setMode] = useState('view')

  function save(event) {
    event.preventDefault()
    const v = Object.fromEntries(new FormData(event.currentTarget))
    updateTicket(ticket.id, { status: v.status, link: v.link ? parseTargetKey(v.link) : null }, `${ticket.id} updated`)
  }

  function submitTask(event) {
    event.preventDefault()
    const v = Object.fromEntries(new FormData(event.currentTarget))
    const task = createTask({ ...v, target: parseTargetKey(v.target) })
    setHashParams({ ticket: null, task: task.id })
  }

  if (mode === 'task') {
    const initial = {
      title: ticket.subject,
      target: ticket.link && ticket.link.type !== 'presales' ? ticket.link : undefined,
      ticketId: ticket.id,
      priority: ticket.priority,
    }
    return (
      <form className="form" onSubmit={submitTask}>
        <h3 className="label-mono section-label field--wide">Create task from {ticket.id}</h3>
        <NewTaskFields initial={initial} />
        <div className="form__actions">
          <button type="button" className="btn btn--secondary" onClick={() => setMode('view')}>Back</button>
          <button type="submit" className="btn btn--primary">Create task</button>
        </div>
      </form>
    )
  }

  const canConfirm = !ticket.orderConfirmed && (ticket.type === 'Order' || ticket.link?.type === 'presales')
  return (
    <>
      <div className="wrap-row">
        <Tag tone={TICKET_STATUS[ticket.status].tone}>{TICKET_STATUS[ticket.status].label}</Tag>
        <Tag tone={TICKET_PRIORITY_TONE[ticket.priority] ?? 'neutral'}>{ticket.priority}</Tag>
        {ticket.orderConfirmed ? <Tag tone="positive" icon="badge-check">Order confirmed</Tag> : null}
      </div>
      <dl className="detail-list">
        <dt>Company</dt><dd>{ticket.company}</dd>
        <dt>Type</dt><dd>{ticket.type}</dd>
        <dt>Created</dt><dd>{formatLong(ticket.created)}</dd>
        <dt>Routed to</dt><dd>{ticket.link ? <TargetLink target={ticket.link} /> : <span className="hint">Not routed yet</span>}</dd>
        <dt>Task</dt>
        <dd>
          {ticket.taskId ? (
            <button type="button" className="link-chip" onClick={() => setHashParams({ ticket: null, task: ticket.taskId })}>
              <Icon name="link" />
              <span className="mono-faint">{ticket.taskId}</span>
              <span>Open task</span>
            </button>
          ) : <span className="hint">No task yet</span>}
        </dd>
      </dl>

      <div className="action-row">
        {!ticket.taskId ? (
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setMode('task')}>
            <Icon name="plus" />
            Create task
          </button>
        ) : null}
        {canConfirm ? (
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => confirmTicketOrder(ticket.id)}>
            <Icon name="badge-check" />
            Mark order confirmed
          </button>
        ) : null}
      </div>

      <form className="form" onSubmit={save} key={ticket.status + JSON.stringify(ticket.link)}>
        <h3 className="label-mono section-label field--wide">Routing</h3>
        <Field label="Status">
          <select className="input" name="status" defaultValue={ticket.status}>
            {Object.entries(TICKET_STATUS).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
          </select>
        </Field>
        <Field label="Route to">
          <TargetSelect name="link" includePresales allowEmpty defaultValue={ticket.link ? `${ticket.link.type}:${ticket.link.id}` : ''} />
        </Field>
        <p className="form__note">Support tickets charge a maintenance agreement, project work goes to a project, and new interest goes to presales.</p>
        <div className="form__actions">
          <button type="submit" className="btn btn--primary">Save routing</button>
        </div>
      </form>
    </>
  )
}

/** Ticket side panel, opened anywhere with ?ticket=<id>. */
export default function TicketDetail({ ticketId }) {
  const db = useDb()
  const ticket = ticketId ? db.tickets.find(t => t.id === ticketId) : null
  return (
    <Modal side open={Boolean(ticket)} onClose={() => setHashParams({ ticket: null })} eyebrow={ticket ? `Freshdesk · ${ticket.id}` : ''} title={ticket?.subject ?? ''}>
      {ticket ? <TicketBody key={ticket.id} ticket={ticket} /> : null}
    </Modal>
  )
}
