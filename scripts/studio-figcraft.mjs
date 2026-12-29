#!/usr/bin/env node
// Puts the FigCraft web build that Studio embeds (host mode, v0.20+) into studio-dist/figcraft/,
// which is gitignored: the wasm is about 26 MB and never goes into git. Vite serves that folder at
// /figcraft-studio/ (scripts/lib/studio-figcraft-serve.mjs), on the same origin as Studio.
//
//   node scripts/studio-figcraft.mjs                 download the version pinned in hosting/studio-figcraft.tsv
//   node scripts/studio-figcraft.mjs --check         only check what is installed (exit 1 if missing or wrong)
//   node scripts/studio-figcraft.mjs --from <dir>    copy a local build (trunk build --release output)
//
// Downloads come only from the official GitHub release of storytold/figcraft (curl, else gh). The
// zip, the .js and the .wasm are checked against the SHA-256 pinned in hosting/studio-figcraft.tsv;
// any mismatch stops the script and leaves the installed copy untouched. No mirrors.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'

const UPSTREAM = 'storytold/figcraft'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'studio-dist', 'figcraft')
const stampFile = join(outDir, '.studio-figcraft.json')

const die = msg => {
  console.error(`studio-figcraft: ${msg}`)
  process.exit(1)
}
const sha256 = buf => createHash('sha256').update(buf).digest('hex')

function readPin() {
  const lines = readFileSync(join(root, 'hosting', 'studio-figcraft.tsv'), 'utf8').trim().split('\n')
  const head = lines[0].split('\t')
  const row = lines[lines.length - 1].split('\t')
  const pin = Object.fromEntries(head.map((key, i) => [key, row[i]]))
  if (!/^\d+\.\d+\.\d+/.test(pin.version ?? '')) die('hosting/studio-figcraft.tsv has no version row')
  return pin
}

/** The js and wasm that index.html loads, so a build is checked the same way wherever it came from. */
function assetsOf(dir) {
  const html = readFileSync(join(dir, 'index.html'), 'utf8')
  const js = readdirSync(dir).filter(n => /^figcraft-web-[0-9a-f]+\.js$/.test(n))
  const wasm = readdirSync(dir).filter(n => /^figcraft-web-[0-9a-f]+_bg\.wasm$/.test(n))
  if (js.length !== 1) die(`expected one figcraft-web-<hash>.js in ${dir}, found ${js.length}`)
  if (wasm.length !== 1) die(`expected one figcraft-web-<hash>_bg.wasm in ${dir}, found ${wasm.length}`)
  if (!html.includes(`./${js[0]}`) || !html.includes(`./${wasm[0]}`)) die(`index.html in ${dir} does not load ${js[0]} and ${wasm[0]}`)
  return { js: js[0], wasm: wasm[0] }
}

function check({ quiet = false } = {}) {
  if (!existsSync(stampFile)) return { ok: false, why: 'not installed' }
  const stamp = JSON.parse(readFileSync(stampFile, 'utf8'))
  for (const [name, want] of [[stamp.js, stamp.jsSha256], [stamp.wasm, stamp.wasmSha256]]) {
    const file = join(outDir, name)
    if (!existsSync(file)) return { ok: false, why: `${name} is missing` }
    if (sha256(readFileSync(file)) !== want) return { ok: false, why: `${name} does not match its SHA-256` }
  }
  if (!quiet) console.log(`studio-dist/figcraft: FigCraft ${stamp.version} (${stamp.source}), ${stamp.wasm} ${stamp.wasmBytes} bytes`)
  return { ok: true, stamp }
}

/** Replaces studio-dist/figcraft with dir in one rename, so a failed run never leaves half a build. */
function install(dir, stamp) {
  writeFileSync(join(dir, '.studio-figcraft.json'), `${JSON.stringify(stamp, null, 2)}\n`)
  mkdirSync(dirname(outDir), { recursive: true })
  const old = `${outDir}.old-${process.pid}`
  if (existsSync(outDir)) renameSync(outDir, old)
  renameSync(dir, outDir)
  rmSync(old, { recursive: true, force: true })
}

