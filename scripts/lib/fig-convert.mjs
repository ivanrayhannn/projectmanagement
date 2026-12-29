// Turning a Figma .fig into a .figcraft with the headless FigCraft engine (figcraft-cli), shared by
// scripts/figpulu-import-fig.mjs and the Studio API (POST /api/studio/files/import).
//
// As a module: sniffFig(buffer) and convertFig({ figPath, outPath, workDir }).
// As a program (what the API runs, in a child process with a timeout):
//   node scripts/lib/fig-convert.mjs <in.fig> <out.figcraft>
// prints the conversion result as JSON on stdout, or { error: { code, message } } with exit code 2.
//
// FigCraft reads .fig on a best effort basis: figcraft-cli mcp opens it (warnings for what it left
// out), `figcraft-cli info` adds notes and missing fonts, the result is saved as .figcraft and opened
// again to check nothing was lost on the way. figPath and outPath must both be inside workDir, the
// only folder the engine may read and write.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CLI_VERSION, connect, ensureCli, pageTrees } from './figcraft-client.mjs';

export { CLI_VERSION };

/** 'zip' (canvas.fig, meta.json, images/), 'kiwi' (an older bare fig-kiwi canvas) or null. */
export function sniffFig(head) {
  const isZip = head.length >= 4 && head.readUInt32LE(0) === 0x04034b50;
  if (isZip) return 'zip';
  return head.subarray(0, 8).toString('latin1') === 'fig-kiwi' ? 'kiwi' : null;
}

/** A conversion that cannot go on. code: unreadable | empty | reopen_failed. */
export class FigConvertError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function count(trees, nVariables) {
  const c = { pages: trees.length, frames: 0, layers: 0, components: 0, instances: 0, texts: 0, variables: nVariables };
  const pages = [];
  const walk = (n, acc) => {
    for (const k of n.children || []) {
      acc.layers++;
      if (k.type === 'COMPONENT') c.components++;
      if (k.type === 'INSTANCE') c.instances++;
      if (k.type === 'TEXT') c.texts++;
      walk(k, acc);
    }
  };
  for (const t of trees) {
    const acc = { layers: 0 };
    walk(t, acc);
    const frames = (t.children || []).filter((k) => ['FRAME', 'SECTION', 'COMPONENT', 'COMPONENT_SET', 'GROUP'].includes(k.type)).length;
    c.frames += frames;
    c.layers += acc.layers;
    pages.push({ name: t.name, frames, layers: acc.layers });
  }
  return { counts: c, pages };
}

/**
 * Converts figPath into outPath. Returns { documentName, counts, pages, images, warnings,
 * missingFonts, check, unreadable, infoError }; throws FigConvertError when the file cannot be read.
 */
export async function convertFig({ figPath, outPath, workDir }) {
  const fc = await connect(workDir);
  let opened;
  try {
    opened = await fc.tool('open_file', { path: figPath });
  } catch (e) {
    await fc.close();
    throw new FigConvertError('unreadable', String(e.message).replace(/^open_file: /, ''));
  }
  const documentName = opened.document?.name ?? null;
  const engineWarnings = opened.opened?.warnings || [];

  const nVars = async () => ((await fc.cmd('variable.list')).variables || []).length;
  const before = count(await pageTrees(fc), await nVars());
  if (!before.counts.pages) {
    await fc.close();
    throw new FigConvertError('empty', 'terbuka tapi tidak berisi page; file mungkin rusak.');
  }

  await fc.tool('save_file', { path: outPath });
  let after;
  try {
    await fc.tool('open_file', { path: outPath });
    after = count(await pageTrees(fc), await nVars());
  } catch (e) {
    await fc.close();
    throw new FigConvertError('reopen_failed', e.message);
  }
  await fc.close();

  // Notes and missing fonts from `figcraft-cli info` (the same reader as open_file).
  let info = { notes: [], missingFonts: [] };
  let infoError = null;
  try {
    info = JSON.parse(execFileSync(ensureCli(), ['info', figPath, '--json', '--automation-read-root', workDir],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FIGCRAFT_NO_SYSTEM_FONTS: process.env.FIGCRAFT_NO_SYSTEM_FONTS ?? '1' } }));
  } catch (e) {
    infoError = String(e.stderr || e.message).trim();
  }

  const warnings = [...new Set([...engineWarnings, ...(info.notes || [])])];
  const missingFonts = info.missingFonts || [];
  const diffs = Object.keys(before.counts).filter((k) => before.counts[k] !== after.counts[k])
    .map((k) => `${k}: ${before.counts[k]} di .fig, ${after.counts[k]} di .figcraft`);
  const unreadable = [
    ...warnings.map((text) => ({ kind: 'engine', text })),
    ...missingFonts.map((f) => ({ kind: 'font', text: `Font ${f.family} tidak tersedia di FigCraft (${f.layers} layer); teksnya tampil dengan font pengganti.` })),
    ...diffs.map((d) => ({ kind: 'check', text: `Jumlah berubah setelah disimpan sebagai .figcraft, ${d}.` })),
  ];
  return {
    documentName,
    counts: after.counts,
    pages: after.pages,
    images: opened.opened?.summary?.images ?? info.images ?? 0,
    warnings,
    missingFonts,
    check: { reopened: true, sameCounts: diffs.length === 0, differences: diffs },
    unreadable,
    infoError,
  };
}

// ------------------------------------------------------------------ program
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [figPath, outPath] = process.argv.slice(2).map((p) => p && path.resolve(p));
  const fail = (code, message) => { process.stdout.write(JSON.stringify({ error: { code, message } }) + '\n'); process.exit(2); };
  if (!figPath || !outPath) fail('usage', 'pemakaian: node scripts/lib/fig-convert.mjs <in.fig> <out.figcraft>');
  const head = Buffer.alloc(8);
  let got = 0;
  try {
    const fd = fs.openSync(figPath, 'r');
    got = fs.readSync(fd, head, 0, 8, 0);
    fs.closeSync(fd);
  } catch (e) {
    fail('missing', e.message);
  }
  if (!sniffFig(head.subarray(0, got))) fail('not_fig', 'isinya bukan arsip .fig (zip) maupun kanvas fig-kiwi.');
  try {
    const result = await convertFig({ figPath, outPath, workDir: path.dirname(figPath) });
    process.stdout.write(JSON.stringify({ result }) + '\n');
  } catch (e) {
    fail(e instanceof FigConvertError ? e.code : 'engine', e.message);
  }
}
