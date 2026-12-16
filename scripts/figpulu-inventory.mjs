#!/usr/bin/env node
// Figpulu inventory: lists every page, sub page (top-level frame) and the objects inside it
// (component instances such as Button/Input/Chip, text, rectangles, shapes, containers) for each
// .figcraft file under design/figcraft/, with a PNG of each sub page.
//
//   node scripts/figpulu-inventory.mjs [--src design/figcraft] [--out design/figcraft/inventory]
//
// Reads the files through figcraft-cli's MCP server (the same binary as the figpulu server),
// working on copies in a temp folder, so the design files are never modified. Writes
// <out>/index.html (the browsable page), <out>/inventory.json and <out>/thumbs/*.png.
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const SRC = path.resolve(ROOT, opt('--src', 'design/figcraft'));
const OUT = path.resolve(ROOT, opt('--out', 'design/figcraft/inventory'));
const CLI = path.join(ROOT, '.figcraft/bin/figcraft-cli');
const WANT = (process.env.FIGCRAFT_CLI_VERSION || '0.10.0').replace(/^v/, '');

const die = (msg) => {
  console.error(`figpulu-inventory: ${msg}`);
  process.exit(1);
};

// ---------------------------------------------------------------- figcraft-cli
let version = '';
try { version = fs.readFileSync(path.join(ROOT, '.figcraft/bin/VERSION'), 'utf8').trim(); } catch {}
if (!fs.existsSync(CLI) || version !== WANT) {
  execFileSync(path.join(ROOT, 'scripts/fetch-figcraft-cli.sh'), [WANT], { stdio: ['ignore', 2, 2] });
}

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
const files = fs.existsSync(SRC) ? findFiles(SRC) : [];
if (!files.length) die(`no .figcraft files under ${path.relative(ROOT, SRC)}`);

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'figpulu-inventory-'));
process.on('exit', () => fs.rmSync(WORK, { recursive: true, force: true }));

const proc = spawn(CLI, ['mcp', '--automation-read-root', WORK, '--automation-write-root', WORK], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: { ...process.env, FIGCRAFT_NO_SYSTEM_FONTS: process.env.FIGCRAFT_NO_SYSTEM_FONTS ?? '1' },
});
proc.on('exit', (code) => { if (pending.size) die(`figcraft-cli exited (${code})`); });
const pending = new Map();
let nextId = 0;
createInterface({ input: proc.stdout }).on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
});
const send = (m) => proc.stdin.write(JSON.stringify(m) + '\n');
const rpc = (method, params) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  send({ jsonrpc: '2.0', id, method, params });
});
async function tool(name, args = {}) {
  const res = await rpc('tools/call', { name, arguments: args });
  const text = (res.content || []).find((c) => c.type === 'text')?.text ?? '';
  if (res.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text); } catch { return text; }
}
const cmd = (command, params = {}) => tool('run_command', { command, params });

// ---------------------------------------------------------------- classification
const SHAPES = new Set(['ELLIPSE', 'VECTOR', 'LINE', 'POLYGON', 'STAR', 'BOOLEAN_OPERATION']);
const CONTAINERS = new Set(['FRAME', 'GROUP', 'SECTION']);
const solid = (paints) => (paints || []).find((p) => p.type === 'solid')?.color ?? null;
const round = (n) => Math.round(n * 10) / 10;
const slug = (s) => s.normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'x';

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
      out.push({ ...base, category: set?.name ?? c.mainComponentName ?? 'Instance', kind: 'component',
        variant: c.mainComponentName ?? null, props, text, fill: solid(c.fills), stroke: solid(c.strokes),
        opacity: c.opacity ?? 1 });
    } else if (c.type === 'COMPONENT') {
      out.push({ ...base, category: 'Variant', kind: 'component', variant: c.name, fill: solid(c.fills),
        stroke: solid(c.strokes) });
    } else if (c.type === 'TEXT') {
      out.push({ ...base, category: 'Text', kind: 'text', text: c.characters, fill: solid(c.fills),
        font: [c.fontFamily, c.fontStyle, c.fontSize].filter(Boolean).join(' ') });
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

// ---------------------------------------------------------------- walk the files
await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {},
  clientInfo: { name: 'figpulu-inventory', version: '1' } });
send({ jsonrpc: '2.0', method: 'notifications/initialized' });

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'thumbs'), { recursive: true });
fs.mkdirSync(path.join(WORK, 'thumbs'));

const inventory = { generated: new Date().toISOString(), figcraftCli: WANT, files: [] };
for (const [fi, file] of files.entries()) {
  const rel = path.relative(ROOT, file);
  const copy = path.join(WORK, `${fi}-${path.basename(file)}`);
  fs.copyFileSync(file, copy);
  await tool('open_file', { path: copy });

  const pageList = (await tool('inspect_document', { depth: 1 })).pages;
  const trees = [];
  const sets = new Map();
  for (const p of pageList) {
    await cmd('page.select', { id: p.id });
    const doc = await tool('inspect_document', { depth: 64 });
    const tree = doc.pages.find((q) => q.id === p.id);
    componentSets(tree, sets, p.name);
    trees.push(tree);
  }

  const entry = { file: rel, name: path.basename(file, '.figcraft'), pages: [] };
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
  inventory.files.push(entry);
  console.error(`${rel}: ${entry.pages.length} pages, ${entry.pages.reduce((n, p) => n + p.subpages.length, 0)} sub pages`);
}
proc.stdin.end();

// ---------------------------------------------------------------- write
const json = JSON.stringify(inventory, null, 1);
fs.writeFileSync(path.join(OUT, 'inventory.json'), json + '\n');
const template = fs.readFileSync(path.join(ROOT, 'scripts/figpulu-inventory.html'), 'utf8');
const embedded = JSON.stringify(inventory).replace(/</g, '\\u003c');
fs.writeFileSync(path.join(OUT, 'index.html'), template.replace('/*INVENTORY*/null', () => embedded));
console.error(`wrote ${path.relative(ROOT, OUT)}/index.html`);