function download(pin, tmp) {
  const zip = `figcraft-web-${pin.version}.zip`
  const url = `https://github.com/${UPSTREAM}/releases/download/v${pin.version}/${zip}`
  const dest = join(tmp, zip)
  console.log(`==> Downloading ${url}`)
  try {
    execFileSync('curl', ['-fsSL', '--retry', '3', '-o', dest, url], { stdio: ['ignore', 'inherit', 'inherit'] })
  } catch {
    try {
      execFileSync('gh', ['release', 'download', `v${pin.version}`, '-R', UPSTREAM, '-p', zip, '-D', tmp], { stdio: 'inherit' })
    } catch {
      die(`download failed from ${url}. Stopping (no mirrors). Use --from <dir> with a local build instead.`)
    }
  }
  const buf = readFileSync(dest)
  const got = sha256(buf)
  if (got !== pin.zip_sha256) die(`${zip} SHA-256 is ${got}, pinned ${pin.zip_sha256}. Stopping.`)
  console.log(`    sha256 ${got} (matches the pin)`)
  return { buf, top: `figcraft-web-${pin.version}/` }
}

function extract(buf, top, into) {
  const files = unzipSync(new Uint8Array(buf))
  let count = 0
  for (const [name, data] of Object.entries(files)) {
    if (!name.startsWith(top) || name.endsWith('/')) continue
    const rel = name.slice(top.length)
    if (rel.split('/').some(part => part === '..' || part === '')) die(`unsafe path in zip: ${name}`)
    mkdirSync(dirname(join(into, rel)), { recursive: true })
    writeFileSync(join(into, rel), data)
    count++
  }
  if (!existsSync(join(into, 'index.html'))) die(`zip has no ${top}index.html`)
  return count
}

function fromRelease() {
  const pin = readPin()
  const current = check({ quiet: true })
  if (current.ok && current.stamp.source === 'release' && current.stamp.version === pin.version && current.stamp.wasmSha256 === pin.wasm_sha256) {
    check()
    console.log('    already installed, nothing to do')
    return
  }
  const tmp = mkdtempSync(join(tmpdir(), 'studio-figcraft-'))
  try {
    const { buf, top } = download(pin, tmp)
    const dir = join(tmp, 'build')
    mkdirSync(dir)
    console.log(`==> Extracting ${extract(buf, top, dir)} files`)
    const { js, wasm } = assetsOf(dir)
    if (js !== pin.js || wasm !== pin.wasm) die(`zip holds ${js} and ${wasm}, pinned ${pin.js} and ${pin.wasm}`)
    const jsSha = sha256(readFileSync(join(dir, js)))
    const wasmBuf = readFileSync(join(dir, wasm))
    if (jsSha !== pin.js_sha256) die(`${js} SHA-256 is ${jsSha}, pinned ${pin.js_sha256}`)
    if (sha256(wasmBuf) !== pin.wasm_sha256) die(`${wasm} does not match its pinned SHA-256`)
    if (String(wasmBuf.length) !== pin.wasm_bytes) die(`${wasm} is ${wasmBuf.length} bytes, pinned ${pin.wasm_bytes}`)
    install(dir, {
      version: pin.version, source: 'release', zipSha256: pin.zip_sha256,
      js, jsSha256: jsSha, wasm, wasmSha256: pin.wasm_sha256, wasmBytes: wasmBuf.length,
    })
    check()
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

function fromDir(src) {
  if (!src || !existsSync(join(src, 'index.html'))) die(`--from needs a folder with index.html (got ${src ?? 'nothing'})`)
  const { js, wasm } = assetsOf(src)
  const tmp = mkdtempSync(join(tmpdir(), 'studio-figcraft-'))
  try {
    const dir = join(tmp, 'build')
    cpSync(src, dir, { recursive: true, filter: from => !from.endsWith('.studio-figcraft.json') })
    const wasmBuf = readFileSync(join(dir, wasm))
    install(dir, {
      version: 'local', source: `local build (${src})`, zipSha256: null,
      js, jsSha256: sha256(readFileSync(join(dir, js))), wasm, wasmSha256: sha256(wasmBuf), wasmBytes: statSync(join(dir, wasm)).size,
    })
    console.log('    copied a local build: not checked against the pin in hosting/studio-figcraft.tsv')
    check()
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

const args = process.argv.slice(2)
if (args.includes('--check')) {
  const result = check()
  if (!result.ok) die(`studio-dist/figcraft: ${result.why}. Run: npm run studio:figcraft`)
} else if (args.includes('--from')) {
  fromDir(args[args.indexOf('--from') + 1])
} else if (args.length === 0) {
  fromRelease()
} else {
  die('usage: node scripts/studio-figcraft.mjs [--check | --from <dir>]')
}
