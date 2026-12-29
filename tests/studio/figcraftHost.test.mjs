// Unit tests for src/studio/figcraftHost.js with a fake iframe and a fake Studio API.
// Run: npm run test:studio (node --test, no browser).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFigcraftHost } from '../../src/studio/figcraftHost.js'

const ORIGIN = 'http://studio.test'
const FILE = '11111111-1111-4111-8111-111111111111'
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const flush = async () => { for (let i = 0; i < 10; i++) await tick() }

function setup({ canEdit = true, put, name = 'Poster', fetchOverride } = {}) {
  const win = new EventTarget()
  win.location = { origin: ORIGIN, href: `${ORIGIN}/studio/` }
  const posted = []
  const iframe = { src: '', contentWindow: { postMessage: (msg, origin, transfer) => posted.push({ msg, origin, transfer }) } }
  const requests = []
  let version = 1
  const fetch = fetchOverride ?? (async (url, init = {}) => {
    requests.push({ url, init })
    const path = url.replace('/api/studio', '')
    if (path === `/files/${FILE}`) return Response.json({ data: { file: { id: FILE, name }, permissions: { canEdit, canManage: canEdit } } })
    if (path === `/files/${FILE}/content?purpose=open`) {
      return new Response(new Uint8Array([0x50, 0x4b, 3, 4]), { headers: { 'X-Version-No': String(version) } })
    }
    const old = path.match(new RegExp(`^/files/${FILE}/content\\?purpose=open&version=(\\d+)$`))
    if (old) return new Response(new Uint8Array([0x50, 0x4b, 3, 4]), { headers: { 'X-Version-No': old[1] } })
    if (path === `/files/${FILE}/content` && init.method === 'PUT') {
      if (put) return put(init)
      version += 1
      return Response.json({ data: { version: { no: version, sha256: 'x', sizeBytes: 4 }, unchanged: false } }, { status: 201 })
    }
    return Response.json({ error: { code: 'not_found', message: 'File tidak ditemukan.' } }, { status: 404 })
  })
  const host = createFigcraftHost({ win, doc: { baseURI: `${ORIGIN}/studio/` }, iframe, fetch, readyTimeoutMs: 1000 })
  const events = []
  for (const type of ['ready', 'opened', 'dirty', 'saving', 'saved', 'failed', 'conflict', 'export']) host.on(type, d => events.push({ type, ...d }))
  const send = (data, { origin = ORIGIN, source = iframe.contentWindow } = {}) => {
    const event = new Event('message')
    Object.defineProperties(event, { data: { value: data }, origin: { value: origin }, source: { value: source } })
    win.dispatchEvent(event)
  }
  const ready = async () => { send({ type: 'figcraft:ready', version: '1', appVersion: '0.20.0', file: false }); await flush() }
  const save = async (id, extra = {}) => {
    send({ type: 'figcraft:save', name: `${name}.figcraft`, bytes: new Uint8Array([0x50, 0x4b, 3, 4, 9]).buffer, saveAs: false, id, ...extra })
    await flush()
    await host.settled()
  }
  return { host, iframe, posted, requests, events, send, ready, save, win }
}

const types = events => events.map(e => e.type)
const savedPosts = posted => posted.filter(p => p.msg.type === 'figcraft:saved')
const puts = requests => requests.filter(r => r.init.method === 'PUT')

test('iframe URL turns on managed host mode on the same origin', () => {
  const { iframe, host } = setup()
  assert.equal(iframe.src, `${ORIGIN}/figcraft-studio/index.html?host=parent&save=managed`)
  host.destroy()
})

test('rejects an editor URL on another origin', () => {
  const win = new EventTarget()
  win.location = { origin: ORIGIN, href: `${ORIGIN}/` }
  assert.throws(() => createFigcraftHost({ win, doc: { baseURI: `${ORIGIN}/` }, iframe: { contentWindow: {} }, appUrl: 'http://other.test/figcraft/index.html' }), /same-origin/)
})

test('open waits for ready, loads the file with purpose=open and posts figcraft:open', async () => {
  const t = setup()
  const opening = t.host.open(FILE)
  await flush()
  assert.equal(t.requests.length, 0, 'nothing loaded before ready')
  await t.ready()
  const detail = await opening
  assert.deepEqual(detail, { fileId: FILE, name: 'Poster.figcraft', version: 1, readOnly: false, size: 4 })
  assert.ok(t.requests.some(r => r.url === `/api/studio/files/${FILE}/content?purpose=open`))
  const open = t.posted.find(p => p.msg.type === 'figcraft:open')
  assert.equal(open.origin, ORIGIN)
  assert.equal(open.msg.name, 'Poster.figcraft')
  assert.equal(open.msg.bytes.byteLength, 4)
  assert.deepEqual(open.transfer, [open.msg.bytes])
  assert.deepEqual(types(t.events), ['ready', 'opened'])
  t.host.destroy()
})

