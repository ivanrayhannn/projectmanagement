import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { FormModal, Field } from '../../components/ui/Modal.jsx'
import FlowDiagram from '../../components/flow/FlowDiagram.jsx'
import { getDb, toast } from '../../store/db.js'
import { saveCrWorkbook } from '../../store/actions.js'

/** Download the CR template: the worked example, or pre-filled with one CR. */
// The Excel code (zip, XML) loads on first use, so it stays out of the main bundle.
const loadWorkbook = () => Promise.all([import('../../lib/crWorkbook.js'), import('../../lib/xlsx/write.js')])

export async function downloadCrTemplate(cr = null) {
  const [{ buildCrWorkbook }, { downloadBytes }] = await loadWorkbook()
  const bytes = buildCrWorkbook({ cr, projects: getDb().projects })
  downloadBytes(cr ? `${cr.id}-process-change.xlsx` : 'DXHub-CR-template.xlsx', bytes)
  toast(cr ? `${cr.id} downloaded as Excel` : 'CR template downloaded', 'info')
}

/** Read a chosen .xlsx and parse it as a CR workbook. Returns a hook: { parsed, choose, clear, inputProps }. */
export function useCrUpload() {
  const [parsed, setParsed] = useState(null)
  async function read(file, targetId = null) {
    if (!file) return
    try {
      const [{ parseCrWorkbook }] = await loadWorkbook()
      const result = parseCrWorkbook(await file.arrayBuffer(), file.name)
      setParsed({ ...result, targetId, uploadId: Date.now() })
    } catch (error) {
      toast(error.message || 'This file could not be read', 'warning')
    }
  }
  return { parsed, read, clear: () => setParsed(null) }
}

/** Hidden file input wrapped in a button-styled label. */
export function UploadButton({ onFile, className = 'btn btn--secondary', children }) {
  return (
    <label className={className} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.querySelector('input').click() } }}>
      <Icon name="upload" />
      {children}
      <input
        type="file"
        className="sr-only"
        tabIndex={-1}
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          onFile(file)
        }}
      />
    </label>
  )
}

function Fields({ info, cr, projects }) {
  const pick = (key, fallback) => (info[key] !== undefined && info[key] !== '' ? info[key] : fallback ?? '')
  const projectByCode = projects.find(p => p.code.toLowerCase() === String(info.project ?? '').toLowerCase() || p.name.toLowerCase() === String(info.project ?? '').toLowerCase())
  const billable = info.billable ? (/^(y|yes|ya|true|billable)/i.test(info.billable) ? 'yes' : 'no') : cr ? (cr.billable ? 'yes' : 'no') : 'yes'
  const details = cr?.details ?? {}
  return (
    <>
      <Field label="Change title" wide>
        <input className="input" name="title" required defaultValue={pick('title', cr?.title)} />
      </Field>
      <Field label="Project" wide hint={info.project && !projectByCode ? `“${info.project}” in the file is not a known project code: choose one.` : undefined}>
        <select className="input" name="projectId" required defaultValue={projectByCode?.id ?? cr?.projectId ?? ''}>
          <option value="" disabled>Choose a project</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
        </select>
      </Field>
      <Field label="Requested by" wide>
        <input className="input" name="requestedBy" required defaultValue={pick('requestedBy', cr?.requestedBy)} />
      </Field>
      <Field label="Impact (man-days)">
        <input className="input" name="impact" type="number" min="0" step="0.5" required defaultValue={pick('impact', cr?.impact)} />
      </Field>
      <Field label="Billing">
        <select className="input" name="billable" defaultValue={billable}>
          <option value="yes">Billable</option>
          <option value="no">Non-billable</option>
        </select>
      </Field>
      <Field label="Background / reason" wide>
        <textarea className="input" name="reason" required defaultValue={pick('reason', cr?.reason)} />
      </Field>
      <details className="pc-more">
        <summary>More fields from the file: objective, scope, systems, go-live, risks</summary>
        <div className="form">
          <Field label="Objective / benefit" wide><textarea className="input" name="objective" defaultValue={pick('objective', details.objective)} /></Field>
          <Field label="Scope of change" wide><textarea className="input" name="scope" defaultValue={pick('scope', details.scope)} /></Field>
          <Field label="Out of scope" wide><input className="input" name="outOfScope" defaultValue={pick('outOfScope', details.outOfScope)} /></Field>
          <Field label="Impacted systems"><input className="input" name="systems" defaultValue={pick('systems', details.systems)} /></Field>
          <Field label="Target go-live"><input className="input" type="date" name="goLive" defaultValue={pick('goLive', details.goLive)} /></Field>
          <Field label="Risks / dependencies" wide><textarea className="input" name="risks" defaultValue={pick('risks', details.risks)} /></Field>
          <input type="hidden" name="date" value={info.date || ''} />
        </div>
      </details>
    </>
  )
}

