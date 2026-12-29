import { useState } from 'react'
import Dialog from './Dialog.jsx'

/** Asks for a file name (new file, rename, duplicate). onSubmit(name) may throw an ApiError. */
export default function NameDialog({ title, label = 'Nama file', initial = '', submitLabel, onSubmit, onClose, hint }) {
  const [name, setName] = useState(initial)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const value = name.trim()
    if (!value) return setError('Nama file wajib diisi.')
    if (value.length > 200) return setError('Nama file paling panjang 200 karakter.')
    setBusy(true)
    setError(null)
    try {
      await onSubmit(value)
    } catch (e) {
      setError(e.body?.issues?.[0]?.message ?? e.message)
      setBusy(false)
    }
  }
  return (
    <Dialog title={title} onClose={onClose} width={440}>
      <form className="stack" noValidate onSubmit={submit}>
        <div className="field">
          <label htmlFor="nameInput">{label}</label>
          <input
            className="input"
            id="nameInput"
            value={name}
            maxLength={200}
            onChange={e => setName(e.target.value)}
            onFocus={e => e.target.select()}
            aria-invalid={error ? true : undefined}
            aria-describedby={[error ? 'nameErr' : null, hint ? 'nameHint' : null].filter(Boolean).join(' ') || undefined}
          />
          {hint && <span className="hint-s" id="nameHint">{hint}</span>}
          {error && <span className="ferr" id="nameErr">{error}</span>}
        </div>
        <div className="row-end">
          <button className="btn" type="button" onClick={onClose}>Batal</button>
          <button className="btn pri" type="submit" disabled={busy}>{busy ? 'Menyimpan...' : submitLabel}</button>
        </div>
      </form>
    </Dialog>
  )
}

/** Yes or no before something that is hard to take back. */
export function ConfirmDialog({ title, children, confirmLabel, danger, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  return (
    <Dialog title={title} onClose={onClose} width={440} initialFocus=".btn.cancel">
      <div className="stack">
        <div className="dtext">{children}</div>
        {error && <div className="err" role="alert"><span>{error}</span></div>}
        <div className="row-end">
          <button className="btn cancel" type="button" onClick={onClose}>Batal</button>
          <button
            className={`btn ${danger ? 'dangerfill' : 'pri'}`}
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm()
              } catch (e) {
                setError(e.message)
                setBusy(false)
              }
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
