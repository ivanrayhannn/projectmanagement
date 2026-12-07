import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import { mockMode, mockSend } from '../../lib/mockApi.js'
import { useHashRoute } from '../../lib/useHashRoute.js'

/**
 * Save state of a Daily Progress form until the backend exists: `run(apply)` waits for the mock
 * write, then applies the change to the store. While it waits, `sending` is true; when the write
 * fails, `error` holds why and the form keeps what was typed. ?mock=error fails the first attempt.
 */
export function useSend(key) {
  const { params } = useHashRoute()
  const mode = mockMode(params)
  const [state, setState] = useState({ sending: false, error: null })
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])

  const run = apply => {
    if (state.sending) return
    setState({ sending: true, error: null })
    mockSend(key, mode).then(
      () => {
        if (live.current) setState({ sending: false, error: null })
        apply()
      },
      failure => live.current && setState({ sending: false, error: failure.message }),
    )
  }
  return { ...state, run, clear: () => state.error && setState({ sending: false, error: null }) }
}

/** Submit button of a form that saves through `useSend`: stays focusable while it waits. */
export function SendButton({ send, label, busyLabel = 'Saving…', icon, className = 'btn btn--primary', type = 'submit', onClick }) {
  return (
    <button type={type} className={className} onClick={onClick} aria-disabled={send.sending || undefined} aria-busy={send.sending || undefined}>
      {icon || send.sending ? <Icon name={send.sending ? 'hourglass' : icon} /> : null}
      {send.sending ? busyLabel : label}
    </button>
  )
}

/** Why the last save failed; what was typed is kept, so saving again is enough. */
export function SendError({ send, what = 'saved' }) {
  return (
    <div className="dp-send-error field--wide" role="alert">
      {send.error ? (
        <>
          <Icon name="triangle-exclamation-point" />
          <span><strong>Not {what}.</strong> {send.error} What you entered is kept; try again.</span>
        </>
      ) : null}
    </div>
  )
}
