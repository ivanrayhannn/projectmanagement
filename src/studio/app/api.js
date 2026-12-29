// Studio API client (/api/studio). Every call sends the session cookie and X-Requested-With, which
// the API's CSRF check accepts together with the page's own Origin. Errors come back as ApiError
// with the API's code and Indonesian message ({ error: { code, message } }).

export const API = '/api/studio'

export class ApiError extends Error {
  constructor(status, body, retryAfter) {
    const err = body?.error ?? {}
    super(err.message ?? (status >= 500 ? 'Server bermasalah. Coba lagi sebentar lagi.' : `Permintaan gagal (${status}).`))
    this.status = status
    this.code = err.code ?? (status >= 500 ? 'server' : 'unknown')
    this.body = err
    this.retryAfter = retryAfter
  }
}

const listeners = new Set()
/** Called with the ApiError of every 401 and password_change_required answer (the app signs out or asks for a new password). */
export const onAuthProblem = fn => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export async function api(path, { method = 'GET', body, headers = {}, raw = false } = {}) {
  const init = { method, credentials: 'same-origin', headers: { 'X-Requested-With': 'studio', ...headers } }
  if (body instanceof FormData || body instanceof Blob || body instanceof ArrayBuffer) init.body = body
  else if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers['Content-Type'] = 'application/json'
  }
  let response
  try {
    response = await fetch(`${API}${path}`, init)
  } catch {
    throw new ApiError(0, { error: { code: 'network', message: 'Tidak bisa terhubung ke server Studio. Periksa koneksi lalu coba lagi.' } })
  }
  if (raw && response.ok) return response
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new ApiError(response.status, data, Number(response.headers.get('Retry-After')) || null)
    if (response.status === 401 || error.code === 'password_change_required') for (const fn of listeners) fn(error)
    throw error
  }
  return data
}

/** A query string from an object, skipping empty values. */
export function qs(params) {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') search.set(k, String(v))
  const text = search.toString()
  return text ? `?${text}` : ''
}

/**
 * Uploads a design file for import with upload progress (fetch has none). onProgress gets
 * { loaded, total, phase }: phase 'upload' while sending, 'convert' once the bytes are sent and
 * the server converts or checks them.
 */
export function uploadImport(file, { name, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.set('file', file)
    if (name) form.set('name', name)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API}/files/import`)
    xhr.withCredentials = true
    xhr.setRequestHeader('X-Requested-With', 'studio')
    xhr.responseType = 'json'
    xhr.upload.onprogress = e => onProgress?.({ loaded: e.loaded, total: e.lengthComputable ? e.total : file.size, phase: 'upload' })
    xhr.upload.onload = () => onProgress?.({ loaded: file.size, total: file.size, phase: 'convert' })
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response)
      else {
        const error = new ApiError(xhr.status, xhr.response)
        if (xhr.status === 401) for (const fn of listeners) fn(error)
        reject(error)
      }
    }
    xhr.onerror = () => reject(new ApiError(0, { error: { code: 'network', message: 'Upload terputus. Periksa koneksi lalu coba lagi.' } }))
    xhr.send(form)
  })
}
