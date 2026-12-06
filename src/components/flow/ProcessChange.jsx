import { useState } from 'react'
import Icon from '../ui/Icon.jsx'
import Tag from '../ui/Tag.jsx'
import Modal from '../ui/Modal.jsx'
import Segmented from '../ui/Segmented.jsx'
import FlowDiagram from './FlowDiagram.jsx'
import { CHANGE_TYPES } from '../../data/changeRequests.js'
import './flow.css'

const FLOW_LABEL = { before: 'Before · AS-IS', after: 'After · TO-BE' }

/** Step description table for one flow (or both, with a Flow column). */
export function StepTable({ steps, showFlow = false, empty = 'No steps described.' }) {
  if (!steps.length) return <p className="hint">{empty}</p>
  return (
    <div className="table-scroll">
      <table className="data-table pc-steps">
        <thead>
          <tr>
            {showFlow ? <th scope="col" className="label-mono">Flow</th> : null}
            <th scope="col" className="label-mono">Step</th>
            <th scope="col" className="label-mono">Process</th>
            <th scope="col" className="label-mono">System · PIC</th>
            <th scope="col" className="label-mono">Description / business rule</th>
            <th scope="col" className="label-mono">Next</th>
            <th scope="col" className="label-mono">Change</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((st, i) => (
            <tr key={i}>
              {showFlow ? <td className="mono-faint">{st.flow === 'before' ? 'Before' : 'After'}</td> : null}
              <td><span className={'pc-step-no' + (/^m/i.test(st.step) ? ' is-master' : '')}>{st.step || '–'}</span></td>
              <td className="pc-steps__process">{st.process}</td>
              <td>
                <span className="pc-steps__sys">{st.system || '—'}</span>
                <span className="mono-faint">{st.pic}</span>
              </td>
              <td className="pc-steps__desc">
                {st.description}
                {st.reference ? <span className="pc-steps__ref"><Icon name="link" />{st.reference}</span> : null}
                {st.remark ? <span className="pc-steps__remark">{st.remark}</span> : null}
              </td>
              <td className="mono-faint">{st.next}</td>
              <td>{st.change ? <Tag tone={CHANGE_TYPES[st.change].tone}>{CHANGE_TYPES[st.change].label}</Tag> : <span className="hint">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function changeCounts(steps) {
  return Object.keys(CHANGE_TYPES).map(k => ({ key: k, count: steps.filter(s => s.change === k).length })).filter(c => c.count)
}

function FlowPanel({ cr, state, fit }) {
  const flow = cr.flows?.[state]
  const steps = (cr.steps ?? []).filter(s => s.flow === state)
  return (
    <div className="pc-panel">
      {flow?.shapes?.length ? (
        <div className={'pc-canvas' + (fit ? '' : ' is-actual')}>
          <FlowDiagram flow={flow} fit={fit} title={`${cr.id} ${FLOW_LABEL[state]} flow`} />
        </div>
      ) : (
        <p className="pc-empty"><Icon name="image" />No {state === 'before' ? 'Before (AS-IS)' : 'After (TO-BE)'} flow yet. Upload the CR Excel with the “Flow {state === 'before' ? 'Before' : 'After'}” sheet drawn.</p>
      )}
      {flow?.source ? <p className="mono-faint">Source: {flow.source}</p> : null}
      <h3 className="label-mono section-label">Step description · {FLOW_LABEL[state]} · {steps.length}</h3>
      <StepTable steps={steps} />
    </div>
  )
}

/** Large viewer: Before / After flows with their steps, and a side-by-side step comparison. */
export function ProcessChangeModal({ open, onClose, cr, initialView = 'after' }) {
  const [view, setView] = useState(initialView)
  const [fit, setFit] = useState(true)
  if (!cr) return null
  const steps = cr.steps ?? []
  const options = [
    { value: 'before', label: 'Before · AS-IS', count: steps.filter(s => s.flow === 'before').length },
    { value: 'after', label: 'After · TO-BE', count: steps.filter(s => s.flow === 'after').length },
    { value: 'compare', label: 'Compare steps' },
  ]
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      eyebrow={`${cr.id} · Process change`}
      title={cr.title}
      actions={view !== 'compare' ? (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setFit(f => !f)} aria-pressed={!fit}>
          <Icon name="maximize-2" />
          {fit ? 'Actual size' : 'Fit to width'}
        </button>
      ) : null}
    >
      <div className="pc-toolbar">
        <Segmented label="Process view" options={options} value={view} onChange={setView} />
        <span className="wrap-row">
          {changeCounts(steps).map(c => <Tag key={c.key} tone={CHANGE_TYPES[c.key].tone}>{c.count} {CHANGE_TYPES[c.key].label.toLowerCase()}</Tag>)}
        </span>
      </div>
      {view === 'compare' ? (
        <div className="pc-compare">
          {['before', 'after'].map(state => (
            <section key={state} className="pc-compare__col" aria-label={FLOW_LABEL[state]}>
              <h3 className="label-mono section-label">{FLOW_LABEL[state]}</h3>
              <ol className="pc-compare__list">
                {steps.filter(s => s.flow === state).map((st, i) => (
                  <li key={i} className={st.change ? 'is-' + st.change : undefined}>
                    <span className={'pc-step-no' + (/^m/i.test(st.step) ? ' is-master' : '')}>{st.step || '–'}</span>
                    <span className="pc-compare__text">
                      <strong>{st.process}</strong>
                      <span className="mono-faint">{[st.system, st.pic].filter(Boolean).join(' · ')}</span>
                    </span>
                    {st.change ? <Tag tone={CHANGE_TYPES[st.change].tone}>{CHANGE_TYPES[st.change].label}</Tag> : null}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      ) : (
        <FlowPanel key={view} cr={cr} state={view} fit={fit} />
      )}
    </Modal>
  )
}

/** Compact block for the CR detail card: flow thumbnails and change counts. */
export function ProcessChangeSummary({ cr, onOpen }) {
  const steps = cr.steps ?? []
  const has = cr.flows?.before || cr.flows?.after || steps.length
  if (!has) return null
  return (
    <div className="pc-summary">
      <div className="pc-thumbs">
        {['before', 'after'].map(state => (
          <button key={state} type="button" className="pc-thumb" onClick={() => onOpen(state)} aria-label={`Open ${FLOW_LABEL[state]} flow`}>
            <span className="label-mono">{FLOW_LABEL[state]}</span>
            {cr.flows?.[state]?.shapes?.length ? (
              <span className="pc-thumb__img"><FlowDiagram flow={cr.flows[state]} title="" /></span>
            ) : (
              <span className="pc-thumb__empty hint">No flow yet</span>
            )}
          </button>
        ))}
      </div>
      <div className="wrap-row">
        <span className="hint">{steps.length} steps described</span>
        {changeCounts(steps).map(c => <Tag key={c.key} tone={CHANGE_TYPES[c.key].tone}>{c.count} {CHANGE_TYPES[c.key].label.toLowerCase()}</Tag>)}
      </div>
    </div>
  )
}
