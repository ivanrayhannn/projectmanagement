#!/usr/bin/env node
// Figpulu labels: field names and button labels kept once, as text variables, and used by every page.
//
//   node scripts/figpulu-label.mjs                          list every label per collection, its value and where it is used
//   node scripts/figpulu-label.mjs "No. Order"              show one label and where it is used
//   node scripts/figpulu-label.mjs "No. Order" "Nomor Pesanan"   change it everywhere at once
//   node scripts/figpulu-label.mjs "BTN-ORDER-CARI" "Cari Order" change a button label everywhere at once
//
// A label is a string variable: "Field/No. Order" in the "Label field" collection is bound to text
// layers (their characters); "Tombol/BTN-ORDER-CARI" in the "Label tombol" collection is bound to the
// Label property of Button instances (componentProperties/Label). Either way every page that uses it
// shows its value, so changing the variable changes them all. Find it by its name, its name without
// the group ("No. Order", "BTN-ORDER-CARI") or its current value. --file limits the search to one
// .figcraft; --dry-run shows what would change without saving.
//
// The .figcraft is edited on a copy and written back only when the change worked.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, connect, pageTrees, variableUses } from './lib/figcraft-client.mjs';

const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const dry = argv.includes('--dry-run');
if (dry) argv.splice(argv.indexOf('--dry-run'), 1);
const only = flag('--file');
const [query, newValue] = argv;
const die = (msg) => { console.error(`figpulu-label: ${msg}`); process.exit(1); };

function findFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && e.name !== 'inventory') out.push(...findFiles(p));
    else if (e.name.endsWith('.figcraft')) out.push(p);
  }
  return out.sort();
}
const files = only ? [path.resolve(only)] : findFiles(path.join(ROOT, 'design/figcraft'));
if (!files.length) die('no .figcraft files under design/figcraft/');

const norm = (s) => String(s).trim().toLowerCase();
const short = (name) => name.split('/').pop();
const firstValue = (v) => { const x = Object.values(v.values || {})[0]; return x?.value ?? x; };
const PROP = 'componentProperties/';

// Does the bound layer show `value`? A text layer: its characters. An instance property: the
// property itself and the text layer inside the instance that displays it (named like the property,
// else any text layer in the instance).
function shows(node, field, value) {
  if (!node) return false;
  if (field === 'characters') return node.characters === value;
  if (!field.startsWith(PROP)) return true;
  const prop = field.slice(PROP.length);
  if (node.componentProperties?.[prop] !== value) return false;
  const texts = [];
  const walk = (n) => { for (const c of n.children || []) { if (c.type === 'TEXT') texts.push(c); walk(c); } };
  walk(node);
  const named = texts.filter((t) => t.name === prop);
  return named.length ? named.every((t) => t.characters === value) : texts.some((t) => t.characters === value);
}

function whereText(uses) {
  // Group by page > sub page, e.g. "Order / 1. Initial: Label No Order".
  const by = new Map();
  const sorted = [...uses].sort((a, b) => a.pageId - b.pageId ||
    String(a.subpage).localeCompare(String(b.subpage), 'id', { numeric: true }));
  for (const u of sorted) {
    const key = `${u.page} › ${u.subpage ?? '(di luar frame)'}`;
    (by.get(key) || by.set(key, []).get(key)).push(u.layer);
  }
  return [...by.entries()].map(([k, layers]) => `      ${k}: ${layers.join(', ')}`).join('\n');
}

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'figpulu-label-'));
process.on('exit', () => fs.rmSync(WORK, { recursive: true, force: true }));
const fc = await connect(WORK);

const matches = [];
for (const [i, file] of files.entries()) {
  const copy = path.join(WORK, `${i}-${path.basename(file)}`);
  fs.copyFileSync(file, copy);
  await fc.tool('open_file', { path: copy });
  const vl = await fc.cmd('variable.list');
  const strings = (vl.variables || []).filter((v) => v.resolvedType === 'string');
  if (!strings.length) continue;
  const uses = variableUses(await pageTrees(fc));
  const rel = path.relative(ROOT, file);

  if (!query) {
    console.log(`\n${rel}`);
    // One group per collection ("Label field", "Label tombol", ...), in the file's order.
    const cols = (vl.collections || []).filter((c) => strings.some((v) => v.collection === c.id));
    const pad = Math.max(24, ...strings.map((v) => short(v.name).length));
    for (const c of [...cols, { id: undefined, name: '(tanpa koleksi)' }]) {
      const vs = strings.filter((v) => (c.id === undefined ? !cols.some((k) => k.id === v.collection) : v.collection === c.id));
      if (!vs.length) continue;
      console.log(`  ${c.name} (${vs.length})`);
      for (const v of vs) {
        const u = uses[v.id] || [];
        const subs = new Set(u.map((x) => `${x.page}/${x.subpage}`)).size;
        console.log(`    ${short(v.name).padEnd(pad)} = "${firstValue(v)}"   ${u.length} layer di ${subs} sub page   (${v.name})`);
      }
    }
    continue;
  }
  for (const v of strings) {
    if ([v.name, short(v.name), firstValue(v)].some((s) => norm(s) === norm(query))) {
      matches.push({ file, rel, copy, v, uses: uses[v.id] || [] });
    }
  }
}

if (!query) { await fc.close(); process.exit(0); }
if (!matches.length) die(`no label "${query}" (run without arguments to list them)`);
if (matches.length > 1 && newValue) {
  die(`"${query}" matches ${matches.length} labels: ${matches.map((m) => `${m.v.name} (${m.rel})`).join(', ')}; use the full name or --file`);
}

for (const m of matches) {
  const subs = [...new Set(m.uses.map((u) => `${u.page} › ${u.subpage}`))];
  console.log(`${m.v.name} = "${firstValue(m.v)}"  (${m.rel})`);
  console.log(`  dipakai ${m.uses.length}× di ${subs.length} sub page:`);
  console.log(whereText(m.uses));
}
if (!newValue) { await fc.close(); process.exit(0); }

const m = matches[0];
if (dry) {
  console.log(`\n--dry-run: "${firstValue(m.v)}" → "${newValue}" akan mengubah ${m.uses.length} layer di atas; tidak disimpan.`);
  await fc.close();
  process.exit(0);
}
await fc.tool('open_file', { path: m.copy });
await fc.cmd('variable.set', { variable: m.v.id, value: newValue });
// Check every bound layer now shows the new value before writing the file back.
const trees = await pageTrees(fc);
const after = variableUses(trees);
const byId = new Map();
const index = (n) => { for (const c of n.children || []) { byId.set(c.id, c); index(c); } };
trees.forEach(index);
const bound = after[m.v.id] || [];
const wrong = bound.filter((u) => !shows(byId.get(u.id), u.field, newValue));
if (bound.length !== m.uses.length) die(`after the change ${bound.length} layer(s) are bound instead of ${m.uses.length}; nothing saved`);
if (wrong.length) die(`after the change ${wrong.length} layer(s) don't show it: ${wrong.map((u) => u.layer).join(', ')}; nothing saved`);
await fc.tool('save_file', { path: m.copy });
await fc.close();
fs.copyFileSync(m.copy, m.file);
console.log(`\nDiubah: "${firstValue(m.v)}" → "${newValue}" di ${m.uses.length} layer; disimpan ke ${m.rel}.`);
console.log('Gambar di inventory ikut berubah saat dibuat ulang: node scripts/figpulu-inventory.mjs');
