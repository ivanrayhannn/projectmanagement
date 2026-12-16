#!/usr/bin/env node
// Headless smoke test for the FigCraft web build (Playwright + Chromium).
//
//   node scripts/smoke.mjs [base-url] [--webgl]
//       base-url  default http://127.0.0.1:8767/figcraft/ (start it first: node scripts/serve.mjs)
//       --webgl   skip the default renderer and go straight to ?webgl on SwiftShader
//
// 1. Loads the page with the browser's default renderer. When that gives no working
//    renderer (headless Chromium usually has no WebGPU adapter), reloads with ?webgl on
//    SwiftShader (software WebGL2).
// 2. Draws a rectangle with the R tool, checks it appeared, presses Ctrl+Z and checks the page is
//    back to its starting state.
// 3. Fails on any console error or uncaught exception.
//
// v0.10.0 has no page API to read the document (window.figcraft arrived later), and the whole UI
// is drawn on one canvas, so "appeared" and "gone" are pixel comparisons against the starting
// screenshot: the canvas area, the Layers panel and the properties panel must all change when the
// rectangle exists and all match the start again after undo. Screenshots go to smoke-output/.

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const forceWebgl = args.includes('--webgl');
const base = args.find((a) => !a.startsWith('--')) ?? 'http://127.0.0.1:8767/figcraft/';
const outDir = 'smoke-output';
mkdirSync(outDir, { recursive: true });

const VIEW = { width: 1440, height: 900 };
// Regions of the 1440×900 layout (see smoke-output/0-start.png).
const REGIONS = {
  canvas: { x: 300, y: 50, w: 890, h: 770 },
  layers: { x: 60, y: 200, w: 230, h: 200 },
  properties: { x: 1205, y: 140, w: 230, h: 360 },
};
const RECT = { from: { x: 640, y: 330 }, to: { x: 860, y: 500 } };
const NEUTRAL = { x: 1100, y: 760 }; // where the pointer rests before each screenshot
const CHANGED = 500; // pixels that must differ for "the rectangle is there"
const SAME = 50; // pixels allowed to differ for "back to the start"

function log(...a) {
  console.log(...a);
}

async function load(browser, url, label) {
  const page = await browser.newPage({ viewport: VIEW });
  const errors = [];
  let backend = null;
  page.on('console', (m) => {
    const t = m.text();
    const b = t.match(/wgpu backend (\w+)/);
    if (b) backend = b[1];
    if (m.type() === 'error') errors.push(`console.error: ${t}`);
  });
  page.on('pageerror', (e) => errors.push(`uncaught: ${e.message}`));
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()} (${r.failure()?.errorText})`));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`);
  });

  log(`[${label}] ${url}`);
  await page.goto(url, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => !document.getElementById('figcraft_loading') && window.wasmBindings, null, { timeout: 120_000 });
    await page.waitForFunction(() => true, null, { timeout: 1000 });
    for (let i = 0; i < 50 && !backend; i++) await page.waitForTimeout(100);
  } catch (e) {
    log(`[${label}] app did not start: ${e.message.split('\n')[0]}`);
  }
  const webgpu = await page.evaluate(async () => {
    if (!navigator.gpu) return 'no navigator.gpu';
    try {
      return (await navigator.gpu.requestAdapter()) ? 'adapter available' : 'navigator.gpu present, no adapter';
    } catch (e) {
      return `requestAdapter threw: ${e.message}`;
    }
  });
  log(`[${label}] WebGPU: ${webgpu}`);
  const noRenderer = await page.evaluate(() => /WebGPU|WebGL/i.test(document.body.innerText) && !document.getElementById('figcraft_canvas')?.width);
  log(`[${label}] wgpu backend: ${backend ?? 'none reported'}`);
  return { page, errors, backend: noRenderer ? null : backend };
}

async function settle(page) {
  await page.mouse.move(NEUTRAL.x, NEUTRAL.y);
  await page.waitForTimeout(1500);
}

// Number of pixels in `region` that differ by more than 24 in any channel.
async function diff(cmpPage, a, b, region) {
  return cmpPage.evaluate(async ({ a, b, region }) => {
    const img = async (b64) => {
      const i = new Image();
      i.src = `data:image/png;base64,${b64}`;
      await i.decode();
      const c = new OffscreenCanvas(i.width, i.height);
      const g = c.getContext('2d');
      g.drawImage(i, 0, 0);
      return g.getImageData(region.x, region.y, region.w, region.h).data;
    };
    const [x, y] = [await img(a), await img(b)];
    let n = 0;
    for (let k = 0; k < x.length; k += 4) {
      if (Math.abs(x[k] - y[k]) > 24 || Math.abs(x[k + 1] - y[k + 1]) > 24 || Math.abs(x[k + 2] - y[k + 2]) > 24) n++;
    }
    return n;
  }, { a: a.toString('base64'), b: b.toString('base64'), region });
}

async function shot(page, name) {
  const buf = await page.screenshot();
  writeFileSync(`${outDir}/${name}.png`, buf);
  return buf;
}

const failures = [];
const check = (ok, msg) => {
  log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!ok) failures.push(msg);
};

const sep = base.includes('?') ? '&' : '?';
let browser = await chromium.launch();
let run = forceWebgl ? { backend: null, errors: [] } : await load(browser, base, 'default renderer');
let mode = 'default';
if (!run.backend || run.errors.length) {
  if (run.errors.length) log(`[default renderer] errors: ${run.errors.join(' | ')}`);
  await browser.close();
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  run = await load(browser, `${base}${sep}webgl`, 'webgl + swiftshader');
  mode = 'webgl + swiftshader';
}

const { page, errors } = run;
let exitCode = 1;
try {
  check(!!run.backend, `app started (mode: ${mode}, wgpu backend: ${run.backend ?? 'none'})`);
  if (!run.backend) throw new Error('no working renderer: the GPU path is not usable in this environment');

  const cmp = await browser.newPage();
  // Focus the canvas without changing anything: click empty canvas with the move tool.
  await page.mouse.click(NEUTRAL.x, NEUTRAL.y);
  await settle(page);
  const start = await shot(page, '0-start');

  // Draw a rectangle: R, then drag.
  await page.keyboard.press('r');
  await page.waitForTimeout(300);
  await page.mouse.move(RECT.from.x, RECT.from.y);
  await page.mouse.down();
  await page.mouse.move(RECT.to.x, RECT.to.y, { steps: 12 });
  await page.mouse.up();
  await settle(page);
  const drawn = await shot(page, '1-rectangle');
  for (const [name, r] of Object.entries(REGIONS)) {
    const n = await diff(cmp, start, drawn, r);
    check(n >= CHANGED, `rectangle created: ${name} changed (${n} px differ, need ≥ ${CHANGED})`);
  }

  // Undo.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await settle(page);
  const undone = await shot(page, '2-undo');
  for (const [name, r] of Object.entries(REGIONS)) {
    const n = await diff(cmp, start, undone, r);
    check(n <= SAME, `undo: ${name} back to the start (${n} px differ, allowed ≤ ${SAME})`);
  }

  check(errors.length === 0, `no console errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  exitCode = failures.length ? 1 : 0;
} catch (e) {
  failures.push(e.message);
  log(`FAIL  ${e.message}`);
} finally {
  await browser.close();
}
log(`\nResult: ${failures.length ? `${failures.length} failed` : 'all passed'} (screenshots in ${outDir}/)`);
process.exit(exitCode);
