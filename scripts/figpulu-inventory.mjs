#!/usr/bin/env node
// Figpulu inventory: lists every page, sub page (top-level frame) and the objects inside it
// (component instances such as Button/Input/Chip, text, rectangles, shapes, containers) for each
// .figcraft file under design/figcraft/, with a PNG of each sub page, plus every button ID (Button
// instances named BTN-<PAGE>-<ACTION>) with the sub pages, rows and layers it is used on and its label variable.
// A file imported from Figma (scripts/figpulu-import-fig.mjs) also carries its import-report.json.
//
//   node scripts/figpulu-inventory.mjs [--src design/figcraft] [--out design/figcraft/inventory]
//
// Reads the files through figcraft-cli's MCP server (the same binary as the figpulu server),
// working on copies in a temp folder, so the design files are never modified. Writes
// <out>/index.html (the browsable page), <out>/inventory.json and <out>/thumbs/*.png.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, CLI_VERSION, connect, pageTrees, variableUses } from './lib/figcraft-client.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const SRC = path.resolve(ROOT, opt('--src', 'design/figcraft'));
const OUT = path.resolve(ROOT, opt('--out', 'design/figcraft/inventory'));

const die = (msg) => {
  console.error(`figpulu-inventory: ${msg}`);
  process.exit(1);
};

function findFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (p !== OUT) out.push(...findFiles(p));
    } else if (e.name.endsWith('.figcraft')) out.push(p);
  }
  return out.sort();
}
// Files imported from Figma come after the others, so the tab order (and links with ?f=) of the
// existing designs stays the same.
const imported = (f) => fs.existsSync(path.join(path.dirname(f), 'import-report.json'));
const files = (fs.existsSync(SRC) ? findFiles(SRC) : []).sort((a, b) => imported(a) - imported(b));
if (!files.length) die(`no .figcraft files under ${path.relative(ROOT, SRC)}`);

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'figpulu-inventory-'));
process.on('exit', () => fs.rmSync(WORK, { recursive: true, force: true }));

const fc = await connect(WORK);
const { tool, cmd } = fc;

// ---------------------------------------------------------------- classification
const SHAPES = new Set(['ELLIPSE', 'VECTOR', 'LINE', 'POLYGON', 'STAR', 'BOOLEAN_OPERATION']);
const CONTAINERS = new Set(['FRAME', 'GROUP', 'SECTION']);
const solid = (paints) => (paints || []).find((p) => p.type === 'solid')?.color ?? null;
const round = (n) => Math.round(n * 10) / 10;
const slug = (s) => s.normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'x';

let varNames = {};
let varCols = {};
// Button instances are named by a fixed ID, BTN-<PAGE>-<ACTION>; a button repeated on table rows adds " (R1)".
const BUTTON_ROW = /^(.*?)\s*\((R\d+)\)$/;
const propVariable = (c) => Object.entries(c.boundVariables || {}).find(([k]) => k.startsWith('componentProperties/'))?.[1];

function collect(node, origin, trail, sets, out) {
  for (const c of node.children || []) {
    if (c.visible === false) continue;
    const b = c.absoluteBounds || { x: 0, y: 0, width: c.width, height: c.height };
    const base = {
      id: c.id, name: c.name, path: trail.join(' / '),
      x: round(b.x - origin.x), y: round(b.y - origin.y), w: round(b.width), h: round(b.height),
    };
    if (c.type === 'INSTANCE') {
      const set = sets.get(c.mainComponent);
      const props = c.componentProperties || {};
      const text = Object.values(props).find((v) => typeof v === 'string') ?? null;
      const category = set?.name ?? c.mainComponentName ?? 'Instance';
      const vid = [propVariable(c)].flat()[0];
      const extra = { variable: varNames[vid] ?? null, varCollection: varCols[vid] ?? null };
      if (category === 'Button') {
        const m = BUTTON_ROW.exec(c.name);
        Object.assign(extra, { btnId: m ? m[1] : c.name, row: m ? m[2] : null });
      }
      // A fixed-width instance that clips its content cuts off a longer label: keep its width, side
      // padding and the width of the text layer showing the label, so the page can warn before a change.
      if (c.sizing?.horizontal === 'fixed' && c.clip && text != null) {
        const prop = Object.keys(props).find((k) => props[k] === text);
        const label = (c.children || []).find((k) => k.type === 'TEXT' && k.name === prop) ||
          (c.children || []).find((k) => k.type === 'TEXT');
        const pad = c.layout?.padding || [];
        Object.assign(extra, { fixedW: round(c.width), padX: (pad[1] || 0) + (pad[3] || 0),
          labelW: label ? round(label.width) : null });
      }
      out.push({ ...base, category, kind: 'component',
        variant: c.mainComponentName ?? null, props, text, fill: solid(c.fills), stroke: solid(c.strokes),
        opacity: c.opacity ?? 1, ...extra });
    } else if (c.type === 'COMPONENT') {
      out.push({ ...base, category: 'Variant', kind: 'component', variant: c.name, fill: solid(c.fills),
        stroke: solid(c.strokes) });
    } else if (c.type === 'TEXT') {
      out.push({ ...base, category: 'Text', kind: 'text', text: c.characters, fill: solid(c.fills),
        font: [c.fontFamily, c.fontStyle, c.fontSize].filter(Boolean).join(' '),
        fontFamily: c.fontFamily ?? null, fontStyle: c.fontStyle ?? null, fontSize: c.fontSize ?? null,
        textCase: c.textCase ?? null,
        variable: varNames[c.boundVariables?.characters] ?? null,
        varCollection: varCols[c.boundVariables?.characters] ?? null });
    } else if (c.type === 'RECTANGLE') {
      out.push({ ...base, category: 'Rectangle', kind: 'rect', fill: solid(c.fills), stroke: solid(c.strokes),
        radius: c.cornerRadius ?? 0 });
    } else if (SHAPES.has(c.type)) {
      out.push({ ...base, category: 'Shape', kind: 'shape', shape: c.type.toLowerCase(), fill: solid(c.fills),
        stroke: solid(c.strokes) });
    } else if (CONTAINERS.has(c.type) || c.type === 'COMPONENT_SET') {
      out.push({ ...base, category: 'Container', kind: 'container', fill: solid(c.fills), stroke: solid(c.strokes),
        children: (c.children || []).length });
      collect(c, origin, [...trail, c.name], sets, out);
    } else {
      out.push({ ...base, category: c.type.charAt(0) + c.type.slice(1).toLowerCase(), kind: 'other' });
    }
  }
}

