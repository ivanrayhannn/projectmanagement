// Review screenshots of the Studio screens (deviceScaleFactor 2), with the checks of the mockup
// review (mock-studio/shot.cjs): text contrast at least 4.5:1, no horizontal overflow at 390 px,
// targets of at least 44 px at 390 px, no em dash, no console errors. Called by
// studio-ui.e2e.mjs when STUDIO_SHOTS is set, after its flow has made users and files.

import { join } from 'node:path'

// Runs in the page: contrast of every visible text against its backdrop, overflow, small targets.
function audit() {
  const parse = s => { const m = s.match(/[\d.]+/g); return m ? m.map(Number) : null }
  const bgOf = el => {
    const stack = []
    for (let e = el; e; e = e.parentElement) {
      const v = parse(getComputedStyle(e).backgroundColor)
      if (v && (v[3] ?? 1) > 0) { stack.push(v); if ((v[3] ?? 1) >= 1) break }
    }
    let out = [30, 30, 30]
    for (let i = stack.length - 1; i >= 0; i--) { const v = stack[i]; const a = v[3] ?? 1; out = [0, 1, 2].map(k => v[k] * a + out[k] * (1 - a)) }
    return out
  }
  const lum = c => { const a = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2] }
  const items = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const seen = new Set()
  while (walker.nextNode()) {
    const t = walker.currentNode
    if (!t.textContent.trim()) continue
    const el = t.parentElement
    if (seen.has(el)) continue
    seen.add(el)
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue
    if (el.closest('[hidden],.sr,option,.skip')) continue
    const r = el.getBoundingClientRect()
    if (!r.width) continue
    const fg = parse(getComputedStyle(el).color).slice(0, 3)
    const bg = bgOf(el)
    const l1 = lum(fg); const l2 = lum(bg)
    items.push({ txt: t.textContent.trim().slice(0, 30), cr: +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2) })
  }
  const small = innerWidth < 500
    ? [...document.querySelectorAll('a,button,input,select')].filter(e => e.offsetParent && !e.closest('.sr') && !e.classList.contains('sr') && !e.classList.contains('skip') && e.type !== 'file')
      .map(e => { const r = e.getBoundingClientRect(); return r.height < 44 ? `${(e.getAttribute('aria-label') || e.textContent.trim()).slice(0, 24) || e.id}:${Math.round(r.height)}` : null }).filter(Boolean)
    : null
  return {
    min: items.length ? Math.min(...items.map(i => i.cr)) : null,
    fails: items.filter(i => i.cr < 4.5).slice(0, 8),
    overflow: document.documentElement.scrollWidth > innerWidth,
    sw: document.documentElement.scrollWidth,
    small,
    emdash: document.body.innerText.includes('\u2014'),
  }
}

export async function shoot({ browser, studio, dir, admin, userA, ids, sleep }) {
  const report = {}
  const contexts = {}
  async function signedIn(who, width, height) {
    const key = `${who.email}-${width}`
    if (contexts[key]) return contexts[key]
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await page.goto(studio)
    await page.locator('#em').fill(who.email)
    await page.locator('#pw').fill(who.password)
    await page.getByRole('button', { name: 'Masuk', exact: true }).click()
    await page.getByRole('heading', { name: 'File desain' }).waitFor()
    contexts[key] = page
    return page
  }
  async function capture(name, page, { full = false } = {}) {
    const errors = []
    const onConsole = m => { if (m.type() === 'error' && !m.location().url.includes('/figcraft-studio/')) errors.push(m.text()) }
    page.on('console', onConsole)
    await sleep(600)
    await page.screenshot({ path: join(dir, `${name}.png`), fullPage: full })
    report[name] = { ...(await page.evaluate(audit)), errors }
    page.off('console', onConsole)
  }

  // Login, signed out.
  const anon = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage()
  const anonErrors = []
  anon.on('console', m => { if (m.type() === 'error') anonErrors.push(m.text()) })
  await anon.goto(studio)
  await anon.locator('#em').waitFor()
  await capture('studio-login', anon)

  // Home of A (her files), then the account menu open.
  const a = await signedIn(userA, 1440, 900)
  await a.goto(`${studio}#/`)
  await a.locator('.card').first().waitFor()
  await capture('studio-home', a)

  // File page with FigCraft, share dialog, versions panel.
  await a.goto(`${studio}#/file/${ids.poster}`)
  await a.locator('.status.ok').waitFor({ timeout: 240000 })
  await sleep(6000)
  await capture('studio-file', a)
  await a.getByRole('button', { name: 'Bagikan' }).click()
  await a.getByRole('dialog').getByText('Pemilik').waitFor()
  await capture('studio-share', a)
  await a.keyboard.press('Escape')
  await a.getByRole('button', { name: 'Riwayat versi' }).click()
  await a.locator('#ver .v').first().waitFor()
  await capture('studio-versions', a)

  // Admin: users and log.
  const ad = await signedIn(admin, 1440, 900)
  await ad.goto(`${studio}#/users`)
  await ad.locator('tbody tr').nth(2).waitFor()
  // The File column counts the files each user owns (not in the bin).
  const owned = await ad.locator('tbody tr', { hasText: userA.email }).locator('td').nth(4).innerText()
  if (owned.trim() === '0') throw new Error(`Kelola user: File column of ${userA.name} is 0`)
  await capture('studio-users', ad)
  await ad.goto(`${studio}#/log`)
  await ad.locator('tbody tr.row').first().waitFor()
  await ad.locator('tbody tr.row').first().getByRole('button', { name: 'Buka detail' }).click()
  await capture('studio-log', ad)

  // 390 px: Home of A and the log, full page.
  const am = await signedIn(userA, 390, 844)
  await am.locator('.card').first().waitFor()
  await capture('studio-home-mobile', am, { full: true })
  const adm = await signedIn(admin, 390, 844)
  await adm.goto(`${studio}#/log`)
  await adm.locator('.m-list li').first().waitFor()
  await capture('studio-log-mobile', adm, { full: true })

  report['studio-login'].errors.push(...anonErrors)
  return report
}
