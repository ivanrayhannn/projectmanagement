import { useEffect, useState } from 'react'

// Stand-in for the backend until it exists. Screens load their data through `useMockLoad`, so they
// already show the loading, error and empty states the real API will need. The data itself still
// comes from the local store.
//
// Try the states from the URL, on any page that uses it:
//   ?mock=slow   loading takes 2.5 s (skeletons stay visible)
//   ?mock=error  the first attempt fails; Retry succeeds (loads, and sends through mockSend)
//   ?mock=empty  the screen gets no records
export const MOCK_MODES = ['slow', 'error', 'empty']

export function mockMode(params) {
  const mode = params.get('mock')
  return MOCK_MODES.includes(mode) ? mode : null
}

function mockRequest(mode, attempt) {
  const delay = mode === 'slow' ? 2500 : 350
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (mode === 'error' && attempt === 0) reject(new Error('The server did not answer in time.'))
      else resolve()
    }, delay)
  })
}

/**
 * Load state for one screen: { status: 'loading' | 'ready' | 'error', error, retry }.
 * `resource` names what is loaded (e.g. 'functions:crm'); a new value shows loading and loads again.
 */
export function useMockLoad(resource, mode) {
  const [attempt, setAttempt] = useState(0)
  // Result of the last finished request, tagged with what it was for.
  const [result, setResult] = useState({ key: null, status: 'loading', error: null })
  const key = `${resource}|${mode ?? ''}|${attempt}`

  useEffect(() => {
    let live = true
    mockRequest(mode, attempt).then(
      () => live && setResult({ key, status: 'ready', error: null }),
      error => live && setResult({ key, status: 'error', error: error.message }),
    )
    return () => {
      live = false
    }
  }, [key, mode, attempt])

  const current = result.key === key
  return {
    status: current ? result.status : 'loading',
    error: current ? result.error : null,
    retry: () => setAttempt(a => a + 1),
  }
}

// Attempts per write, so ?mock=error fails only the first one and a retry goes through.
const sendAttempts = new Map()

/**
 * Stand-in for a write to the backend (e.g. posting a comment). Resolves after a short delay; rejects
 * at once when the browser is offline, and on the first attempt of `key` under ?mock=error.
 */
export function mockSend(key, mode) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Promise.reject(new Error('You are offline.'))
  }
  const attempt = sendAttempts.get(key) ?? 0
  sendAttempts.set(key, attempt + 1)
  const delay = mode === 'slow' ? 2500 : 450
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (mode === 'error' && attempt === 0) reject(new Error('The server did not answer in time.'))
      else resolve()
    }, delay)
  })
}