test('save: PUT with If-Match, confirm with figcraft:saved, next save starts from the new version', async () => {
  const t = setup()
  await t.ready()
  await t.host.open(FILE)
  t.send({ type: 'figcraft:dirty', dirty: true })
  await t.save('save-1')
  const [first] = puts(t.requests)
  assert.equal(first.init.headers['If-Match'], '1')
  assert.equal(first.init.headers['X-Requested-With'], 'figcraft-host')
  assert.equal(first.init.credentials, 'same-origin')
  assert.deepEqual(savedPosts(t.posted).map(p => p.msg), [{ type: 'figcraft:saved', id: 'save-1' }])
  const saved = t.events.find(e => e.type === 'saved')
  assert.equal(saved.version.no, 2)
  assert.equal(saved.confirmed, true)
  await t.save('save-2')
  assert.equal(puts(t.requests)[1].init.headers['If-Match'], '2')
  assert.deepEqual(types(t.events), ['ready', 'opened', 'dirty', 'saving', 'saved', 'saving', 'saved'])
  t.host.destroy()
})

test('409: conflict event with the latest version, save not confirmed, later timeout not reported twice', async () => {
  const latest = { no: 5, createdAt: '2026-12-25T00:00:00Z', createdBy: { id: 'u2', name: 'Budi' } }
  const t = setup({ put: () => Response.json({ error: { code: 'version_conflict', message: 'Konflik', currentVersion: latest } }, { status: 409 }) })
  await t.ready()
  await t.host.open(FILE)
  await t.save('save-1')
  assert.equal(savedPosts(t.posted).length, 0)
  const conflict = t.events.find(e => e.type === 'conflict')
  assert.deepEqual(conflict.latest, latest)
  assert.equal(conflict.baseVersion, 1)
  t.send({ type: 'figcraft:failed', error: 'save save-1 was not confirmed within 30 seconds', id: 'save-1' })
  await flush()
  assert.equal(t.events.filter(e => e.type === 'failed').length, 0)
  t.host.destroy()
})

test('viewer: save is not sent to the API and not confirmed', async () => {
  const t = setup({ canEdit: false })
  await t.ready()
  const opened = await t.host.open(FILE)
  assert.equal(opened.readOnly, true)
  await t.save('save-1')
  assert.equal(puts(t.requests).length, 0)
  assert.equal(savedPosts(t.posted).length, 0)
  assert.equal(t.events.find(e => e.type === 'failed').reason, 'read_only')
  t.host.destroy()
})

for (const [status, reason] of [[401, 'unauthorized'], [403, 'forbidden'], [413, 'too_large'], [422, 'invalid_file'], [500, 'server']]) {
  test(`PUT ${status}: failed ${reason}, not confirmed`, async () => {
    const t = setup({ put: () => Response.json({ error: { code: 'x', message: 'Pesan API' } }, { status }) })
    await t.ready()
    await t.host.open(FILE)
    await t.save('save-1')
    assert.equal(savedPosts(t.posted).length, 0)
    const failed = t.events.find(e => e.type === 'failed')
    assert.equal(failed.reason, reason)
    assert.equal(failed.status, status)
    if (status === 500) assert.equal(failed.message, 'Gagal menyimpan, coba lagi.')
    t.host.destroy()
  })
}

test('network error: failed network, not confirmed', async () => {
  const t = setup({ put: () => { throw new TypeError('Failed to fetch') } })
  await t.ready()
  await t.host.open(FILE)
  await t.save('save-1')
  assert.equal(savedPosts(t.posted).length, 0)
  assert.equal(t.events.find(e => e.type === 'failed').reason, 'network')
  t.host.destroy()
})

test('editor gives up (30 s) before the API answers: not_confirmed, then saved with confirmed false', async () => {
  let answer
  const t = setup({ put: () => new Promise(resolve => { answer = resolve }) })
  await t.ready()
  await t.host.open(FILE)
  t.send({ type: 'figcraft:save', name: 'Poster.figcraft', bytes: new ArrayBuffer(3), saveAs: false, id: 'save-1' })
  await flush()
  t.send({ type: 'figcraft:failed', error: 'not confirmed', id: 'save-1' })
  await flush()
  assert.equal(t.events.at(-1).reason, 'not_confirmed')
  answer(Response.json({ data: { version: { no: 2 }, unchanged: false } }, { status: 201 }))
  await t.host.settled()
  assert.equal(savedPosts(t.posted).length, 0)
  const saved = t.events.find(e => e.type === 'saved')
  assert.equal(saved.confirmed, false)
  t.host.destroy()
})

