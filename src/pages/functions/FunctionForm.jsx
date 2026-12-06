import { useState } from 'react'
import { Field } from '../../components/ui/Modal.jsx'
import { COMPLEXITIES, FUNCTION_STATUS, FUNCTION_TYPES } from '../../data/functions.js'
import { TEAM } from '../../data/team.js'
import { DOC_KINDS, MAX_MANDAYS, validateFunction } from '../../lib/functionRules.js'
import { useDb } from '../../store/db.js'
import { updateFunction } from '../../store/actions.js'

/**
 * Edit form inside the function side panel. Validates on save; on errors the inputs keep what
 * was typed, each field shows its message, and focus moves to the first invalid field. On success
 * the function is saved and its tree row (and the rolled-up parents) update at once.
 */
export default function FunctionForm({ node, onDone }) {
  const db = useDb()
  const [errors, setErrors] = useState({})
  const isParent = node.children.length > 0
  const stored = db.functions.find(f => f.id === node.id) ?? node

  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const siblings = db.functions.filter(f => f.projectId === stored.projectId)
    const result = validateFunction(values, { fn: stored, siblings, isParent })
    setErrors(result.errors)
    const first = Object.keys(result.errors)[0]
    if (first) {
      form.elements[first]?.focus()
      return
    }
    updateFunction(stored.id, result.patch)
    onDone()
  }

  const invalid = key => (errors[key] ? { 'aria-invalid': true } : {})

  return (
    <form className="form fd-form" onSubmit={submit} noValidate>
      <Field label="Function name" wide error={errors.name}>
        <input className="input" name="name" defaultValue={stored.name} {...invalid('name')} />
      </Field>
      <Field label="Code" error={errors.code} hint="Unique in the project">
        <input className="input mono" name="code" defaultValue={stored.code} autoCapitalize="characters" {...invalid('code')} />
      </Field>
      <Field label="PIC" error={errors.pic}>
        <select className="input" name="pic" defaultValue={stored.pic} {...invalid('pic')}>
          {TEAM.map(m => <option key={m.id} value={m.id}>{m.name} · {m.role}</option>)}
        </select>
      </Field>
      <Field label="Type" error={errors.type}>
        <select className="input" name="type" defaultValue={stored.type} {...invalid('type')}>
          {FUNCTION_TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
      </Field>
      <Field label="Complexity" error={errors.complexity}>
        <select className="input" name="complexity" defaultValue={stored.complexity} {...invalid('complexity')}>
          {COMPLEXITIES.map(c => <option key={c}>{c}</option>)}
        </select>
      </Field>

      {isParent ? (
        <p className="form__note hint">
          Man-days, status and progress are rolled up from the {node.children.length} sub-functions ({node.mandays} man-days, {node.progress}%). Edit the sub-functions to change them.
        </p>
      ) : (
        <>
          <Field label="Estimate (man-days)" error={errors.mandays} hint={`0.5 to ${MAX_MANDAYS}, in steps of 0.5`}>
            <input className="input" name="mandays" type="number" inputMode="decimal" step="0.5" min="0.5" max={MAX_MANDAYS} defaultValue={stored.mandays} {...invalid('mandays')} />
          </Field>
          <Field label="Status" error={errors.status}>
            <select className="input" name="status" defaultValue={stored.status} {...invalid('status')}>
              {Object.entries(FUNCTION_STATUS).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
            </select>
          </Field>
          <Field label="Progress (%)" error={errors.progress} hint="Done = 100 · Not started = 0">
            <input className="input" name="progress" type="number" inputMode="numeric" step="1" min="0" max="100" defaultValue={stored.progress} {...invalid('progress')} />
          </Field>
        </>
      )}

      <Field label="Description" wide error={errors.description}>
        <textarea className="input" name="description" rows={3} defaultValue={stored.description} {...invalid('description')} />
      </Field>

      <fieldset className="fd-form__doc field--wide">
        <legend className="label-mono">Document</legend>
        <Field label="Kind" error={errors.docKind}>
          <select className="input" name="docKind" defaultValue={stored.doc?.kind ?? ''} {...invalid('docKind')}>
            <option value="">None</option>
            {DOC_KINDS.map(k => <option key={k}>{k}</option>)}
          </select>
        </Field>
        <Field label="File name" error={errors.docName}>
          <input className="input" name="docName" defaultValue={stored.doc?.name ?? ''} placeholder="FSD Lead Capture.docx" {...invalid('docName')} />
        </Field>
        <Field label="Version" error={errors.docVersion}>
          <input className="input" name="docVersion" defaultValue={stored.doc?.version ?? ''} placeholder="1.0" {...invalid('docVersion')} />
        </Field>
      </fieldset>

      {Object.keys(errors).length ? (
        <p className="form__note field__error" role="alert">
          {Object.keys(errors).length === 1 ? '1 field needs attention.' : `${Object.keys(errors).length} fields need attention.`} Nothing was saved yet.
        </p>
      ) : null}

      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn btn--primary">Save function</button>
      </div>
    </form>
  )
}
