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
import { ROOT } from './lib/figcraft-client.mjs';
import { CLI_VERSION, FigConvertError, convertFig, sniffFig } from './lib/fig-convert.mjs';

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
if (!sniffFig(head.subarray(0, got))) die(`${path.basename(src)} rusak atau bukan file Figma: isinya bukan arsip .fig (zip) maupun kanvas fig-kiwi.`);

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

// ---------------------------------------------------------------- read, save as .figcraft, check
let result;
try {
  result = await convertFig({ figPath: figCopy, outPath: outCopy, workDir: WORK });
} catch (e) {
  if (!(e instanceof FigConvertError)) throw e;
  if (e.code === 'unreadable') die(`${path.basename(src)} rusak atau tidak bisa dibaca FigCraft: ${e.message}`);
  if (e.code === 'empty') die(`${path.basename(src)} ${e.message}`);
  die(`hasil .figcraft tidak bisa dibuka lagi (${e.message}); tidak ada yang disimpan`);
}
if (result.infoError) console.error(`figpulu-import-fig: figcraft-cli info gagal, catatan tambahan dilewati (${result.infoError})`);
const { documentName: docName, warnings, missingFonts, unreadable } = result;
const after = { counts: result.counts, pages: result.pages };

const sha256 = crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex');
const report = {
  format: 'figpulu-import/1',
  source: { file: path.basename(src), bytes: fs.statSync(src).size, sha256, documentName: docName },
  importedAt: new Date().toISOString(),
  figcraftCli: CLI_VERSION,
  output: { figcraft: `${name}.figcraft`, figcraftBytes: fs.statSync(outCopy).size, fig: `${name}.fig` },
  counts: after.counts,
  pages: after.pages,
  images: result.images,
  warnings,
  missingFonts,
  check: result.check,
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