test('exports and Save As are not stored as versions', async () => {
  const t = setup()
  await t.ready()
  await t.host.open(FILE)
  t.send({ type: 'figcraft:save', name: 'Frame.png', bytes: new ArrayBuffer(2), saveAs: false })
  await t.save('save-1', { saveAs: true, name: 'Salinan.figcraft' })
  assert.equal(puts(t.requests).length, 0)
  assert.equal(t.events.find(e => e.type === 'export').name, 'Frame.png')
  const failed = t.events.find(e => e.type === 'failed')
  assert.equal(failed.reason, 'unknown_document')
  assert.equal(failed.saveAs, true)
  assert.match(failed.message, /Duplikat/)
  t.host.destroy()
})

test('retrySave sends a save that failed on the network or server again, and confirms it', async () => {
  let attempts = 0
  const t = setup({
    put: () => {
      attempts += 1
      if (attempts === 1) throw new TypeError('Failed to fetch')
      if (attempts === 2) return Response.json({ error: { code: 'x', message: 'boom' } }, { status: 500 })
      return Response.json({ data: { version: { no: 2, sha256: 'x', sizeBytes: 5 }, unchanged: false } }, { status: 201 })
    },
  })
  await t.ready()
  await t.host.open(FILE)
  await t.save('save-1')
  const first = t.events.find(e => e.type === 'failed')
  assert.equal(first.reason, 'network')
  assert.equal(first.retryable, true)
  assert.equal(t.host.canRetry, true)
  assert.equal(t.host.retrySave(), true)
  await flush()
  await t.host.settled()
  assert.equal(t.events.filter(e => e.type === 'failed').at(-1).reason, 'server')
  assert.equal(t.host.retrySave(), true)
  await flush()
  await t.host.settled()
  const saved = t.events.find(e => e.type === 'saved')
  assert.equal(saved.version.no, 2)
  assert.equal(saved.id, 'save-1')
  assert.deepEqual(savedPosts(t.posted).map(p => p.msg.id), ['save-1'])
  assert.equal(puts(t.requests).length, 3)
  assert.equal(t.host.canRetry, false)
  assert.equal(t.host.retrySave(), false)
  t.host.destroy()
})

test('a conflict or a refusal is not retryable', async () => {
  const t = setup({ put: () => Response.json({ error: { code: 'forbidden', message: 'x' } }, { status: 403 }) })
  await t.ready()
  await t.host.open(FILE)
  await t.save('save-1')
  assert.equal(t.events.find(e => e.type === 'failed').retryable, false)
  assert.equal(t.host.retrySave(), false)
  t.host.destroy()
})

test('open with a version: that version, read-only, in its own tab', async () => {
  const t = setup()
  await t.ready()
  const detail = await t.host.open(FILE, { version: 3 })
  assert.deepEqual(detail, { fileId: FILE, name: 'Poster (versi 3).figcraft', version: 3, readOnly: true, size: 4 })
  assert.ok(t.requests.some(r => r.url === `/api/studio/files/${FILE}/content?purpose=open&version=3`))
  t.send({ type: 'figcraft:save', name: 'Poster (versi 3).figcraft', bytes: new ArrayBuffer(3), saveAs: false, id: 'save-1' })
  await flush()
  await t.host.settled()
  assert.equal(puts(t.requests).length, 0)
  assert.equal(t.events.find(e => e.type === 'failed').reason, 'read_only')
  t.host.destroy()
})

test('ignores messages from another window or origin', async () => {
  const t = setup()
  t.send({ type: 'figcraft:ready', version: '1' }, { origin: 'http://evil.test' })
  t.send({ type: 'figcraft:ready', version: '1' }, { source: {} })
  await flush()
  assert.equal(t.host.ready, false)
  assert.equal(t.events.length, 0)
  t.host.destroy()
})

test('open of a file without access: failed not_found, nothing posted', async () => {
  const t = setup({ fetchOverride: async () => Response.json({ error: { code: 'not_found', message: 'File tidak ditemukan.' } }, { status: 404 }) })
  await t.ready()
  assert.equal(await t.host.open(FILE), null)
  assert.equal(t.events.at(-1).reason, 'not_found')
  assert.equal(t.posted.length, 0)
  t.host.destroy()
})

test('app failure and ready timeout are reported', async () => {
  const t = setup()
  t.send({ type: 'figcraft:failed', error: 'no WebGPU or WebGL2' })
  await flush()
  assert.deepEqual([t.events[0].reason, t.events[0].message], ['app_failed', 'no WebGPU or WebGL2'])
  await new Promise(resolve => setTimeout(resolve, 1100))
  assert.equal(t.events.at(-1).reason, 'app_timeout')
  t.host.destroy()
})
