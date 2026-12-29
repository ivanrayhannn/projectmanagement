import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterAll, describe, expect, it } from 'vitest'
import { convertFigBytes, FigImportError } from './convertFig'
import { checkFigcraft } from './figcraftZip'
import { sampleFig } from '../../../tests/fixtures/sample-fig.mjs'

// The .fig conversion shared by the Figpulu CLI (scripts/figpulu-import-fig.mjs) and the import
// endpoint (scripts/lib/fig-convert.mjs run as a child process).

const ROOT = process.cwd()
const CLI = path.join(ROOT, 'scripts/figpulu-import-fig.mjs')
const ENGINE = path.join(ROOT, '.figcraft/bin/figcraft-cli')
const SAMPLE_FIG = sampleFig().path

const work = mkdtempSync(path.join(tmpdir(), 'convert-fig-test-'))
afterAll(() => rmSync(work, { recursive: true, force: true }))

function cli(...args: string[]) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { code: 0, stdout, stderr: '' }
  } catch (e) {
    const error = e as { status: number; stdout: string; stderr: string }
    return { code: error.status, stdout: error.stdout, stderr: error.stderr }
  }
}

describe('figpulu-import-fig CLI error cases (unchanged by the shared converter)', () => {
  it('refuses bad arguments and files that are not Figma files', () => {
    writeFileSync(path.join(work, 'fake.fig'), 'hello')
    writeFileSync(path.join(work, 'a.txt'), 'x')
    expect(cli()).toMatchObject({ code: 1, stderr: expect.stringContaining('pemakaian: node scripts/figpulu-import-fig.mjs') })
    expect(cli('--bogus').stderr).toContain('opsi tidak dikenal: --bogus')
    expect(cli('nofile.fig').stderr).toContain('file tidak ada: nofile.fig')
    expect(cli('a.txt').stderr).toContain('a.txt bukan file Figma .fig (ekstensinya ".txt")')
    expect(cli('fake.fig')).toMatchObject({ code: 1, stderr: expect.stringContaining('fake.fig rusak atau bukan file Figma: isinya bukan arsip .fig (zip) maupun kanvas fig-kiwi.') })
  })

  it.skipIf(!existsSync(ENGINE))('reports a .fig zip the engine cannot read', () => {
    writeFileSync(path.join(work, 'zipbad.fig'), Buffer.concat([Buffer.from('PK\u0003\u0004'), Buffer.from('garbage')]))
    const result = cli('zipbad.fig')
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('zipbad.fig rusak atau tidak bisa dibaca FigCraft:')
  })

  it('refuses reserved or empty names and an existing folder', () => {
    writeFileSync(path.join(work, 'ok.fig'), Buffer.from(zipSync({ 'canvas.fig': strToU8('x') })))
    expect(cli('ok.fig', '--name', 'inventory').stderr).toContain('nama "inventory" dipakai oleh hasil figpulu-inventory')
    expect(cli('ok.fig', '--name', '---').stderr).toContain('nama "---" tidak menyisakan huruf atau angka')
    expect(cli('ok.fig', '--name', 'dashboard-mobil').stderr).toContain('design/figcraft/dashboard-mobil/ sudah ada.')
  })
})

describe.skipIf(!existsSync(ENGINE))('convertFigBytes (API side)', () => {
  it('turns an unreadable .fig into FigImportError unreadable', async () => {
    const broken = Buffer.from(zipSync({ 'canvas.fig': strToU8('bukan kanvas') }))
    await expect(convertFigBytes(broken)).rejects.toMatchObject({ code: 'unreadable' })
  })

  it('stops a conversion that takes longer than the timeout', async () => {
    const broken = Buffer.from(zipSync({ 'canvas.fig': strToU8('bukan kanvas') }))
    const error = await convertFigBytes(broken, { timeoutMs: 1 }).catch(e => e)
    expect(error).toBeInstanceOf(FigImportError)
    expect(error.code).toBe('timeout')
  })

  it.skipIf(!SAMPLE_FIG)(
    'converts a real .fig into a .figcraft with the same report fields as the CLI',
    async () => {
      const result = await convertFigBytes(readFileSync(SAMPLE_FIG!))
      expect(checkFigcraft(result.content).ok).toBe(true)
      expect(result.summary.counts).toMatchObject({ pages: 3 })
      expect(Array.isArray(result.unreadable)).toBe(true)
    },
    120_000,
  )
})
