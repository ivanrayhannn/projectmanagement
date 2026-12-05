import { useMemo, useSyncExternalStore } from 'react'

// Hash-based routing: #/route?key=value. Front-end only; swap for a real router when pages grow.
// Query params hold UI state worth linking to (selected record, filters), e.g. #/board?task=TSK-212.
const PARAMS_EVENT = 'dx:hash-params'

function parse(hash) {
  const raw = hash.replace(/^#/, '')
  const at = raw.indexOf('?')
  const path = at === -1 ? raw : raw.slice(0, at)
  const query = at === -1 ? '' : raw.slice(at + 1)
  return { route: path || '/', query }
}

export function currentRoute() {
  return parse(window.location.hash).route
}

function subscribe(listener) {
  window.addEventListener('hashchange', listener)
  window.addEventListener(PARAMS_EVENT, listener)
  return () => {
    window.removeEventListener('hashchange', listener)
    window.removeEventListener(PARAMS_EVENT, listener)
  }
}

/** Current route and its query params. Re-renders on navigation and on setHashParams. */
export function useHashRoute() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const { route, query } = parse(hash)
  const params = useMemo(() => new URLSearchParams(query), [query])
  return { route, params }
}

/** Build a link: hrefTo('/board', { task: 'TSK-212' }) → '#/board?task=TSK-212'. */
export function hrefTo(route, params = {}) {
  const search = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''))
  const query = search.toString()
  return '#' + route + (query ? '?' + query : '')
}

/** Change query params of the current route without a new history entry. null/'' removes a key. */
export function setHashParams(patch) {
  const { route, query } = parse(window.location.hash)
  const params = new URLSearchParams(query)
  for (const [key, value] of Object.entries(patch)) {
    if (value == null || value === '') params.delete(key)
    else params.set(key, value)
  }
  const next = '#' + route + (params.toString() ? '?' + params.toString() : '')
  window.history.replaceState(null, '', next)
  window.dispatchEvent(new Event(PARAMS_EVENT))
}

export function navigate(href) {
  window.location.hash = href.replace(/^#/, '')
}
