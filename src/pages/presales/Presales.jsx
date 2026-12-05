import { useEffect, useState } from 'react'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Tag from '../../components/ui/Tag.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import Icon from '../../components/ui/Icon.jsx'
import { FormModal, Field } from '../../components/ui/Modal.jsx'
import { MemberSelect } from '../../components/records/TaskFields.jsx'
import { PRESALES_STAGES } from '../../data/presales.js'
import { memberById, getProject } from '../../data/lookup.js'
import { CURRENT_MEMBER_ID } from '../../data/team.js'
import { useDb } from '../../store/db.js'
import { confirmPresalesOrder, createPresales, movePresales, startBeforeOrder } from '../../store/actions.js'
import { formatShort } from '../../lib/dates.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import './presales.css'

const stageIndex = id => PRESALES_STAGES.findIndex(s => s.id === id)

function PresalesCard({ item, selected }) {
  const project = item.projectId ? getProject(item.projectId) : null
  const confirmed = item.stage === 'order-confirmed'
  const index = stageIndex(item.stage)
  const prev = PRESALES_STAGES[index - 1]
  const next = PRESALES_STAGES[index + 1]

  return (
    <article id={'ps-' + item.id} className={'ps-card' + (selected ? ' is-selected is-flash' : '')} aria-current={selected ? 'true' : undefined}>
      <div className="ps-card__top">
        <span className="mono-faint">{item.id}</span>
        <span className="mono-faint">{formatShort(item.updated)}</span>
      </div>
      <h3 className="ps-card__title">{item.title}</h3>
      <span className="ps-card__client">{item.client}</span>
      <dl className="ps-card__facts">
        <div><dt>Estimate</dt><dd>{item.mandays} md</dd></div>
        <div><dt>Value</dt><dd>{item.value}</dd></div>
      </dl>
      {project ? (
        <a href={`#/projects?id=${project.id}`} className="ps-card__project">
          <Tag tone={confirmed ? 'info' : 'warning'} icon={confirmed ? 'badge-check' : 'hourglass'}>
            {confirmed ? 'DX After Order' : 'Running · Before Order'}
          </Tag>
          <span className="mono-faint">{project.code}</span>
        </a>
      ) : null}
      <div className="ps-card__owner">
        <Avatar name={memberById[item.owner].name} size="sm" />
        <span>{memberById[item.owner].name}</span>
      </div>
      {!confirmed ? (
        <div className="ps-card__actions">
          {prev ? (
            <button type="button" className="icon-btn" aria-label={`Move back to ${prev.label}`} title={`Back to ${prev.label}`} onClick={() => movePresales(item.id, prev.id, prev.label)}>
              <Icon name="arrow-right" />
            </button>
          ) : null}
          {next && next.id !== 'order-confirmed' ? (
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => movePresales(item.id, next.id, next.label)}>
              {next.label}
              <Icon name="arrow-right" />
            </button>
          ) : null}
          {!item.projectId && index >= 1 ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => startBeforeOrder(item.id)} title="Start delivery work before the PO is signed">
              <Icon name="hourglass" />
              Start Before Order
            </button>
          ) : null}
          {index >= 2 ? (
            <button type="button" className="btn btn--primary btn--sm" onClick={() => confirmPresalesOrder(item.id)}>
              <Icon name="badge-check" />
              Confirm order
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}

/**
 * Route "/presales": presales pipeline by stage. Cards move between stages; work started before the PO
 * runs as a DX Before Order project; confirming the order makes it DX After Order.
 */
export default function Presales() {
  const db = useDb()
  const { params } = useHashRoute()
  const selectedId = params.get('id')
  const [creating, setCreating] = useState(false)
  const open = db.presales.filter(p => p.stage !== 'order-confirmed')
  const mandays = open.reduce((sum, p) => sum + p.mandays, 0)

  useEffect(() => {
    if (selectedId) document.getElementById('ps-' + selectedId)?.scrollIntoView({ block: 'center', inline: 'center' })
  }, [selectedId])

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Intake · Presales"
          eyebrowIcon="briefcase-business"
          title="Presales"
          summary={`${open.length} opportunities in pipeline · ${mandays} man-days estimated · ${open.filter(p => p.projectId).length} already running as DX Before Order`}
          actions={
            <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
              <Icon name="plus" />
              New opportunity
            </button>
          }
        />
        <div className="ps-board table-scroll">
          {PRESALES_STAGES.map(stage => {
            const items = db.presales.filter(p => p.stage === stage.id)
            return (
              <section key={stage.id} className="ps-column" aria-label={stage.label}>
                <h2 className="ps-column__title label-mono">
                  {stage.label}
                  <span className="ps-column__count">{items.length}</span>
                </h2>
                {items.map(item => <PresalesCard key={item.id} item={item} selected={item.id === selectedId} />)}
                {items.length === 0 ? <p className="empty">No opportunities</p> : null}
              </section>
            )
          })}
        </div>
        <p className="hint ps-note">
          <Icon name="info" /> When the client confirms the order, the opportunity becomes a <strong>DX After Order</strong> project in Project Management.
        </p>
      </div>

      <FormModal
        open={creating}
        onClose={() => setCreating(false)}
        eyebrow="Presales"
        title="New opportunity"
        submitLabel="Add to Discovery"
        onSubmit={values => {
          const item = createPresales(values)
          setHashParams({ id: item.id })
        }}
      >
        <Field label="Opportunity" wide>
          <input className="input" name="title" required placeholder="e.g. Warehouse mobile scanner" />
        </Field>
        <Field label="Client" wide>
          <input className="input" name="client" required placeholder="Company name" />
        </Field>
        <Field label="Estimate (man-days)">
          <input className="input" name="mandays" type="number" min="1" required defaultValue="30" />
        </Field>
        <Field label="Value">
          <input className="input" name="value" placeholder="e.g. Rp 500 jt" />
        </Field>
        <Field label="Owner" wide>
          <MemberSelect name="owner" defaultValue={CURRENT_MEMBER_ID} />
        </Field>
      </FormModal>
    </main>
  )
}
