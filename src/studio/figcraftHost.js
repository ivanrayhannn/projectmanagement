// Bridge between Studio and the FigCraft editor (v0.20 host mode) in an iframe.
//
// FigCraft runs at /figcraft-studio/ on the same origin (scripts/lib/studio-figcraft-serve.mjs)
// with ?host=parent&save=managed: it sends every document save to this page as figcraft:save with
// an id and keeps the document unsaved until the page answers figcraft:saved with that id. This
// module loads the file from the Studio API, hands it to the editor, stores each save as a new
// version (PUT with If-Match) and confirms it only when the API accepted it. Protocol notes: see
// "FigCraft di Studio" in docs/figcraft-db.md.
//
// Events for the UI (host.on(type, fn), fn gets one detail object):
//   ready     { appVersion, contract }                 editor is running
//   opened    { fileId, name, version, readOnly }      file bytes handed to the editor
//   dirty     { dirty }                                unsaved changes appeared or went away (all tabs)
//   saving    { id, fileId, name, baseVersion }        a save is on its way to the API
//   saved     { id, fileId, version, unchanged, confirmed, file? }  stored; confirmed false when the
//                                                      editor gave up waiting before the API answered
//   failed    { reason, message, status?, id?, fileId?, saveAs?, retryable? }  retryable: retrySave()
//                                                      can send the same bytes again (network, server)
//   conflict  { id, fileId, baseVersion, latest }      someone saved first (409); latest is the API's
//                                                      currentVersion ({ no, createdAt, createdBy })
//   export    { name, bytes }                          a copy or export (PNG, SVG, PDF, .fig) the
//                                                      editor would have downloaded
//
// failed.reason: app_failed, app_timeout, unauthorized, forbidden, not_found, read_only,
// too_large, invalid_file, unknown_document, not_confirmed, network, server, open_failed.
// A save that is not confirmed stays unsaved in the editor; after 30 seconds FigCraft tells the
// user and sends figcraft:failed (reported here as not_confirmed unless already reported).

export const FIGCRAFT_STUDIO_PATH = '/figcraft-studio/'
const READY_TIMEOUT_MS = 180_000

const MESSAGES = {
  unauthorized: 'Sesi Anda berakhir. Masuk lagi lalu simpan ulang.',
  forbidden: 'Anda tidak punya izin menyimpan file ini.',
  not_found: 'File tidak ditemukan atau tidak dibagikan kepada Anda.',
  read_only: 'Anda hanya bisa melihat file ini, perubahan tidak disimpan.',
  too_large: 'File terlalu besar untuk disimpan.',
  invalid_file: 'Isi file tidak valid, tidak disimpan.',
  unknown_document: 'Dokumen ini bukan file Studio yang sedang dibuka, tidak disimpan.',
  not_confirmed: 'Gagal menyimpan, coba lagi.',
  network: 'Gagal menyimpan karena koneksi terputus, coba lagi.',
  server: 'Gagal menyimpan, coba lagi.',
  open_failed: 'File tidak bisa dibuka.',
  app_timeout: 'Editor FigCraft tidak siap. Muat ulang halaman.',
}

const lower = name => String(name ?? '').toLowerCase()
const reasonForStatus = status =>
  status === 401 ? 'unauthorized'
    : status === 403 ? 'forbidden'
      : status === 404 ? 'not_found'
        : status === 413 ? 'too_large'
          : status === 422 ? 'invalid_file'
            : 'server'

async function errorBody(response) {
  try {
    const body = await response.json()
    return body?.error ?? {}
  } catch {
    return {}
  }
}

/**
 * Creates the editor iframe in `container` and connects it to the Studio API.
 *
 * options:
 *   container   element the iframe goes into (required unless `iframe` is given)
 *   fileId      design file to open as soon as the editor is ready (optional; call open() later)
 *   apiBase     Studio API prefix, default '/api/studio'
 *   appUrl      editor page, default /figcraft-studio/index.html on this origin
 *   author      user name for comments in the editor (?author=)
 *   webgl       true forces WebGL2 (?webgl), for headless browsers
 *   iframe      an existing iframe-like object to use instead of creating one (tests)
 *   win, doc, fetch   environment overrides (tests); default the page's window, document, fetch
 */
