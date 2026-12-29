import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

// Figma .fig to .figcraft for the import endpoint. The conversion is the one the Figpulu CLI uses
// (scripts/lib/fig-convert.mjs, which drives the headless engine figcraft-cli). It runs as a child
// Node process with a timeout, in its own temp folder, so a file that hangs the engine cannot hold
// up the API process and the engine only ever sees that folder.

/** How long one conversion may take (ms); FIG_IMPORT_TIMEOUT_MS overrides it. */
export const FIG_IMPORT_TIMEOUT_MS = 120_000

export type Unreadable = { kind: 'engine' | 'font' | 'check'; text: string }

export type FigConversion = {
  content: Buffer
  /** What FigCraft could not read, as in import-report.json of the CLI. */
  unreadable: Unreadable[]
  summary: { documentName: string | null; counts: Record<string, number>; pages: unknown[]; images: number; check: unknown }
}

export class FigImportError extends Error {
  constructor(
    readonly code: 'unreadable' | 'timeout' | 'engine',
    message: string,
  ) {
    super(message)
  }
}

/** scripts/lib/fig-convert.mjs, found from the working folder (repo root, or server/ under next dev). */
function converterScript(): string {
  if (process.env.FIG_CONVERT_SCRIPT) return process.env.FIG_CONVERT_SCRIPT
  for (const base of [process.cwd(), path.join(process.cwd(), '..')]) {
    const candidate = path.join(base, 'scripts/lib/fig-convert.mjs')
    if (existsSync(candidate)) return candidate
  }
  throw new FigImportError('engine', 'Konverter .fig (scripts/lib/fig-convert.mjs) tidak ditemukan di server.')
}

export async function convertFigBytes(bytes: Buffer, options: { timeoutMs?: number } = {}): Promise<FigConversion> {
  const timeout = options.timeoutMs ?? (Number(process.env.FIG_IMPORT_TIMEOUT_MS) || FIG_IMPORT_TIMEOUT_MS)
  const work = await mkdtemp(path.join(tmpdir(), 'studio-fig-import-'))
  try {
    const input = path.join(work, 'upload.fig')
    const output = path.join(work, 'upload.figcraft')
    await writeFile(input, bytes)
    const { stdout, timedOut } = await new Promise<{ stdout: string; timedOut: boolean }>(resolve => {
      execFile(process.execPath, [converterScript(), input, output], { timeout, killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' }, (error, out) => {
        resolve({ stdout: out ?? '', timedOut: Boolean(error && (error as NodeJS.ErrnoException & { killed?: boolean }).killed) })
      })
    })
    if (timedOut) throw new FigImportError('timeout', `Konversi .fig melebihi batas waktu ${Math.round(timeout / 1000)} detik.`)
    let answer: { result?: FigConversion['summary'] & { unreadable: Unreadable[] }; error?: { code: string; message: string } }
    try {
      answer = JSON.parse(stdout.trim().split('\n').pop() ?? '')
    } catch {
      throw new FigImportError('engine', 'Mesin FigCraft tidak memberi jawaban yang dapat dibaca.')
    }
    if (answer.error) {
      const unreadable = ['unreadable', 'empty', 'not_fig', 'reopen_failed'].includes(answer.error.code)
      throw new FigImportError(unreadable ? 'unreadable' : 'engine', answer.error.message)
    }
    const result = answer.result!
    return {
      content: await readFile(output),
      unreadable: result.unreadable,
      summary: { documentName: result.documentName, counts: result.counts, pages: result.pages, images: result.images, check: result.check },
    }
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