/** Preview of an uploaded CR workbook: flows, steps, warnings, then the CR fields to confirm. */
export function CrUploadModal({ parsed, db, onClose, onSaved }) {
  const matched = parsed ? db.changeRequests.find(cr => cr.id === (parsed.targetId ?? String(parsed.info.crId ?? '').toUpperCase())) : null
  const [target, setTarget] = useState(matched?.id ?? '')
  if (!parsed) return null
  const targetCr = db.changeRequests.find(cr => cr.id === target) ?? null
  const before = parsed.steps.filter(s => s.flow === 'before').length
  const after = parsed.steps.filter(s => s.flow === 'after').length

  return (
    <FormModal
      open
      wide
      onClose={onClose}
      eyebrow={`Upload · ${parsed.fileName}`}
      title="Check the change request before saving"
      submitLabel={targetCr ? `Update ${targetCr.id}` : 'Create change request'}
      onSubmit={values => {
        const cr = saveCrWorkbook(targetCr?.id ?? null, values, parsed)
        onSaved?.(cr)
      }}
    >
      <div className="pc-upload field--wide">
        {parsed.warnings.length ? (
          <ul className="pc-warnings">
            {parsed.warnings.map(w => <li key={w}>{w}</li>)}
          </ul>
        ) : null}
        <div className="pc-thumbs">
          {['before', 'after'].map(state => (
            <div key={state} className="pc-thumb" aria-label={`${state} flow preview`}>
              <span className="label-mono">{state === 'before' ? 'Before · AS-IS' : 'After · TO-BE'} {parsed.flows[state] ? `· ${parsed.flows[state].shapes.length} shapes` : ''}</span>
              {parsed.flows[state] ? (
                <span className="pc-thumb__img pc-thumb__img--lg"><FlowDiagram flow={parsed.flows[state]} title={`${state} flow from the file`} /></span>
              ) : (
                <span className="pc-thumb__empty hint">{targetCr?.flows?.[state] ? 'Not in file: current flow is kept' : 'Not in file'}</span>
              )}
            </div>
          ))}
        </div>
        <p className="wrap-row">
          <Tag tone="info" icon="list-checks">{before} Before steps</Tag>
          <Tag tone="info" icon="list-checks">{after} After steps</Tag>
          {parsed.info.crId ? <span className="hint">CR ID in file: {parsed.info.crId}</span> : null}
        </p>
      </div>
      <Field label="Save as" wide hint={matched ? `The file belongs to ${matched.id}.` : 'Pick an existing CR to replace its flows and steps.'}>
        <select className="input" value={target} onChange={e => setTarget(e.target.value)}>
          <option value="">New change request (draft)</option>
          {db.changeRequests.map(cr => <option key={cr.id} value={cr.id}>Update {cr.id} · {cr.title}</option>)}
        </select>
      </Field>
      <Fields key={target} info={parsed.info} cr={targetCr} projects={db.projects} />
    </FormModal>
  )
}