export function createFigcraftHost(options = {}) {
  const win = options.win ?? globalThis.window
  const doc = options.doc ?? globalThis.document
  const fetchFn = options.fetch ?? ((...args) => globalThis.fetch(...args))
  const apiBase = (options.apiBase ?? '/api/studio').replace(/\/$/, '')
  const origin = win.location.origin

  const listeners = new Map()
  const docs = new Map() // lower(name) -> { fileId, name, baseVersion, readOnly }
  const saves = new Map() // save id -> { settled: boolean }
  let ready = false
  let readyInfo = null
  let dirty = false
  let destroyed = false
  let queue = Promise.resolve()
  let lastFailed = null // the last save that failed for a passing reason (network, server), for retrySave()
  let readyResolve
  const readyPromise = new Promise(resolve => { readyResolve = resolve })

  const emit = (type, detail = {}) => {
    for (const fn of listeners.get(type) ?? []) {
      try {
        fn(detail)
      } catch (error) {
        console.error(`figcraftHost ${type} listener failed`, error)
      }
    }
  }
  const fail = (reason, extra = {}) => emit('failed', { reason, message: extra.message ?? MESSAGES[reason] ?? reason, ...extra })

  // FigCraft reads exact query entries (host=parent, save=managed, a bare webgl), so build them as is.
  const url = new URL(options.appUrl ?? FIGCRAFT_STUDIO_PATH + 'index.html', doc?.baseURI ?? win.location.href)
  const query = ['host=parent', 'save=managed']
  if (options.author) query.push(`author=${encodeURIComponent(String(options.author).slice(0, 200))}`)
  if (options.webgl) query.push('webgl')
  url.search = `?${query.join('&')}`
  if (url.origin !== origin) throw new Error(`FigCraft must be served from ${origin} (host mode is same-origin only), got ${url.origin}`)

  let iframe = options.iframe
  if (!iframe) {
    iframe = doc.createElement('iframe')
    iframe.title = 'Editor FigCraft'
    iframe.setAttribute('allow', 'fullscreen; clipboard-read; clipboard-write')
    iframe.style.cssText = 'width:100%;height:100%;border:0;display:block'
    options.container.appendChild(iframe)
  }
  iframe.src = url.href

  const post = (message, transfer) => iframe.contentWindow?.postMessage(message, origin, transfer ?? [])

  const readyTimer = setTimeout(() => {
    if (!ready && !destroyed) fail('app_timeout')
  }, options.readyTimeoutMs ?? READY_TIMEOUT_MS)

  async function api(path, init = {}) {
    return fetchFn(`${apiBase}${path}`, {
      credentials: 'same-origin',
      ...init,
      headers: { 'X-Requested-With': 'figcraft-host', ...(init.headers ?? {}) },
    })
  }

  /**
   * Loads the file (metadata, then current bytes logged as file.opened) and opens it in a new tab.
   * version: open that older version instead, read-only, in a tab named "<name> (versi N)".
   */
  async function open(fileId, { readOnly, version: wanted } = {}) {
    await readyPromise
    let meta
    let response
    try {
      const metaRes = await api(`/files/${encodeURIComponent(fileId)}`)
      if (!metaRes.ok) {
        const err = await errorBody(metaRes)
        fail(reasonForStatus(metaRes.status), { status: metaRes.status, fileId, code: err.code, message: err.message ?? MESSAGES.open_failed })
        return null
      }
      meta = (await metaRes.json()).data
      response = await api(`/files/${encodeURIComponent(fileId)}/content?purpose=open${wanted ? `&version=${encodeURIComponent(wanted)}` : ''}`)
    } catch (error) {
      fail('network', { fileId, message: MESSAGES.open_failed, cause: String(error) })
      return null
    }
    if (!response.ok) {
      const err = await errorBody(response)
      fail(reasonForStatus(response.status), { status: response.status, fileId, code: err.code, message: err.message ?? MESSAGES.open_failed })
      return null
    }
    const bytes = await response.arrayBuffer()
    const version = Number(response.headers.get('X-Version-No'))
    const name = wanted ? `${meta.file.name} (versi ${version}).figcraft` : `${meta.file.name}.figcraft`
    const entry = {
      fileId,
      name,
      baseVersion: version,
      readOnly: wanted ? true : (readOnly ?? !meta.permissions?.canEdit),
    }
    docs.set(lower(name), entry)
    const size = bytes.byteLength // read before the transfer empties the buffer
    post({ type: 'figcraft:open', name, bytes }, [bytes])
    const detail = { fileId, name, version, readOnly: entry.readOnly, size }
    emit('opened', detail)
    return detail
  }

  async function storeSave({ id, name, bytes, saveAs }) {
    const save = { settled: false }
    saves.set(id, save)
    const settle = () => { save.settled = true }
    const entry = docs.get(lower(name))

    if (saveAs || !entry) {
      // Save As (or a document Studio never sent): FigCraft would make it a new file under `name`.
      // Studio does not create files from the editor; the user saves into the file they opened.
      settle()
      fail('unknown_document', { id, name, saveAs: Boolean(saveAs), message: saveAs ? 'Simpan Sebagai tidak tersedia di Studio. Gunakan Duplikat untuk membuat salinan file ini.' : MESSAGES.unknown_document })
      return
    }
    if (entry.readOnly) {
      settle()
      fail('read_only', { id, fileId: entry.fileId })
      return
    }

    emit('saving', { id, fileId: entry.fileId, name, baseVersion: entry.baseVersion })
    let response
    try {
      response = await api(`/files/${encodeURIComponent(entry.fileId)}/content`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/zip', 'If-Match': String(entry.baseVersion) },
        body: bytes,
      })
    } catch (error) {
      settle()
      lastFailed = { id, name, bytes, saveAs }
      fail('network', { id, fileId: entry.fileId, cause: String(error), retryable: true })
      return
    }
    if (response.ok) {
      const { data } = await response.json()
      entry.baseVersion = data.version.no
      const confirmed = !save.settled
      settle()
      if (confirmed) post({ type: 'figcraft:saved', id })
      if (lastFailed?.id === id || lastFailed?.name === name) lastFailed = null
      emit('saved', { id, fileId: entry.fileId, version: data.version, unchanged: Boolean(data.unchanged), confirmed })
      return
    }
    settle()
    const err = await errorBody(response)
    if (response.status === 409) {
      emit('conflict', { id, fileId: entry.fileId, baseVersion: entry.baseVersion, latest: err.currentVersion ?? null, message: err.message })
      return
    }
    const reason = reasonForStatus(response.status)
    if (reason === 'server') lastFailed = { id, name, bytes, saveAs }
    fail(reason, { retryable: reason === 'server', id, fileId: entry.fileId, status: response.status, code: err.code, message: reason === 'server' ? MESSAGES.server : (err.message ?? MESSAGES[reason]) })
  }

  function onMessage(event) {
    if (destroyed || event.source !== iframe.contentWindow || event.origin !== origin) return
    const msg = event.data
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return
    switch (msg.type) {
      case 'figcraft:ready':
        if (ready) return
        ready = true
        clearTimeout(readyTimer)
        readyInfo = { appVersion: msg.appVersion, contract: msg.version }
        readyResolve()
        emit('ready', readyInfo)
        return
      case 'figcraft:dirty':
        dirty = Boolean(msg.dirty)
        emit('dirty', { dirty })
        return
      case 'figcraft:save':
        if (Object.prototype.toString.call(msg.bytes) !== '[object ArrayBuffer]' && !ArrayBuffer.isView(msg.bytes)) return
        if (!msg.id) {
          emit('export', { name: msg.name, bytes: msg.bytes })
          return
        }
        // One at a time, in order: each PUT starts from the version the previous one stored.
        queue = queue.then(() => storeSave(msg)).catch(error => fail('server', { id: msg.id, cause: String(error) }))
        return
      case 'figcraft:failed':
        if (msg.id) {
          const save = saves.get(msg.id)
          if (save && !save.settled) {
            save.settled = true
            fail('not_confirmed', { id: msg.id, appMessage: msg.error })
          } else if (!save) {
            fail('not_confirmed', { id: msg.id, appMessage: msg.error })
          }
          return
        }
        fail('app_failed', { message: msg.error })
        return
      default:
    }
  }

  win.addEventListener('message', onMessage)

  const host = {
    iframe,
    get ready() { return ready },
    get dirty() { return dirty },
    get appVersion() { return readyInfo?.appVersion ?? null },
    on(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
      return () => listeners.get(type)?.delete(fn)
    },
    off(type, fn) {
      listeners.get(type)?.delete(fn)
    },
    whenReady: () => readyPromise,
    open,
    /** After a conflict: opens the latest version in a new editor tab (the host cannot close tabs). */
    reloadLatest: fileId => open(fileId),
    /**
     * Sends the last save that failed for a passing reason (network, server) again. The editor
     * confirms it if it is still waiting (30 seconds); later the version is stored all the same and
     * `saved` reports confirmed false. Returns false when there is nothing to retry.
     */
    retrySave() {
      if (!lastFailed) return false
      const msg = lastFailed
      lastFailed = null
      queue = queue.then(() => storeSave(msg)).catch(error => fail('server', { id: msg.id, cause: String(error) }))
      return true
    },
    get canRetry() { return Boolean(lastFailed) },
    /** The documents opened through this host, for the UI. */
    documents: () => [...docs.values()].map(d => ({ ...d })),
    /** Waits until queued saves have been answered by the API (tests, leaving the page). */
    settled: () => queue,
    destroy() {
      destroyed = true
      clearTimeout(readyTimer)
      win.removeEventListener('message', onMessage)
      listeners.clear()
      if (!options.iframe) iframe.remove?.()
    },
  }
  if (options.fileId) open(options.fileId).catch(error => fail('open_failed', { cause: String(error) }))
  return host
}
