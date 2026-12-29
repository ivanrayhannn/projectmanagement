// End-to-end test of the FigCraft bridge (src/studio/figcraftHost.js) in Chromium against the real
// Next.js API, Vite dev server and PostgreSQL.
//
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/throwaway npm run test:e2e:studio
//
// TEST_DATABASE_URL must be a throwaway database: it is migrated and gets test users and files.
// Needs: npm run studio:figcraft (the editor build), Playwright with Chromium, and for the .fig
// import step .figcraft/bin/figcraft-cli plus a sample .fig (STUDIO_TEST_FIG; skipped if missing).
// Ports: API 3101 and Vite 5199 (override with E2E_API_PORT, E2E_VITE_PORT).

import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import pg from 'pg'
import { sampleFig } from '../../fixtures/sample-fig.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const DB = process.env.TEST_DATABASE_URL
const API_PORT = Number(process.env.E2E_API_PORT ?? 3101)
const VITE_PORT = Number(process.env.E2E_VITE_PORT ?? 5199)
const BASE = `http://localhost:${VITE_PORT}`
const { path: SAMPLE_FIG, reason: SAMPLE_FIG_MISSING } = sampleFig()
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

if (!DB) {
  console.error('Set TEST_DATABASE_URL to a throwaway PostgreSQL database.')
  process.exit(1)
}
if (spawnSync(process.execPath, [join(root, 'scripts/studio-figcraft.mjs'), '--check'], { stdio: 'inherit' }).status !== 0) process.exit(1)

