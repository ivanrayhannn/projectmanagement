import PageHeader from '../../components/ui/PageHeader.jsx'
import Tag from '../../components/ui/Tag.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import Icon from '../../components/ui/Icon.jsx'
import { PRESALES, PRESALES_STAGES } from '../../data/presales.js'
import { memberById, projectById } from '../../data/lookup.js'
import { formatShort } from '../../lib/dates.js'
import './presales.css'

function PresalesCard({ item }) {
  const project = item.projectId ? projectById[item.projectId] : null
  const confirmed = item.stage === 'order-confirmed'
  return (
    <article className="ps-card">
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
        <a href="#/projects" className="ps-card__project">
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
    </article>
  )
}

/** Route "/presales": presales pipeline by stage. Work started before the PO shows as DX Before Order. */
export default function Presales() {
  const open = PRESALES.filter(p => p.stage !== 'order-confirmed')
  const mandays = open.reduce((sum, p) => sum + p.mandays, 0)
  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Intake · Presales"
          eyebrowIcon="briefcase-business"
          title="Presales"
          summary={`${open.length} opportunities in pipeline · ${mandays} man-days estimated · ${open.filter(p => p.projectId).length} already running as DX Before Order`}
          actions={
            <button type="button" className="btn btn--primary">
              <Icon name="plus" />
              New opportunity
            </button>
          }
        />
        <div className="ps-board table-scroll">
          {PRESALES_STAGES.map(stage => {
            const items = PRESALES.filter(p => p.stage === stage.id)
            return (
              <section key={stage.id} className="ps-column" aria-label={stage.label}>
                <h2 className="ps-column__title label-mono">
                  {stage.label}
                  <span className="ps-column__count">{items.length}</span>
                </h2>
                {items.map(item => <PresalesCard key={item.id} item={item} />)}
                {items.length === 0 ? <p className="empty">No opportunities</p> : null}
              </section>
            )
          })}
        </div>
        <p className="hint ps-note">
          <Icon name="info" /> When the client confirms the order, the opportunity becomes a <strong>DX After Order</strong> project in Project Management.
        </p>
      </div>
    </main>
  )
}