function componentSets(node, sets, page) {
  for (const c of node.children || []) {
    if (c.type === 'COMPONENT_SET') {
      for (const v of c.children || []) sets.set(v.id, { name: c.name, page });
    } else if (c.type === 'COMPONENT') {
      sets.set(c.id, { name: c.name, page });
    } else if (c.children) {
      componentSets(c, sets, page);
    }
  }
}

// Every button ID with each place it is used (sub page, table row, layer id) and the label variable
// its text comes from, if any. Order: pages, then sub pages and layers as they appear.
function buttonIndex(entry) {
  const byVar = new Map(entry.variables.map((v) => [v.name, v]));
  const ids = new Map();
  for (const page of entry.pages) for (const sub of page.subpages) for (const o of sub.objects) {
    if (!o.btnId) continue;
    const b = ids.get(o.btnId) || ids.set(o.btnId, { id: o.btnId, page: page.name, pageId: page.id, texts: [],
      variants: [], labels: [], uses: [] }).get(o.btnId);
    const v = o.variable ? byVar.get(o.variable) : null;
    const variant = (o.variant || '').replace(/^[^=]*=/, '');
    if (o.text != null && !b.texts.includes(o.text)) b.texts.push(o.text);
    if (variant && !b.variants.includes(variant)) b.variants.push(variant);
    if (v && !b.labels.some((l) => l.name === v.name)) {
      b.labels.push({ name: v.name, collection: v.collection, value: Object.values(v.values)[0] ?? null });
    }
    b.uses.push({ page: page.name, pageId: page.id, subpage: sub.name, subpageId: sub.id, layer: o.name,
      layerId: o.id, row: o.row, text: o.text, variant, variable: v?.name ?? null });
  }
  return [...ids.values()];
}

// When each file last changed, for the Home page: the date of the last commit that touched it. Without
// git (or for a file never committed) there is no date, and the page shows none; the file's mtime is
// not used, since a checkout sets it to the time of the checkout. In a shallow clone (CI checks out one
// commit) the oldest commit fetched also stands for every earlier one, so its date is not used either.
const git = (...a) => {
  try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return null; }
};
const shallowPath = git('rev-parse', '--git-path', 'shallow');
const shallow = new Set(shallowPath && fs.existsSync(path.resolve(ROOT, shallowPath))
  ? fs.readFileSync(path.resolve(ROOT, shallowPath), 'utf8').split(/\s+/).filter(Boolean) : []);
function lastModified(file) {
  const out = git('log', '-1', '--format=%H %cI', '--', path.relative(ROOT, file));
  if (!out) return null;
  const [hash, date] = out.split(' ');
  return shallow.has(hash) ? null : date || null;
}

// ---------------------------------------------------------------- walk the files
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'thumbs'), { recursive: true });
fs.mkdirSync(path.join(WORK, 'thumbs'));

