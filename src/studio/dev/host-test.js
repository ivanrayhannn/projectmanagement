// Dev-only page for src/studio/figcraftHost.js (open in `npm run dev` at
// /src/studio/dev/host-test.html, add ?webgl for headless browsers). Not built by `vite build`.
import { createFigcraftHost } from '../figcraftHost.js'

const api = (path, init = {}) => fetch(`/api/studio${path}`, {
  credentials: 'same-origin',
  ...init,
  headers: { 'X-Requested-With': 'host-test', ...(init.headers ?? {}) },
})
const $ = sel => document.querySelector(sel)
const events = []
window.__events = events

const host = createFigcraftHost({
  container: $('#editor'),
  webgl: new URLSearchParams(location.search).has('webgl'),
})
window.__host = host

const STATUS = {
  ready: () => 'Editor siap',
  opened: d => `Dibuka: ${d.name} versi ${d.version}${d.readOnly ? ' (hanya lihat)' : ''}`,
  dirty: d => (d.dirty ? 'Ada perubahan belum disimpan' : 'Tersimpan'),
  saving: () => 'Menyimpan...',
  saved: d => `Tersimpan sebagai versi ${d.version.no}${d.unchanged ? ' (tidak berubah)' : ''}`,
  failed: d => d.message,
  conflict: d => `Konflik: versi ${d.latest?.no ?? '?'} sudah disimpan ${d.latest?.createdBy?.name ?? 'orang lain'}`,
  export: d => `Ekspor ${d.name}`,
}
for (const type of Object.keys(STATUS)) {
  host.on(type, detail => {
    const { bytes, ...rest } = detail
    events.push({ type, ...rest, at: Date.now() })
    $('#status').textContent = STATUS[type](detail)
    $('#log').textContent = `${type} ${JSON.stringify(rest)}\n${$('#log').textContent}`.slice(0, 8000)
  })
}

async function login(email, password) {
  const res = await api('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
  return { status: res.status, body: await res.json() }
}
async function listFiles() {
  const out = []
  for (const scope of ['mine', 'shared']) {
    const res = await api(`/files?scope=${scope}`)
    if (res.ok) out.push(...(await res.json()).data)
  }
  const ul = $('#files')
  ul.replaceChildren(...out.map(file => {
    const li = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = `${file.name} (v${file.currentVersion?.no}, ${file.myRole})`
    button.onclick = () => host.open(file.id)
    li.append(button)
    return li
  }))
  return out
}
async function importFile(file, name) {
  const form = new FormData()
  form.append('file', file)
  if (name) form.append('name', name)
  const res = await api('/files/import', { method: 'POST', body: form })
  const body = await res.json()
  if (res.ok) await host.open(body.data.file.id)
  return { status: res.status, body }
}

$('#login').onsubmit = async event => {
  event.preventDefault()
  const form = new FormData(event.target)
  const result = await login(form.get('email'), form.get('password'))
  $('#status').textContent = result.status === 200 ? `Masuk sebagai ${result.body.data.user.email}` : result.body.error?.message
  if (result.status === 200) listFiles()
}
$('#refresh').onclick = listFiles
$('#import').onsubmit = async event => {
  event.preventDefault()
  const file = new FormData(event.target).get('file')
  const result = await importFile(file)
  if (result.status !== 201) $('#status').textContent = result.body.error?.message
}

window.studioTest = { login, listFiles, importFile, api }
