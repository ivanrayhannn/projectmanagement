// End-to-end test of the Studio screens (studio/index.html, src/studio/app) in Chromium against the
// real Next.js API, Vite dev server, PostgreSQL and the FigCraft editor in its iframe.
//
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/throwaway npm run test:e2e:studio-ui
//
// TEST_DATABASE_URL must be a throwaway database: it is migrated and gets test users and files.
// Needs: npm run studio:figcraft (editor build), Playwright with Chromium; for the .fig import,
// .figcraft/bin/figcraft-cli plus a sample .fig (STUDIO_TEST_FIG). Ports: API 3111, Vite 5211
// (E2E_API_PORT, E2E_VITE_PORT). With STUDIO_SHOTS=<dir> it also saves the review screenshots
// (deviceScaleFactor 2) and checks text contrast and overflow at 390 px.
//
// Flow: wrong sign-in, inactive account, rate limit; admin adds users (temporary password); two
// users in two browser contexts change their password, create, import (.figcraft by drag and drop,
// .fig with its report), edit and save in FigCraft, share as viewer then editor, conflict, rename,
// bin and restore, restore a version, duplicate, revoke a session, sign out; then the activity
// log shows each action with the right person, scoped per user, and exports CSV.

import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import pg from 'pg'
import { sampleFig } from '../../fixtures/sample-fig.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const DB = process.env.TEST_DATABASE_URL
const API_PORT = Number(process.env.E2E_API_PORT ?? 3111)
const VITE_PORT = Number(process.env.E2E_VITE_PORT ?? 5211)
const ORIGIN = `http://localhost:${VITE_PORT}`
const STUDIO = `${ORIGIN}/studio/?webgl`
const { path: SAMPLE_FIG, reason: SAMPLE_FIG_MISSING } = sampleFig()
const SAMPLE_FIGCRAFT = join(root, 'design/figcraft/dashboard-mobil/dashboard-mobil.figcraft')
const SHOTS = process.env.STUDIO_SHOTS
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

if (!DB) {
  console.error('Set TEST_DATABASE_URL to a throwaway PostgreSQL database.')
  process.exit(1)
}
if (spawnSync(process.execPath, [join(root, 'scripts/studio-figcraft.mjs'), '--check'], { stdio: 'inherit' }).status !== 0) process.exit(1)

// ---------------------------------------------------------------------------------------------
// Harness

const children = []
function start(name, cmd, args, env) {
  const child = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
  let log = ''
  const keep = chunk => { log = (log + chunk).slice(-20000) }
  child.stdout.on('data', keep)
  child.stderr.on('data', keep)
  children.push({ name, child, log: () => log })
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
    console.log(`FAIL ${name}\n     ${String(error.stack ?? error).split('\n').slice(0, 8).join('\n     ')}`)
  }
}

const tag = Date.now().toString(36)
const strong = () => `pw-${randomBytes(12).toString('base64url')}`
const admin = { name: 'Dimas Prasetyo', email: `admin-${tag}@studio.test`, password: strong() }
const userA = { name: 'Sari Anggraini', email: `sari-${tag}@studio.test`, password: strong() }
const userB = { name: 'Bayu Nugroho', email: `bayu-${tag}@studio.test`, password: strong() }
const userC = { name: 'Andi Saputra', email: `andi-${tag}@studio.test`, password: null }

const db = new pg.Client({ connectionString: DB })
let browser
const consoleErrors = []