const inventory = { generated: new Date().toISOString(), figcraftCli: CLI_VERSION, files: [] };
for (const [fi, file] of files.entries()) {
  const rel = path.relative(ROOT, file);
  const copy = path.join(WORK, `${fi}-${path.basename(file)}`);
  fs.copyFileSync(file, copy);
  await tool('open_file', { path: copy });

  const trees = await pageTrees(fc);
  const sets = new Map();
  for (const tree of trees) componentSets(tree, sets, tree.name);

  // Variables (e.g. the "Label field" collection) with every layer bound to them.
  const vl = await cmd('variable.list');
  const modeName = Object.fromEntries((vl.collections || []).flatMap((c) => c.modes.map((m) => [m.id, m.name])));
  const colName = Object.fromEntries((vl.collections || []).map((c) => [c.id, c.name]));
  const uses = variableUses(trees);
  const variables = (vl.variables || []).map((v) => ({
    id: v.id, name: v.name, collection: colName[v.collection] ?? v.collection, type: v.resolvedType,
    values: Object.fromEntries(Object.entries(v.values || {}).map(([m, val]) => [modeName[m] ?? m, val.value ?? val])),
    uses: uses[v.id] || [],
  }));
  varNames = Object.fromEntries(variables.map((v) => [v.id, v.name]));
  varCols = Object.fromEntries(variables.map((v) => [v.id, v.collection]));

  const entry = { file: rel, name: path.basename(file, '.figcraft'), variables, pages: [] };
  // A file made by figpulu-import-fig.mjs has import-report.json next to it: the page marks its tab
  // "Diimpor dari Figma" and lists what FigCraft could not read.
  const reportPath = path.join(path.dirname(file), 'import-report.json');
  if (fs.existsSync(reportPath)) {
    try {
      const r = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      entry.imported = { source: r.source?.file ?? null, documentName: r.source?.documentName ?? null,
        importedAt: r.importedAt ?? null, counts: r.counts ?? null,
        unreadable: Array.isArray(r.unreadable) ? r.unreadable : [] };
    } catch (e) {
      console.error(`${path.relative(ROOT, reportPath)}: not readable (${e.message}), shown without the import report`);
    }
  }
  for (const tree of trees) {
    await cmd('page.select', { id: tree.id });
    const page = { id: tree.id, name: tree.name, subpages: [], loose: [] };
    // Reading order on the canvas: rows top to bottom, then left to right.
    const tops = [...(tree.children || [])].sort((a, b) =>
      (a.absoluteBounds?.y ?? a.y) - (b.absoluteBounds?.y ?? b.y) || (a.absoluteBounds?.x ?? a.x) - (b.absoluteBounds?.x ?? b.x));
    for (const top of tops) {
      if (!CONTAINERS.has(top.type) && top.type !== 'COMPONENT_SET' && top.type !== 'COMPONENT') {
        page.loose.push({ id: top.id, name: top.name, type: top.type, text: top.characters ?? null });
        continue;
      }
      const thumb = `thumbs/${slug(entry.name)}-${top.id}.png`;
      await cmd('file.export', { ids: [top.id], format: 'png', scale: 1, path: path.join(WORK, thumb) });
      fs.copyFileSync(path.join(WORK, thumb), path.join(OUT, thumb));
      const objects = [];
      const origin = top.absoluteBounds || { x: top.x, y: top.y };
      collect(top, origin, [], sets, objects);
      page.subpages.push({ id: top.id, name: top.name, type: top.type, w: round(top.width), h: round(top.height),
        thumb, objects });
    }
    entry.pages.push(page);
  }
  entry.buttons = buttonIndex(entry);
  // What the Home page shows on the file's card: its first sub page as the thumbnail, the counts and
  // when it last changed.
  const first = entry.pages.flatMap((p) => p.subpages)[0];
  entry.summary = { pages: entry.pages.length, frames: entry.pages.reduce((n, p) => n + p.subpages.length, 0),
    buttons: entry.buttons.length, variables: entry.variables.length, thumb: first?.thumb ?? null,
    thumbW: first?.w ?? null, thumbH: first?.h ?? null, lastModified: lastModified(file) };
  inventory.files.push(entry);
  console.error(`${rel}: ${entry.pages.length} pages, ${entry.pages.reduce((n, p) => n + p.subpages.length, 0)} sub pages`);
}
await fc.close();

// ---------------------------------------------------------------- write
// Inter, the typeface FigCraft's own UI uses (OFL, from @fontsource-variable/inter). Without it the
// page falls back to the system UI font.
const fontDir = path.join(ROOT, 'node_modules/@fontsource-variable/inter');
if (fs.existsSync(path.join(fontDir, 'files/inter-latin-wght-normal.woff2'))) {
  fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true });
  for (const f of ['inter-latin-wght-normal.woff2', 'inter-latin-ext-wght-normal.woff2']) {
    fs.copyFileSync(path.join(fontDir, 'files', f), path.join(OUT, 'fonts', f));
  }
  fs.copyFileSync(path.join(fontDir, 'LICENSE'), path.join(OUT, 'fonts', 'LICENSE-Inter.txt'));
}

const json = JSON.stringify(inventory, null, 1);
fs.writeFileSync(path.join(OUT, 'inventory.json'), json + '\n');
const template = fs.readFileSync(path.join(ROOT, 'scripts/figpulu-inventory.html'), 'utf8');
const embedded = JSON.stringify(inventory).replace(/</g, '\\u003c');
fs.writeFileSync(path.join(OUT, 'index.html'), template.replace('/*INVENTORY*/null', () => embedded));
console.error(`wrote ${path.relative(ROOT, OUT)}/index.html`);