const children = []
function start(name, cmd, args, env) {
  const child = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
  let log = ''
  const keep = chunk => { log = (log + chunk).slice(-20000) }
  child.stdout.on('data', keep)
  child.stderr.on('data', keep)
  children.push({ name, child, log: () => log })
  return child
}
function stopAll() {
  for (const { child } of children) {
    try { process.kill(-child.pid, 'SIGTERM') } catch { /* already gone */ }
  }
}
async function waitHttp(url, ms) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    try {
      const res = await fetch(url)
      if (res.status < 500) return
    } catch { /* not up yet */ }
    await sleep(500)
  }
  throw new Error(`timeout waiting for ${url}`)
}
async function waitFor(page, fn, arg, ms, what) {
  try {
    await page.waitForFunction(fn, arg, { timeout: ms, polling: 250 })
  } catch {
    const events = await page.evaluate(() => window.__events).catch(() => [])
    throw new Error(`timeout waiting for ${what}; events: ${JSON.stringify(events)}`)
  }
}
const run = (args, env) => {
  const result = spawnSync('npx', args, { cwd: root, env: { ...process.env, ...env }, encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`${args.join(' ')} failed:\n${result.stdout}\n${result.stderr}`)
}

const results = []
async function step(name, fn) {
  const t0 = Date.now()
  if (results.some(r => !r.ok)) {
    results.push({ name, ok: false, error: 'skipped after an earlier failure' })
    console.log(`SKIP ${name} (an earlier step failed)`)
    return
  }
  try {
    await fn()
    results.push({ name, ok: true })
    console.log(`ok   ${name} (${Date.now() - t0} ms)`)
  } catch (error) {
    results.push({ name, ok: false, error })
    console.log(`FAIL ${name}\n     ${String(error.stack ?? error).split('\n').slice(0, 6).join('\n     ')}`)
  }
}

const tag = Date.now().toString(36)
const pass = () => randomBytes(12).toString('base64url')
const admin = { email: `e2e-admin-${tag}@studio.test`, password: pass() }
const editor = { email: `e2e-editor-${tag}@studio.test`, password: pass() }
const viewer = { email: `e2e-viewer-${tag}@studio.test`, password: pass() }

const db = new pg.Client({ connectionString: DB })
let browser
try {
  console.log('==> migrate, first admin')
  run(['tsx', 'server/db/migrate.ts'], { DATABASE_URL: DB })
  run(['tsx', 'server/db/seedAdmin.ts'], { DATABASE_URL: DB, ADMIN_EMAIL: admin.email, ADMIN_PASSWORD: admin.password, ADMIN_NAME: 'Admin E2E' })
  await db.connect()

  console.log(`==> API on ${API_PORT}, Vite on ${VITE_PORT}`)
  start('api', 'npx', ['next', 'dev', 'server', '--port', String(API_PORT)], { DATABASE_URL: DB, NODE_ENV: 'development' })
  start('vite', 'npx', ['vite', '--port', String(VITE_PORT), '--strictPort'], { STUDIO_API_URL: `http://localhost:${API_PORT}` })
  await waitHttp(`http://localhost:${API_PORT}/api/studio/auth/me`, 120000)
  await waitHttp(`${BASE}/src/studio/dev/host-test.html`, 60000)

  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const pages = {}
  async function openPage(who) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
    const page = await context.newPage()
    page.on('pageerror', e => console.log(`[${who} pageerror]`, e.message))
    await page.goto(`${BASE}/src/studio/dev/host-test.html?webgl`)
    pages[who] = page
    return page
  }
  const call = (page, path, init) => page.evaluate(async ([path, init]) => {
    const res = await window.studioTest.api(path, init ? { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) } } : undefined)
    return { status: res.status, body: await res.json().catch(() => null) }
  }, [path, init])
  const login = async (page, who) => {
    const res = await page.evaluate(([e, p]) => window.studioTest.login(e, p), [who.email, who.password])
    assert.equal(res.status, 200, `login ${who.email}: ${JSON.stringify(res.body)}`)
    return res.body.data.user
  }
  const eventsOf = page => page.evaluate(() => window.__events)
  const count = async (page, type) => (await eventsOf(page)).filter(e => e.type === type).length
  async function openFile(page, fileId) {
    const before = await count(page, 'opened')
    await waitFor(page, () => window.__host.ready, null, 180000, 'editor ready')
    await page.evaluate(id => window.__host.open(id), fileId)
    await waitFor(page, n => window.__events.filter(e => e.type === 'opened').length > n, before, 30000, 'opened')
    await sleep(5000) // the editor parses the file and draws its tab
  }
  // Draws a rectangle with the R tool (dx moves it, so each edit lands on empty canvas), then Ctrl+S.
  async function editAndSave(page, dx = 0) {
    const box = await page.locator('#editor iframe').boundingBox()
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    // The editor reads input once per frame (slow on SwiftShader), so leave it time between steps.
    await page.mouse.click(cx, cy + 220)
    await sleep(300)
    await page.keyboard.press('r')
    await sleep(500)
    await page.mouse.move(cx - 150 + dx, cy - 120)
    await page.mouse.down()
    await sleep(200)
    await page.mouse.move(cx - 90 + dx, cy - 60, { steps: 12 })
    await sleep(200)
    await page.mouse.up()
    await sleep(800)
    await waitFor(page, () => window.__events.some(e => e.type === 'dirty' && e.dirty), null, 10000, 'dirty after edit')
    await page.keyboard.press('Control+s')
  }
  const versions = async fileId => (await db.query('select version_no, origin, created_by from design_file_versions where file_id = $1 order by version_no', [fileId])).rows
  const audit = async (fileId, action) => (await db.query('select action, result, actor_user_id, details from audit_logs where entity_id = $1 and action = $2 order by id', [fileId, action])).rows

  let fileId
  let ids = {}
  await step('setup: users (admin, editor, viewer), file, shares', async () => {
    const page = await openPage('owner')
    ids.admin = (await login(page, admin)).id
    for (const [who, role] of [[editor, 'member'], [viewer, 'viewer']]) {
      const made = await call(page, '/users', { method: 'POST', body: JSON.stringify({ name: who.email.split('@')[0], email: who.email, role }) })
      assert.equal(made.status, 201, JSON.stringify(made.body))
      const tmp = await openPage(`tmp-${role}`)
      await login(tmp, { email: who.email, password: made.body.data.temporaryPassword })
      const changed = await call(tmp, '/auth/password', { method: 'POST', body: JSON.stringify({ current: made.body.data.temporaryPassword, new: who.password }) })
      assert.equal(changed.status, 200, JSON.stringify(changed.body))
      await tmp.context().close()
    }
    const created = await call(page, '/files', { method: 'POST', body: JSON.stringify({ name: 'E2E Poster' }) })
    assert.equal(created.status, 201, JSON.stringify(created.body))
    fileId = created.body.data.file.id
    for (const [who, role] of [[editor, 'editor'], [viewer, 'viewer']]) {
      const shared = await call(page, `/files/${fileId}/shares`, { method: 'PUT', body: JSON.stringify({ email: who.email, role }) })
      assert.equal(shared.status, 201, JSON.stringify(shared.body))
    }
    ids.editor = (await login(await openPage('editor'), editor)).id
    ids.viewer = (await login(await openPage('viewer'), viewer)).id
  })

  await step('owner: open -> edit -> save makes version 2, confirmed, audit file.opened + file.saved', async () => {
    // The editor opens version 1 before the owner saves, for the conflict step.
    await openFile(pages.editor, fileId)
    await openFile(pages.owner, fileId)
    const opened = (await eventsOf(pages.owner)).find(e => e.type === 'opened')
    assert.equal(opened.version, 1)
    assert.equal(opened.readOnly, false)
    await editAndSave(pages.owner)
    await waitFor(pages.owner, () => window.__events.some(e => e.type === 'saved'), null, 25000, 'saved')
    const saved = (await eventsOf(pages.owner)).find(e => e.type === 'saved')
    assert.equal(saved.version.no, 2)
    assert.equal(saved.confirmed, true)
    assert.equal(saved.unchanged, false)
    // figcraft:saved confirmed it: the editor reports no unsaved changes again.
    await waitFor(pages.owner, () => window.__events.at(-1).type === 'dirty' && !window.__events.at(-1).dirty, null, 10000, 'dirty false after saved')
    const rows = await versions(fileId)
    assert.deepEqual(rows.map(r => r.version_no), [1, 2])
    assert.equal(rows[1].origin, 'save')
    assert.equal(rows[1].created_by, ids.admin)
    const openedRows = await audit(fileId, 'file.opened')
    assert.ok(openedRows.some(r => r.actor_user_id === ids.admin && r.details.versionNo === 1))
    const savedRows = await audit(fileId, 'file.saved')
    assert.equal(savedRows.length, 1)
    assert.equal(savedRows[0].details.versionNo, 2)
    assert.equal(savedRows[0].details.baseVersion, 1)
    await pages.owner.screenshot({ path: join(root, 'smoke-output', 'studio-e2e-saved.png') }).catch(() => {})
  })

  await step('editor in a second tab, still on version 1: conflict, not confirmed, no new version', async () => {
    await editAndSave(pages.editor, 80)
    await waitFor(pages.editor, () => window.__events.some(e => e.type === 'conflict'), null, 25000, 'conflict')
    const events = await eventsOf(pages.editor)
    const conflict = events.find(e => e.type === 'conflict')
    assert.equal(conflict.baseVersion, 1)
    assert.equal(conflict.latest.no, 2)
    assert.ok(!events.some(e => e.type === 'saved'))
    assert.equal((await versions(fileId)).length, 2)
    const rows = await audit(fileId, 'file.save_conflict')
    assert.equal(rows.length, 1)
    assert.equal(rows[0].actor_user_id, ids.editor)
    assert.equal(await pages.editor.evaluate(() => window.__host.dirty), true, 'editor keeps unsaved changes')
  })

  await step('editor reloads the latest version and saves: version 3', async () => {
    await pages.editor.evaluate(id => window.__host.reloadLatest(id), fileId)
    await waitFor(pages.editor, () => window.__events.filter(e => e.type === 'opened').length === 2, null, 30000, 'reopened')
    const reopened = (await eventsOf(pages.editor)).filter(e => e.type === 'opened')[1]
    assert.equal(reopened.version, 2)
    await sleep(5000)
    // dirty is already true (the conflicted tab), so it cannot tell whether the drawing landed in
    // the new tab. A save of an unchanged tab comes back unchanged: then draw and save once more.
    let saved
    for (let attempt = 0; attempt < 2 && !(saved && !saved.unchanged); attempt++) {
      const n = await count(pages.editor, 'saved')
      await editAndSave(pages.editor, 160 + attempt * 70)
      await waitFor(pages.editor, n => window.__events.filter(e => e.type === 'saved').length > n, n, 25000, 'saved after reload')
      saved = (await eventsOf(pages.editor)).filter(e => e.type === 'saved').at(-1)
    }
    await pages.editor.screenshot({ path: join(root, 'smoke-output', 'studio-e2e-reloaded.png') }).catch(() => {})
    assert.equal(saved.unchanged, false, `the edit did not reach the reopened tab: ${JSON.stringify(saved)}`)
    assert.equal(saved.version.no, 3)
    const rows = await versions(fileId)
    assert.equal(rows.length, 3)
    assert.equal(rows[2].created_by, ids.editor)
  })

  await step('viewer: opens read-only, save is not sent and not confirmed', async () => {
    const page = pages.viewer
    const puts = []
    page.on('request', req => { if (req.method() === 'PUT') puts.push(req.url()) })
    await openFile(page, fileId)
    const opened = (await eventsOf(page)).find(e => e.type === 'opened')
    assert.equal(opened.readOnly, true)
    assert.equal(opened.version, 3)
    await editAndSave(page, 240)
    await waitFor(page, () => window.__events.some(e => e.type === 'failed'), null, 15000, 'failed read_only')
    const failed = (await eventsOf(page)).find(e => e.type === 'failed')
    assert.equal(failed.reason, 'read_only')
    await sleep(1000)
    assert.deepEqual(puts, [])
    assert.equal((await versions(fileId)).length, 3)
    assert.equal(await page.evaluate(() => window.__host.dirty), true)
    const openedRows = await audit(fileId, 'file.opened')
    assert.ok(openedRows.some(r => r.actor_user_id === ids.viewer && r.details.role === 'viewer'))
  })

  await step('import .fig through the API, open it, save: version 2 of the imported file', async () => {
    if (!SAMPLE_FIG) {
      console.log(`     SKIP: ${SAMPLE_FIG_MISSING}`)
      return
    }
    const page = pages.owner
    const bytes = [...readFileSync(SAMPLE_FIG)]
    const before = await count(page, 'opened')
    const res = await page.evaluate(async bytes => {
      const file = new File([new Uint8Array(bytes)], 'contoh-impor.fig')
      return window.studioTest.importFile(file, 'Contoh Impor E2E')
    }, bytes)
    assert.equal(res.status, 201, JSON.stringify(res.body))
    const importedId = res.body.data.file.id
    await waitFor(page, n => window.__events.filter(e => e.type === 'opened').length > n, before, 30000, 'opened import')
    const opened = (await eventsOf(page)).filter(e => e.type === 'opened').at(-1)
    assert.equal(opened.fileId, importedId)
    assert.equal(opened.name, 'Contoh Impor E2E.figcraft')
    assert.equal((await audit(importedId, 'file.imported')).length, 1)
    assert.equal((await audit(importedId, 'file.opened')).length, 1)
    await sleep(6000)
    const savedBefore = await count(page, 'saved')
    await editAndSave(page)
    await waitFor(page, n => window.__events.filter(e => e.type === 'saved').length > n, savedBefore, 25000, 'saved import')
    const saved = (await eventsOf(page)).filter(e => e.type === 'saved').at(-1)
    assert.equal(saved.fileId, importedId)
    assert.equal(saved.version.no, 2)
    assert.deepEqual((await versions(importedId)).map(r => r.origin), ['import', 'save'])
  })
} catch (error) {
  results.push({ name: 'harness', ok: false, error })
  console.log('FAIL harness', error)
} finally {
  await browser?.close().catch(() => {})
  await db.end().catch(() => {})
  if (results.some(r => !r.ok)) {
    for (const { name, log } of children) console.log(`--- ${name} log (tail)\n${log().slice(-3000)}`)
  }
  stopAll()
}
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`)
process.exit(failed.length || results.length === 0 ? 1 : 0)
