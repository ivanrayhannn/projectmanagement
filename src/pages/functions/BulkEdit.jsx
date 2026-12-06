import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal, { Field } from '../../components/ui/Modal.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { COMPLEXITIES, FUNCTION_STATUS, FUNCTION_TYPES } from '../../data/functions.js'
import { TEAM } from '../../data/team.js'
import { validateBulkEdit } from '../../lib/functionRules.js'
import { progressImpact } from '../../lib/functionTree.js'
import { memberById } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { bulkUpdateFunctions } from '../../store/actions.js'

const KEEP = 'Keep current'
const EMPTY = { pic: '', type: '', complexity: '', status: '', progress: '' }

// How a field reads in the change summary.
const FIELD_LABEL = { pic: 'PIC', type: 'Type', complexity: 'Complexity', status: 'Status', progress: 'Progress' }
function show(key, value) {
  if (key === 'pic') return memberById[value]?.name ?? value
  if (key === 'status') return FUNCTION_STATUS[value]?.label ?? value
  if (key === 'progress') return `${value}%`
  return value
}

// Step 1: choose the values. Values live in the parent, so “Back to edit” keeps them.
function Form({ values, setValues, targets, parentIds, result, onCancel, onReview }) {
  const [tried, setTried] = useState(false)
  const parents = targets.filter(f => parentIds.has(f.id)).length
  const leaves = targets.length - parents
  const touched = Object.values(values).some(Boolean)
  const set = key => event => setValues(v => ({ ...v, [key]: event.target.value }))

  function submit(event) {
    event.preventDefault()
    setTried(true)
    if (result.errors || !result.changed) return
    onReview()
  }

  const failing = result.rows.filter(r => r.errors.length)
  return (
    <form className="form fd-form be-form" onSubmit={submit} noValidate>
      <p className="form__note hint">
        Fields left on “{KEEP}” stay as they are on each function. The same rules as a single edit apply to every row.
      </p>
      <Field label="PIC">
        <select className="input" name="pic" value={values.pic} onChange={set('pic')}>
          <option value="">{KEEP}</option>
          {TEAM.map(m => <option key={m.id} value={m.id}>{m.name} · {m.role}</option>)}
        </select>
      </Field>
      <Field label="Type">
        <select className="input" name="type" value={values.type} onChange={set('type')}>
          <option value="">{KEEP}</option>
          {FUNCTION_TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
      </Field>
      <Field label="Complexity">
        <select className="input" name="complexity" value={values.complexity} onChange={set('complexity')}>
          <option value="">{KEEP}</option>
          {COMPLEXITIES.map(c => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="Status" hint={leaves ? 'Done sets 100%, Not started sets 0% unless you enter a progress' : 'Only for rows without sub-functions'}>
        <select className="input" name="status" value={values.status} onChange={set('status')} disabled={!leaves}>
          <option value="">{KEEP}</option>
          {Object.entries(FUNCTION_STATUS).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
        </select>
      </Field>
      <Field label="Progress (%)" hint="Whole number 0–100">
        <input
          className="input"
          name="progress"
          type="number"
          inputMode="numeric"
          step="1"
          min="0"
          max="100"
          placeholder={KEEP}
          value={values.progress}
          onChange={set('progress')}
          disabled={!leaves}
        />
      </Field>

      {parents ? (
        <p className="form__note hint be-note">
          <Icon name="info" />
          <span>{parents} of the selected {parents === 1 ? 'has' : 'have'} sub-functions: {parents === 1 ? 'its' : 'their'} status and progress stay rolled up.</span>
        </p>
      ) : null}

      {tried && failing.length ? (
        <div className="form__note be-errors" role="alert">
          <p className="field__error">
            {failing.length === 1 ? '1 function can’t' : `${failing.length} functions can’t`} take these values. Nothing was saved yet.
          </p>
          <ul>
            {failing.map(r => (
              <li key={r.fn.id}>
                <span className="mono">{r.fn.code}</span> {r.fn.name}: {r.errors.join(' ')}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="form__note be-preview" aria-live="polite">
        {!touched ? 'Choose at least one value to change.'
          : result.errors ? `${result.errors} of ${targets.length} functions can’t take these values${result.changed ? `; the other ${result.changed} could be updated` : ''}. Change the values, or the selection, to save.`
          : result.changed ? `Will update ${result.changed} of ${targets.length} functions${result.skipped ? ` · ${result.skipped} already match` : ''}.`
            : 'The selected functions already have these values.'}
      </p>

      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={!touched || (!result.changed && !result.errors)}>
          Review changes
          <Icon name="arrow-right" />
        </button>
      </div>
    </form>
  )
}

// Step 2: what will change, per function and on the rolled-up figures, before anything is saved.
function Review({ project, values, result, impact, onBack, onConfirm }) {
  const heading = useRef(null)
  useEffect(() => heading.current?.focus(), [])
  const changed = result.rows.filter(r => r.changed)
  const skipped = result.rows.filter(r => !r.changed)
  const set = Object.entries(values).filter(([, v]) => v)
  // Progress the status implied (Done → 100, Not started → 0) is named so it is not a surprise.
  const implied = !values.progress && (values.status === 'done' || values.status === 'not-started')
    && changed.some(r => 'progress' in r.patch)
  const n = changed.length
  return (
    <div className="be-review">
      <h3 ref={heading} tabIndex={-1} className="be-review__title">
        Review {n} {n === 1 ? 'change' : 'changes'} before saving
      </h3>
      <div className="fi-counts be-counts">
        <div className="fi-count tone-info"><strong>{n}</strong><span>Will update</span></div>
        <div className="fi-count tone-neutral"><strong>{skipped.length}</strong><span>Already match</span></div>
        <div className="fi-count tone-accent">
          <strong>{impact.project.after}%</strong>
          <span>{project.code} progress · {impact.project.after === impact.project.before ? 'unchanged' : `was ${impact.project.before}%`}</span>
        </div>
      </div>

      <p className="be-set">
        <span className="label-mono">Set on each</span>
        {set.map(([key, value]) => (
          <Tag key={key} tone="accent">{FIELD_LABEL[key]}: {show(key, value)}</Tag>
        ))}
        {implied ? <Tag tone="neutral">Progress: {values.status === 'done' ? '100%' : '0%'} (from status)</Tag> : null}
      </p>

      <div className="table-scroll be-table-scroll">
        <table className="data-table be-table">
          <caption className="sr-only">Changes per function</caption>
          <thead>
            <tr>
              <th scope="col" className="label-mono be-table__fn">Function</th>
              <th scope="col" className="label-mono">Change</th>
            </tr>
          </thead>
          <tbody>
            {changed.map(r => (
              <tr key={r.fn.id}>
                <td>
                  <span className="fi-fn">
                    <span>{r.fn.name}</span>
                    <span className="mono-faint">{r.fn.code}</span>
                  </span>
                </td>
                <td>
                  <ul className="be-diff">
                    {Object.entries(r.patch).map(([key, value]) => (
                      <li key={key}>
                        <span className="label-mono">{FIELD_LABEL[key]}</span>
                        <span className="be-diff__vals">
                          <span className="be-diff__old"><span className="sr-only">from </span>{show(key, r.fn[key])}</span>
                          <Icon name="arrow-right" />
                          <strong><span className="sr-only">to </span>{show(key, value)}</strong>
                        </span>
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {impact.nodes.length ? (
        <div className="be-impact">
          <span className="label-mono">Rolled-up progress</span>
          <ul>
            {impact.nodes.map(node => (
              <li key={node.id}>
                <span>{node.kind === 'module' ? `${node.name} (module)` : `${node.code} ${node.name}`}</span>
                <span className="be-diff__vals">
                  <span className="be-diff__old"><span className="sr-only">from </span>{node.before}%</span>
                  <Icon name="arrow-right" />
                  <strong><span className="sr-only">to </span>{node.after}%</strong>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {skipped.length ? (
        <details className="be-skipped">
          <summary>{skipped.length} {skipped.length === 1 ? 'function already matches' : 'functions already match'} and {skipped.length === 1 ? 'is' : 'are'} left as is</summary>
          <ul>{skipped.map(r => <li key={r.fn.id}><span className="mono">{r.fn.code}</span> {r.fn.name}</li>)}</ul>
        </details>
      ) : null}

      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onBack}>
          <Icon name="arrow-left" />
          Back to edit
        </button>
        <button type="button" className="btn btn--primary" onClick={onConfirm}>
          <Icon name="check" />
          Confirm and update {n} {n === 1 ? 'function' : 'functions'}
        </button>
      </div>
    </div>
  )
}

function Flow({ ids, parentIds, project, onCancel, onSaved }) {
  const db = useDb()
  const [values, setValues] = useState(EMPTY)
  const [step, setStep] = useState('edit')
  const targets = db.functions.filter(f => ids.includes(f.id))
  const result = validateBulkEdit(values, { targets, functions: db.functions, parentIds })
  const patches = result.rows.filter(r => r.changed).map(r => ({ id: r.fn.id, patch: r.patch }))
  if (step === 'review' && !result.errors && patches.length) {
    return (
      <Review
        project={project}
        values={values}
        result={result}
        impact={progressImpact(db.modules, db.functions, project.id, patches)}
        onBack={() => setStep('edit')}
        onConfirm={() => {
          bulkUpdateFunctions(patches)
          onSaved()
        }}
      />
    )
  }
  return (
    <Form
      values={values}
      setValues={setValues}
      targets={targets}
      parentIds={parentIds}
      result={result}
      onCancel={onCancel}
      onReview={() => setStep('review')}
    />
  )
}

/**
 * Edit PIC, type, complexity, status and progress of the selected functions at once, in two steps:
 * choose the values (checked per function), then review every change and the rolled-up progress
 * and confirm. Nothing is saved before the confirmation.
 */
export default function BulkEdit({ open, ids, parentIds, project, onClose, onSaved }) {
  return (
    <Modal open={open} onClose={onClose} eyebrow={`${project.code} · Function List`} title={`Edit ${ids.length} ${ids.length === 1 ? 'function' : 'functions'}`}>
      <Flow ids={ids} parentIds={parentIds} project={project} onCancel={onClose} onSaved={onSaved} />
    </Modal>
  )
}
