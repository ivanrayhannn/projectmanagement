import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The Figma .fig used by the import tests. No .fig is kept in the repo: it is made at test time by
// the FigCraft engine (.figcraft/bin/figcraft-cli, scripts/fetch-figcraft-cli.sh) from the sample
// design design/figcraft/dashboard-mobil/dashboard-mobil.figcraft (3 pages). STUDIO_TEST_FIG
// points at another .fig instead. Without either, the .fig tests skip and say why.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ENGINE = join(ROOT, '.figcraft/bin/figcraft-cli')
const SOURCE = join(ROOT, 'design/figcraft/dashboard-mobil/dashboard-mobil.figcraft')

let cached

/** @returns {{ path: string, reason: null } | { path: null, reason: string }} */
export function sampleFig() {
  if (cached) return cached
  cached = build()
  if (!cached.path) console.warn(`[sample-fig] .fig import tests skipped: ${cached.reason}`)
  return cached
}

function build() {
  const fromEnv = process.env.STUDIO_TEST_FIG
  if (fromEnv) return existsSync(fromEnv) ? { path: fromEnv, reason: null } : { path: null, reason: `STUDIO_TEST_FIG=${fromEnv} does not exist` }
  if (!existsSync(ENGINE)) return { path: null, reason: 'FigCraft engine missing (.figcraft/bin/figcraft-cli; install with scripts/fetch-figcraft-cli.sh)' }
  const dir = mkdtempSync(join(tmpdir(), 'studio-sample-fig-'))
  process.once('exit', () => rmSync(dir, { recursive: true, force: true }))
  const out = join(dir, 'contoh-impor.fig')
  try {
    execFileSync(ENGINE, ['convert', SOURCE, out], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 60_000 })
  } catch (e) {
    return { path: null, reason: `figcraft-cli convert failed: ${String(e.stderr ?? e.message).trim().slice(0, 200)}` }
  }
  return existsSync(out) ? { path: out, reason: null } : { path: null, reason: 'figcraft-cli convert wrote no file' }
}