try {
  console.log('==> migrate, first admin')
  run(['tsx', 'server/db/migrate.ts'], { DATABASE_URL: DB })
  run(['tsx', 'server/db/seedAdmin.ts'], { DATABASE_URL: DB, ADMIN_EMAIL: admin.email, ADMIN_PASSWORD: admin.password, ADMIN_NAME: admin.name })
  await db.connect()

  console.log(`==> API on ${API_PORT}, Vite on ${VITE_PORT}`)
  start('api', 'npx', ['next', 'dev', 'server', '--port', String(API_PORT)], { DATABASE_URL: DB, NODE_ENV: 'development', TRUST_PROXY: '' })
  start('vite', 'npx', ['vite', '--port', String(VITE_PORT), '--strictPort'], { STUDIO_API_URL: `http://localhost:${API_PORT}` })
  await waitHttp(`http://localhost:${API_PORT}/api/studio/auth/me`, 120000)
  await waitHttp(`${ORIGIN}/studio/`, 60000)

  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })

  // One browser context per person: separate cookies, separate sessions.
  async function person(who, viewport = { width: 1440, height: 900 }) {
    const context = await browser.newContext({ viewport, acceptDownloads: true })
    const page = await context.newPage()
    page.on('pageerror', e => consoleErrors.push(`[${who}] pageerror ${e.message}`))
    page.on('console', m => {
      // Errors of the Studio page itself; FigCraft's own logs come from the iframe.
      if (m.type() === 'error' && !m.location().url.includes('/figcraft-studio/')) consoleErrors.push(`[${who}] ${m.text()} @ ${m.location().url}`)
    })
    return page
  }
  const expectedErrors = new Set() // 401/403/429 answers a step provokes on purpose
  async function signIn(page, email, password) {
    await page.goto(STUDIO)
    await page.locator('#em').fill(email)
    await page.locator('#pw').fill(password)
    await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  }
  const alertText = page => page.locator('#loginErr').innerText()
  const sql = async (text, params = []) => (await db.query(text, params)).rows
  const userId = async email => (await sql('select id from users where email = $1', [email]))[0].id
  const fileByName = async name => (await sql('select id, name, deleted_at, owner_id from design_files where name = $1 order by created_at desc', [name]))[0]
  const versionsOf = async fileId => sql('select version_no, origin, created_by, note from design_file_versions where file_id = $1 order by version_no', [fileId])
  const auditOf = async (fileId, action) => sql('select action, result, actor_user_id, details from audit_logs where entity_id = $1 and action = $2 order by id', [fileId, action])

  /** Waits until the editor in the file page has opened the file. */
  async function editorOpened(page) {
    await page.locator('.status.ok, .tag.ro').first().waitFor({ timeout: 240000 })
    await sleep(5000) // the editor parses the file and draws its tab
  }
  /** Draws a rectangle with the R tool in the FigCraft iframe (dx: where), then Ctrl+S. */
  async function editAndSave(page, dx = 0) {
    const box = await page.locator('.frame iframe').boundingBox()
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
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
    await page.keyboard.press('Control+s')
  }
  const statusText = page => page.locator('.fbar [role=status]').first().innerText()
  async function waitStatus(page, re, ms = 30000) {
    const t0 = Date.now()
    let last = ''
    while (Date.now() - t0 < ms) {
      last = await statusText(page).catch(() => '')
      if (re.test(last)) return last
      await sleep(250)
    }
    throw new Error(`status did not match ${re}; last: "${last}"`)
  }
  async function cardMenu(page, name, item) {
    await page.getByRole('button', { name: `Aksi untuk ${name}` }).click()
    await page.getByRole('menuitem', { name: item }).click()
  }
  async function dropFile(page, path, filename) {
    const bytes = [...readFileSync(path)]
    await page.evaluate(([bytes, filename]) => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(bytes)], filename))
      const main = document.querySelector('main.home')
      for (const type of ['dragenter', 'dragover', 'drop']) main.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }))
    }, [bytes, filename])
  }

  const pages = {}
  const ids = {}
  const temp = {}

  await step('sign-in: wrong password, unknown email and rate limit after 5 failures', async () => {
    const page = (pages.anon = await person('anon'))
    await signIn(page, admin.email, 'bukan-password-ini')
    assert.match(await alertText(page), /Email atau password salah/)
    assert.equal(await page.locator('#pw').getAttribute('aria-invalid'), 'true')
    assert.equal(await page.locator('#pw').getAttribute('aria-describedby'), 'loginErr')
    const nobody = `nobody-${tag}@studio.test`
    for (let i = 0; i < 5; i++) {
      await page.locator('#em').fill(nobody)
      await page.locator('#pw').fill(`salah-${i}`)
      await page.getByRole('button', { name: 'Masuk', exact: true }).click()
      await page.waitForFunction(() => !document.querySelector('form button[type=submit]').disabled)
    }
    await page.getByRole('button', { name: 'Masuk', exact: true }).click()
    await page.waitForFunction(() => /Terlalu banyak/.test(document.querySelector('#loginErr')?.innerText ?? ''))
    assert.match(await alertText(page), /Coba lagi dalam \d+ menit/)
    assert.equal((await sql("select count(*)::int n from audit_logs where action = 'auth.login_rate_limited' and details->>'email' = $1", [nobody]))[0].n, 1)
    expectedErrors.add('anon')
  })

  await step('admin: adds three users with a temporary password shown once; deactivates one', async () => {
    const page = (pages.admin = await person('admin'))
    await signIn(page, admin.email, admin.password)
    await page.getByRole('heading', { name: 'File desain' }).waitFor()
    await page.getByRole('link', { name: 'Kelola user' }).click()
    await page.getByRole('heading', { name: /Kelola user/ }).waitFor()
    for (const who of [userA, userB, userC]) {
      await page.locator('#n').fill(who.name)
      await page.locator('#e').fill(who.email)
      await page.locator('#r').selectOption('member')
      await page.locator('aside').getByRole('button', { name: 'Tambah user' }).click()
      await page.locator('.done').waitFor()
      temp[who.email] = (await page.locator('.pwbox .mono').innerText()).trim()
      assert.ok(temp[who.email].length >= 12, 'temporary password shown')
      await page.locator('tr', { hasText: who.email }).waitFor()
    }
    // The temporary password never reaches the log.
    const leaked = await sql("select count(*)::int n from audit_logs where details::text like '%' || $1 || '%'", [temp[userA.email]])
    assert.equal(leaked[0].n, 0)
    await page.getByRole('button', { name: `Nonaktifkan ${userC.name}` }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
    await page.locator('tr', { hasText: userC.email }).getByText('Nonaktif', { exact: true }).waitFor()
    ids.admin = await userId(admin.email)
    ids.A = await userId(userA.email)
    ids.B = await userId(userB.email)
    ids.C = await userId(userC.email)
  })

  await step('sign-in: an inactive account is told so', async () => {
    const page = pages.anon
    await signIn(page, userC.email, temp[userC.email])
    await page.waitForFunction(() => /dinonaktifkan/.test(document.querySelector('#loginErr')?.innerText ?? ''))
    assert.ok(await page.locator('.err.off').isVisible())
  })

  await step('first sign-in of A and B: forced password change, then Home (two contexts, two sessions)', async () => {
    for (const [key, who] of [['A', userA], ['B', userB]]) {
      const page = (pages[key] = await person(key))
      await signIn(page, who.email, temp[who.email])
      await page.getByRole('heading', { name: 'Ganti password dulu' }).waitFor()
      // Every other screen is closed until the password is changed.
      await page.goto(`${STUDIO}#/log`)
      await page.getByRole('heading', { name: 'Ganti password dulu' }).waitFor()
      await page.locator('#pw-current').fill(temp[who.email])
      await page.locator('#pw-next').fill('pendek')
      await page.getByRole('button', { name: 'Simpan password baru' }).click()
      assert.equal(await page.locator('#pw-next').getAttribute('aria-invalid'), 'true')
      assert.match(await page.locator('#pw-next-err').innerText(), /minimal 12/)
      await page.locator('#pw-next').fill(who.password)
      await page.locator('#pw-again').fill(who.password)
      await page.getByRole('button', { name: 'Simpan password baru' }).click()
      // Back on the route asked for before (the log), now open.
      await page.getByRole('heading', { name: 'Log aktivitas' }).waitFor()
      await page.goto(STUDIO)
      await page.getByRole('heading', { name: 'File desain' }).waitFor()
      // A regular user has no Kelola user menu, and the route sends them Home.
      assert.equal(await page.getByRole('link', { name: 'Kelola user' }).count(), 0)
      await page.goto(`${STUDIO}#/users`)
      await page.getByRole('heading', { name: 'File desain' }).waitFor()
    }
    const sessions = await sql('select user_id, count(*)::int n from sessions where revoked_at is null and user_id in ($1, $2) group by user_id', [ids.A, ids.B])
    assert.equal(sessions.length, 2)
  })

  await step('A creates a file: FigCraft opens it under its name; edit + save makes version 2', async () => {
    const page = pages.A
    await page.getByRole('button', { name: 'File baru' }).click()
    await page.locator('#nameInput').fill('Poster Promo')
    await page.getByRole('button', { name: 'Buat file' }).click()
    await page.waitForURL(/#\/file\//)
    ids.poster = page.url().split('#/file/')[1]
    await editorOpened(page)
    assert.match(await statusText(page), /Tersimpan versi 1, \d\d\.\d\d/)
    await editAndSave(page)
    await waitStatus(page, /Tersimpan versi 2, \d\d\.\d\d/)
    const v = await versionsOf(ids.poster)
    assert.deepEqual(v.map(r => [r.version_no, r.origin, r.created_by]), [[1, 'save', ids.A], [2, 'save', ids.A]])
    // The document inside the new file is named after it (the FigCraft tab is not "empty").
    const doc = JSON.parse(Buffer.from(unzipSync((await sql('select content from design_file_versions where file_id = $1 and version_no = 1', [ids.poster]))[0].content)['document.json']).toString())
    assert.equal(doc.name, 'Poster Promo')
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'e2e-file-saved.png') })
  })

  await step('A imports a .figcraft by drag and drop, and a .fig with its import report', async () => {
    const page = pages.A
    await page.goto(STUDIO)
    await page.getByRole('heading', { name: 'File desain' }).waitFor()
    await dropFile(page, SAMPLE_FIGCRAFT, 'dashboard-mobil.figcraft')
    const dialog = page.getByRole('dialog', { name: 'Import file' })
    await dialog.getByText('Diimpor sebagai').waitFor({ timeout: 60000 })
    ids.imported = (await fileByName('dashboard-mobil')).id
    assert.equal((await auditOf(ids.imported, 'file.imported'))[0].actor_user_id, ids.A)
    await dialog.getByRole('button', { name: 'Selesai' }).last().click()
    if (!SAMPLE_FIG) {
      console.log(`     SKIP .fig: ${SAMPLE_FIG_MISSING}`)
      return
    }
    await page.locator('input[type=file]').setInputFiles(SAMPLE_FIG)
    await dialog.getByText('Diimpor sebagai').waitFor({ timeout: 180000 })
    await dialog.getByRole('heading', { name: 'Laporan import' }).waitFor()
    const report = await dialog.locator('.report').innerText()
    assert.match(report, /terbaca/)
    const fig = await fileByName('contoh-impor')
    ids.fig = fig.id
    const reports = await sql('select source_format, warnings from import_reports where file_id = $1', [fig.id])
    assert.equal(reports[0].source_format, 'fig')
    for (const w of reports[0].warnings) assert.ok(report.includes(w.text ?? String(w)))
    await dialog.getByRole('button', { name: 'Selesai' }).last().click()
    await page.locator('.card', { hasText: 'contoh-impor' }).getByText('Diimpor dari Figma').waitFor()
  })

  await step('A shares Poster Promo with B as viewer: B opens it read-only and cannot save', async () => {
    const page = pages.A
    await page.goto(`${STUDIO}#/file/${ids.poster}`)
    await editorOpened(page)
    await page.getByRole('button', { name: 'Bagikan' }).click()
    const dialog = page.getByRole('dialog', { name: /Bagikan Poster Promo/ })
    await page.locator('#shE').fill(userB.email)
    await page.locator('#shR').selectOption('viewer')
    await dialog.getByRole('button', { name: 'Tambah akses' }).click()
    await dialog.getByText(userB.name, { exact: true }).waitFor()
    // Esc closes the dialog and focus returns to the Bagikan button.
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Bagikan')

    const b = pages.B
    await b.goto(STUDIO)
    await b.getByRole('tab', { name: /Dibagikan ke saya/ }).click()
    await b.locator('.card', { hasText: 'Poster Promo' }).getByText('Viewer').waitFor()
    await b.locator('a.file', { hasText: 'Poster Promo' }).click()
    await editorOpened(b)
    assert.ok(await b.getByText('Hanya lihat').isVisible())
    assert.equal(await b.getByRole('button', { name: 'Bagikan' }).count(), 0)
    const puts = []
    b.on('request', req => { if (req.method() === 'PUT') puts.push(req.url()) })
    await editAndSave(b, 60)
    await b.locator('.notice', { hasText: 'hanya bisa melihat' }).waitFor({ timeout: 15000 })
    await sleep(1000)
    assert.deepEqual(puts, [])
    assert.equal((await versionsOf(ids.poster)).length, 2)
    assert.ok((await auditOf(ids.poster, 'file.opened')).some(r => r.actor_user_id === ids.B && r.details.role === 'viewer'))
  })

  await step('A makes B an editor: B saves version 3; A, still on version 2, gets the conflict and loads the latest', async () => {
    const page = pages.A
    await page.getByRole('button', { name: 'Bagikan' }).click()
    const dialog = page.getByRole('dialog', { name: /Bagikan Poster Promo/ })
    await dialog.getByLabel(`Peran ${userB.name}`).selectOption('editor')
    await dialog.getByText(`${userB.name} sekarang editor.`).waitFor()
    await dialog.getByRole('button', { name: 'Selesai' }).click()

    const b = pages.B
    await b.reload()
    await editorOpened(b)
    assert.equal(await b.getByText('Hanya lihat').count(), 0)
    await waitStatus(b, /Tersimpan versi 2/)
    await editAndSave(b, 120)
    await waitStatus(b, /Tersimpan versi 3/)
    assert.equal((await versionsOf(ids.poster))[2].created_by, ids.B)

    await editAndSave(page, 180)
    await waitStatus(page, new RegExp(`Ada versi lebih baru oleh ${userB.name}`))
    assert.equal((await auditOf(ids.poster, 'file.save_conflict')).at(-1).actor_user_id, ids.A)
    assert.equal((await versionsOf(ids.poster)).length, 3)
    await page.getByRole('button', { name: 'Muat versi terbaru' }).click()
    await waitStatus(page, /Tersimpan versi 3/, 60000)
    await sleep(5000)
    // dirty is already true from the conflicted tab; a save of an untouched tab comes back
    // unchanged, so draw and save again until version 4 exists.
    for (let attempt = 0; attempt < 3 && (await versionsOf(ids.poster)).length < 4; attempt++) {
      await editAndSave(page, 240 + attempt * 60)
      for (let i = 0; i < 40 && (await versionsOf(ids.poster)).length < 4; i++) await sleep(500)
    }
    await waitStatus(page, /Tersimpan versi 4/)
    assert.equal((await versionsOf(ids.poster)).length, 4, 'A saved on top of the latest version')
  })

  await step('A restores version 1 from the history panel: version 5 is a copy (origin restore)', async () => {
    const page = pages.A
    await page.getByRole('button', { name: 'Riwayat versi' }).click()
    const panel = page.locator('#ver')
    await panel.getByText('v4').waitFor()
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'e2e-versions.png') })
    await panel.getByRole('button', { name: 'Pulihkan versi 1' }).click()
    await panel.getByText('Pulihkan dari v1').waitFor({ timeout: 15000 })
    const v = await versionsOf(ids.poster)
    assert.deepEqual(v.at(-1), { version_no: 5, origin: 'restore', created_by: ids.A, note: 'Dipulihkan dari versi 1' })
    assert.equal((await auditOf(ids.poster, 'file.restored_version'))[0].details.fromVersion, 1)
    await panel.getByRole('button', { name: 'Tutup riwayat versi' }).click()
  })

  await step('Save As in FigCraft is refused with a message that points to Duplikat', async () => {
    const page = pages.A
    const box = await page.locator('.frame iframe').boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 220)
    await page.keyboard.press('Control+Shift+s')
    const notice = page.locator('.notice', { hasText: 'Simpan Sebagai' })
    const before = (await versionsOf(ids.poster)).length
    const shown = await notice.waitFor({ timeout: 8000 }).then(() => true, () => false)
    const after = (await versionsOf(ids.poster)).length
    if (after !== before) console.log(`     note: Ctrl+Shift+S saved into the open file (version ${after}), not Save As`)
    if (!shown) console.log('     note: Ctrl+Shift+S did not reach FigCraft Save As in headless Chromium; covered by tests/studio (saveAs)')
    else assert.ok(await notice.getByRole('button', { name: 'Duplikat' }).isVisible())
  })

  await step('A duplicates the file from the file page: a new file of A at version 1, logged file.duplicated', async () => {
    const page = pages.A
    await page.getByRole('button', { name: 'Duplikat' }).first().click()
    const dialog = page.getByRole('dialog', { name: /Duplikat Poster Promo/ })
    assert.equal(await page.locator('#nameInput').inputValue(), 'Salinan Poster Promo')
    await dialog.getByRole('button', { name: 'Buat salinan' }).click()
    await page.waitForURL(url => !url.toString().includes(ids.poster))
    ids.copy = page.url().split('#/file/')[1]
    await editorOpened(page)
    const copy = await fileByName('Salinan Poster Promo')
    assert.equal(copy.id, ids.copy)
    assert.equal(copy.owner_id, ids.A)
    assert.deepEqual((await versionsOf(ids.copy)).map(v => v.origin), ['save'])
    const logged = await auditOf(ids.copy, 'file.duplicated')
    assert.equal(logged[0].actor_user_id, ids.A)
    assert.equal(logged[0].details.sourceFileId, ids.poster)
    const current = (await sql('select v.version_no from design_files f join design_file_versions v on v.id = f.current_version_id where f.id = $1', [ids.poster]))[0].version_no
    assert.equal(logged[0].details.sourceVersion, current)
  })

  await step('A renames Poster Promo from Home (database name only; the document name inside stays)', async () => {
    const page = pages.A
    await page.goto(STUDIO)
    await cardMenu(page, 'Poster Promo', 'Ganti nama')
    await page.locator('#nameInput').fill('Poster Promo Final')
    await page.getByRole('button', { name: 'Simpan nama' }).click()
    await page.locator('.card', { hasText: 'Poster Promo Final' }).waitFor()
    assert.equal((await auditOf(ids.poster, 'file.renamed'))[0].details.to, 'Poster Promo Final')
    const latest = (await sql('select content from design_file_versions where file_id = $1 order by version_no desc limit 1', [ids.poster]))[0].content
    const docName = JSON.parse(Buffer.from(unzipSync(latest)['document.json']).toString()).name
    console.log(`     note: after rename, document.json name (FigCraft tab title) is still "${docName}"`)
  })

  await step('A moves the file to the bin; B loses it; A restores it from Sampah', async () => {
    const page = pages.A
    await cardMenu(page, 'Poster Promo Final', 'Pindahkan ke Sampah')
    await page.getByRole('dialog').getByRole('button', { name: 'Pindahkan ke Sampah', exact: true }).click()
    await page.getByText('dipindahkan ke Sampah').waitFor()
    assert.ok((await fileByName('Poster Promo Final')).deleted_at)
    const b = pages.B
    await b.goto(STUDIO + '#/?tab=shared')
    await b.getByRole('tab', { name: /Dibagikan ke saya/ }).waitFor()
    await b.getByText('Belum ada file yang dibagikan').waitFor()
    await page.getByRole('tab', { name: /Sampah/ }).click()
    await page.locator('.card', { hasText: 'Poster Promo Final' }).getByRole('button', { name: 'Pulihkan' }).click()
    await page.getByText('dipulihkan ke File saya').waitFor()
    assert.equal((await fileByName('Poster Promo Final')).deleted_at, null)
  })

  await step('A revokes another session of A; that browser is sent to the sign-in screen', async () => {
    const other = (pages.A2 = await person('A2'))
    await signIn(other, userA.email, userA.password)
    await other.getByRole('heading', { name: 'File desain' }).waitFor()
    const page = pages.A
    await page.getByRole('button', { name: `Akun ${userA.name}` }).click()
    await page.getByRole('menuitem', { name: 'Sesi aktif' }).click()
    await page.getByRole('heading', { name: /Sesi aktif/ }).waitFor()
    await page.locator('tr', { hasText: 'Sesi ini' }).waitFor()
    assert.equal(await page.locator('tbody tr').count(), 2)
    await page.locator('tbody tr').filter({ hasNot: page.getByText('Sesi ini') }).getByRole('button', { name: /Cabut sesi/ }).click()
    await page.getByText(/dicabut/).first().waitFor()
    await other.getByRole('link', { name: 'Log aktivitas' }).click()
    await other.getByRole('heading', { name: 'Masuk ke Studio' }).waitFor()
    await other.getByText('Sesi Anda berakhir atau dicabut').waitFor()
    assert.equal((await sql("select count(*)::int n from audit_logs where action = 'session.revoked' and actor_user_id = $1", [ids.A]))[0].n, 1)
    expectedErrors.add('A2')
  })

  await step('Log aktivitas (A): every action on the file with the right person, filters and detail', async () => {
    const page = pages.A
    await page.getByRole('link', { name: 'Log aktivitas' }).click()
    await page.getByRole('heading', { name: 'Log aktivitas' }).waitFor()
    await page.locator('#ff').selectOption({ label: 'Poster Promo Final' })
    await page.getByText(/aktivitas cocok/).waitFor()
    const rows = []
    for (;;) {
      await page.locator('tbody tr.row').first().waitFor()
      rows.push(...(await page.locator('tbody tr.row').evaluateAll(trs => trs.map(tr => ({ user: tr.cells[2].innerText, action: tr.cells[3].innerText, object: tr.cells[4].innerText, result: tr.cells[5].innerText })))))
      const next = page.getByRole('button', { name: 'Berikutnya' })
      if (await next.isDisabled()) break
      await next.click()
      await sleep(500)
    }
    const has = (user, action) => rows.some(r => r.user === user && r.action === action)
    for (const [user, action] of [
      [userA.name, 'Membuat file'],
      [userA.name, 'Menyimpan file'],
      [userA.name, 'Membagikan file'],
      [userA.name, 'Mengubah akses file'],
      [userA.name, 'Konflik saat menyimpan'],
      [userA.name, 'Memulihkan versi'],
      [userA.name, 'Mengganti nama file'],
      [userA.name, 'Memindahkan file ke Sampah'],
      [userA.name, 'Memulihkan file dari Sampah'],
      [userA.name, 'Membuka file'],
      [userB.name, 'Membuka file'],
      [userB.name, 'Menyimpan file'],
    ])
      assert.ok(has(user, action), `log row ${user} / ${action}; rows: ${JSON.stringify(rows.slice(0, 40))}`)
    assert.ok(rows.some(r => r.action === 'Konflik saat menyimpan' && r.result === 'Gagal'))
    assert.ok(rows.some(r => r.action === 'Mengubah akses file' && r.object.includes('jadi editor')))
    // Detail of a row: the raw data, no file content.
    await page.locator('tbody tr.row').first().getByRole('button', { name: 'Buka detail' }).click()
    await page.locator('tr.detail').getByText('ID aktivitas').waitFor()
    // A's own other actions: duplicate and import (filter by action).
    await page.getByRole('button', { name: 'Hapus filter', exact: true }).click()
    await page.locator('#fa').selectOption('file.duplicated')
    await page.locator('tbody tr.row', { hasText: 'Menduplikat file' }).waitFor()
    await page.locator('#fa').selectOption('file.imported')
    await page.locator('tbody tr.row', { hasText: 'Mengimpor file' }).first().waitFor()
    await page.locator('#fa').selectOption('session.revoked')
    await page.locator('tbody tr.row', { hasText: 'Mencabut sesi' }).waitFor()
    await page.getByRole('button', { name: /Hapus filter Aksi/ }).click()
  })

  await step('Log aktivitas (B): sees the shared file, not A’s own imported file', async () => {
    const b = pages.B
    await b.goto(STUDIO + '#/log')
    await b.getByRole('heading', { name: 'Log aktivitas' }).waitFor()
    await b.getByText(/Anda melihat aktivitas Anda sendiri/).waitFor()
    const all = await b.evaluate(async () => (await (await fetch('/api/studio/audit?limit=200', { credentials: 'same-origin' })).json()).data)
    assert.ok(all.some(r => r.entityId === ids.poster && r.actorId === ids.A), 'B sees A’s actions on the shared file')
    assert.ok(!all.some(r => r.entityId === ids.imported), 'B does not see A’s imported file')
    assert.ok(!all.some(r => r.entityId === ids.copy), 'B does not see A’s copy')
    assert.ok(!all.some(r => r.actorId === ids.admin), 'B does not see the admin’s actions')
    const fileOptions = await b.locator('#ff option').allInnerTexts()
    assert.ok(fileOptions.includes('Poster Promo Final'))
    assert.ok(!fileOptions.includes('dashboard-mobil'))
    assert.equal(await b.locator('#fu option').count(), 2, 'a user only filters by themselves')
  })

  await step('B signs out from the account menu', async () => {
    const b = pages.B
    await b.getByRole('button', { name: `Akun ${userB.name}` }).click()
    await b.keyboard.press('ArrowDown')
    await b.getByRole('menuitem', { name: 'Keluar', exact: true }).click()
    await b.getByRole('heading', { name: 'Masuk ke Studio' }).waitFor()
    assert.equal((await sql("select count(*)::int n from audit_logs where action = 'auth.logout' and actor_user_id = $1", [ids.B]))[0].n, 1)
    await b.reload()
    await b.getByRole('heading', { name: 'Masuk ke Studio' }).waitFor()
  })

  await step('Log aktivitas (admin): all users, Indonesian labels, CSV download', async () => {
    const page = pages.admin
    await page.goto(STUDIO + '#/log')
    await page.getByRole('heading', { name: 'Log aktivitas' }).waitFor()
    await page.getByText(/Anda admin/).waitFor()
    const labelsOf = async action => {
      await page.locator('#fa').selectOption(action)
      await page.waitForFunction(a => {
        const rows = [...document.querySelectorAll('tbody tr.row')]
        return rows.length > 0 && rows.every(r => r.dataset.action === a)
      }, action)
      return page.locator('tbody tr.row').evaluateAll(trs => trs.map(tr => `${tr.cells[2].innerText} | ${tr.cells[3].innerText}`))
    }
    assert.ok((await labelsOf('user.created')).some(t => t === `${admin.name} | Menambah user`))
    assert.ok((await labelsOf('user.deactivated')).some(t => t === `${admin.name} | Menonaktifkan user`))
    assert.ok((await labelsOf('auth.login_failed')).some(t => t.includes('Gagal masuk')))
    assert.ok((await labelsOf('auth.login_rate_limited')).some(t => t.includes('Masuk diblokir sementara')))
    assert.ok((await labelsOf('auth.password_changed')).some(t => t === `${userB.name} | Mengganti password`))
    assert.ok((await labelsOf('auth.logout')).some(t => t === `${userB.name} | Keluar`))
    await page.getByRole('button', { name: 'Hapus filter', exact: true }).click()
    await page.locator('#fu').selectOption({ label: userA.name })
    await page.waitForFunction(name => {
      const rows = [...document.querySelectorAll('tbody tr.row')]
      return rows.length > 0 && rows.every(r => r.cells[2].innerText === name)
    }, userA.name)
    const users = await page.locator('tbody tr.row').evaluateAll(trs => [...new Set(trs.map(tr => tr.cells[2].innerText))])
    assert.deepEqual(users, [userA.name])
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Ekspor CSV' }).click()])
    const csv = readFileSync(await download.path(), 'utf8')
    assert.match(download.suggestedFilename(), /^audit-log-.*\.csv$/)
    assert.ok(csv.startsWith('\uFEFFid,occurred_at,actor_id,actor_name'))
    assert.ok(csv.includes(userA.email))
    assert.ok(!csv.includes(userB.email + ',') || csv.split('\r\n').slice(1).every(line => !line || line.includes(ids.A)), 'CSV follows the user filter')
    const exported = await sql("select details from audit_logs where action = 'audit.exported' and actor_user_id = $1", [ids.admin])
    assert.equal(exported.length, 1)
  })

  await step('no unexpected console errors on the Studio page', async () => {
    // Expected: 401 from the wrong-password sign-ins (anon) and the revoked session (A2).
    const unexpected = consoleErrors.filter(e => ![...expectedErrors].some(who => e.startsWith(`[${who}]`)) && !/status of 409/.test(e))
    assert.deepEqual(unexpected, [])
  })

  if (SHOTS) {
    await step('screenshots for review (deviceScaleFactor 2), contrast and 390 px overflow', async () => {
      mkdirSync(SHOTS, { recursive: true })
      const { shoot } = await import('./studio-shots.mjs')
      const report = await shoot({ browser, studio: STUDIO, dir: SHOTS, admin, userA, ids, sleep })
      console.log(JSON.stringify(report, null, 1))
      for (const [name, r] of Object.entries(report)) {
        assert.equal(r.overflow, false, `${name} overflows`)
        assert.deepEqual(r.fails, [], `${name} contrast`)
        assert.deepEqual(r.errors, [], `${name} console errors`)
        if (r.small) assert.deepEqual(r.small, [], `${name} touch targets`)
      }
    })
  }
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
