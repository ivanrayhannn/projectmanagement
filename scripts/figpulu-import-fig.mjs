#!/usr/bin/env node
// Figpulu import: turns a Figma file (.fig) into an ordinary .figcraft in the repo, with a report of
// what FigCraft could not read.
//
//   node scripts/figpulu-import-fig.mjs <file.fig> [--name <nama>] [--force]
//
// Writes design/figcraft/<nama>/<nama>.figcraft, a copy of the original as <nama>.fig and
// import-report.json (source, date, sizes, pages/layers, warnings). <nama> defaults to the file name
// as a safe slug. An existing folder is refused unless --force is given (then only these three files
// are replaced).
//
// FigCraft reads .fig on a best effort basis: figcraft-cli mcp opens it (warnings for what it left
// out), `figcraft-cli info` adds notes and missing fonts, the result is saved as .figcraft and opened
// again to check nothing was lost on the way. Everything runs on copies in a temp folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ROOT, CLI_VERSION, connect, ensureCli, pageTrees } from './lib/figcraft-client.mjs';

const USAGE = 'pemakaian: node scripts/figpulu-import-fig.mjs <file.fig> [--name <nama>] [--force]';
const die = (msg) => { console.error(`figpulu-import-fig: ${msg}`); process.exit(1); };

const argv = process.argv.slice(2);
let name = null, force = false;
const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--force') force = true;
  else if (a === '--name') { name = argv[++i]; if (!name) die(`--name butuh nilai\n${USAGE}`); }
  else if (a === '-h' || a === '--help') { console.log(USAGE); process.exit(0); }
  else if (a.startsWith('--')) die(`opsi tidak dikenal: ${a}\n${USAGE}`);
  else pos.push(a);
}
if (pos.length !== 1) die(USAGE);

const src = path.resolve(pos[0]);
if (!fs.existsSync(src)) die(`file tidak ada: ${pos[0]}`);
if (!fs.statSync(src).isFile()) die(`bukan file: ${pos[0]}`);
if (path.extname(src).toLowerCase() !== '.fig') {
  die(`${path.basename(src)} bukan file Figma .fig (ekstensinya "${path.extname(src) || 'tanpa ekstensi'}"). ` +
    'Unduh dari Figma lewat File > Save local copy, hasilnya berakhiran .fig.');
}
// A Figma .fig is a zip (canvas.fig, meta.json, images/) or, in older files, a bare fig-kiwi canvas.
const head = Buffer.alloc(8);
const fd = fs.openSync(src, 'r');
const got = fs.readSync(fd, head, 0, 8, 0);
fs.closeSync(fd);
const isZip = got >= 4 && head.readUInt32LE(0) === 0x04034b50;
const isKiwi = head.subarray(0, got).toString('latin1') === 'fig-kiwi';
if (!isZip && !isKiwi) die(`${path.basename(src)} rusak atau bukan file Figma: isinya bukan arsip .fig (zip) maupun kanvas fig-kiwi.`);

const slug = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
const wanted = name ?? path.basename(src, path.extname(src));
name = slug(wanted);
if (!name) die(`nama "${wanted}" tidak menyisakan huruf atau angka; beri --name, misalnya --name desain-baru`);
if (name === 'inventory') die('nama "inventory" dipakai oleh hasil figpulu-inventory; pilih --name lain');
if (name !== wanted) console.error(`figpulu-import-fig: nama dipakai: ${name}`);

const DEST = path.join(ROOT, 'design/figcraft', name);
const rel = (p) => path.relative(ROOT, p);
if (fs.existsSync(DEST) && !force) die(`${rel(DEST)}/ sudah ada. Pakai --name lain, atau --force untuk menimpanya.`);

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'figpulu-import-'));
process.on('exit', () => fs.rmSync(WORK, { recursive: true, force: true }));
const figCopy = path.join(WORK, `${name}.fig`);
const outCopy = path.join(WORK, `${name}.figcraft`);
fs.copyFileSync(src, figCopy);

// ---------------------------------------------------------------- read
const fc = await connect(WORK);
let opened;
try {
  opened = await fc.tool('open_file', { path: figCopy });
} catch (e) {
  await fc.close();
  die(`${path.basename(src)} rusak atau tidak bisa dibaca FigCraft: ${String(e.message).replace(/^open_file: /, '')}`);
}
const docName = opened.document?.name ?? null;
const engineWarnings = opened.opened?.warnings || [];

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
const nVars = async () => ((await fc.cmd('variable.list')).variables || []).length;
const before = count(await pageTrees(fc), await nVars());
if (!before.counts.pages) { await fc.close(); die(`${path.basename(src)} terbuka tapi tidak berisi page; file mungkin rusak.`); }

// ---------------------------------------------------------------- save as .figcraft and check it
await fc.tool('save_file', { path: outCopy });
let after;
try {
  await fc.tool('open_file', { path: outCopy });
  after = count(await pageTrees(fc), await nVars());
} catch (e) {
  await fc.close();
  die(`hasil .figcraft tidak bisa dibuka lagi (${e.message}); tidak ada yang disimpan`);
}
await fc.close();

// Notes and missing fonts from `figcraft-cli info` (the same reader as open_file).
let info = { notes: [], missingFonts: [] };
try {
  info = JSON.parse(execFileSync(ensureCli(), ['info', figCopy, '--json', '--automation-read-root', WORK],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FIGCRAFT_NO_SYSTEM_FONTS: process.env.FIGCRAFT_NO_SYSTEM_FONTS ?? '1' } }));
} catch (e) {
  console.error(`figpulu-import-fig: figcraft-cli info gagal, catatan tambahan dilewati (${String(e.stderr || e.message).trim()})`);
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

const sha256 = crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex');
const report = {
  format: 'figpulu-import/1',
  source: { file: path.basename(src), bytes: fs.statSync(src).size, sha256, documentName: docName },
  importedAt: new Date().toISOString(),
  figcraftCli: CLI_VERSION,
  output: { figcraft: `${name}.figcraft`, figcraftBytes: fs.statSync(outCopy).size, fig: `${name}.fig` },
  counts: after.counts,
  pages: after.pages,
  images: opened.opened?.summary?.images ?? info.images ?? 0,
  warnings,
  missingFonts,
  check: { reopened: true, sameCounts: diffs.length === 0, differences: diffs },
  unreadable,
};

// ---------------------------------------------------------------- write
fs.mkdirSync(DEST, { recursive: true });
fs.copyFileSync(outCopy, path.join(DEST, `${name}.figcraft`));
fs.copyFileSync(src, path.join(DEST, `${name}.fig`));
fs.writeFileSync(path.join(DEST, 'import-report.json'), JSON.stringify(report, null, 2) + '\n');

const c = after.counts;
console.log(`Diimpor: ${path.basename(src)} → ${rel(DEST)}/${name}.figcraft`);
console.log(`  ${c.pages} page, ${c.frames} frame, ${c.layers} layer, ${c.components} komponen, ${c.instances} instance, ${c.variables} variabel`);
console.log(unreadable.length ? `  ${unreadable.length} bagian tak terbaca:\n${unreadable.map((u) => `    - ${u.text}`).join('\n')}`
  : '  Semua bagian terbaca.');
console.log(`  Laporan: ${rel(DEST)}/import-report.json`);
console.log('Tampilkan di Figpulu: node scripts/figpulu-inventory.mjs');
