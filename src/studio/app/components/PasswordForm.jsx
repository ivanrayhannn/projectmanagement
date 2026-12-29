import { useState } from 'react'
import { api } from '../api.js'

const MIN = 12

/**
 * Change password (POST auth/password): current, new (at least 12 characters), repeat. Errors are
 * tied to their field with aria-describedby. onDone gets the API answer.
 */
export default function PasswordForm({ onDone, submitLabel = 'Ganti password', currentLabel = 'Password saat ini' }) {
  const [values, setValues] = useState({ current: '', next: '', again: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = key => e => setValues(v => ({ ...v, [key]: e.target.value }))

  async function submit(event) {
    event.preventDefault()
    const found = {}
    if (!values.current) found.current = 'Isi password saat ini.'
    if (values.next.length < MIN) found.next = `Password baru minimal ${MIN} karakter.`
    else if (values.next !== values.again) found.again = 'Ulangi password baru dengan sama persis.'
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length) {
      document.getElementById(`pw-${Object.keys(found)[0]}`)?.focus()
      return
    }
    setBusy(true)
    try {
      const result = await api('/auth/password', { method: 'POST', body: { current: values.current, new: values.next } })
      setValues({ current: '', next: '', again: '' })
      onDone?.(result.data)
    } catch (e) {
      if (e.body?.fields) {
        const mapped = { current: e.body.fields.current, next: e.body.fields.new }
        setErrors(mapped)
        document.getElementById(mapped.current ? 'pw-current' : 'pw-next')?.focus()
      } else setFormError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const field = (key, label, autoComplete, hint) => (
    <div className="field">
      <label htmlFor={`pw-${key}`}>{label}</label>
      <input
        className="input"
        id={`pw-${key}`}
        type="password"
        autoComplete={autoComplete}
        value={values[key]}
        onChange={set(key)}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={[errors[key] ? `pw-${key}-err` : null, hint ? `pw-${key}-hint` : null].filter(Boolean).join(' ') || undefined}
      />
      {hint && <span className="hint-s" id={`pw-${key}-hint`}>{hint}</span>}
      {errors[key] && <span className="ferr" id={`pw-${key}-err`}>{errors[key]}</span>}
    </div>
  )

  return (
    <form className="pwform" noValidate onSubmit={submit}>
      {formError && <div className="err" role="alert"><span>{formError}</span></div>}
      {field('current', currentLabel, 'current-password')}
      {field('next', 'Password baru', 'new-password', `Minimal ${MIN} karakter.`)}
      {field('again', 'Ulangi password baru', 'new-password')}
      <button className="btn pri" type="submit" disabled={busy}>{busy ? 'Menyimpan...' : submitLabel}</button>
    </form>
  )
}
