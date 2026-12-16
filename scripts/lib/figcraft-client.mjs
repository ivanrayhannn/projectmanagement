// Small client for `figcraft-cli mcp` (the figpulu MCP server) over stdio, for Figpulu scripts.
// Downloads the CLI when it is missing (scripts/fetch-figcraft-cli.sh) and confines it to `root`.
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CLI_VERSION = (process.env.FIGCRAFT_CLI_VERSION || '0.10.0').replace(/^v/, '');

export function ensureCli() {
  const cli = path.join(ROOT, '.figcraft/bin/figcraft-cli');
  let version = '';
  try { version = fs.readFileSync(path.join(ROOT, '.figcraft/bin/VERSION'), 'utf8').trim(); } catch {}
  if (!fs.existsSync(cli) || version !== CLI_VERSION) {
    execFileSync(path.join(ROOT, 'scripts/fetch-figcraft-cli.sh'), [CLI_VERSION], { stdio: ['ignore', 2, 2] });
  }
  return cli;
}

// Starts figcraft-cli mcp that may read and write only inside `root`.
export async function connect(root, { quiet = true } = {}) {
  const proc = spawn(ensureCli(), ['mcp', '--automation-read-root', root, '--automation-write-root', root], {
    stdio: ['pipe', 'pipe', quiet ? 'ignore' : 'inherit'],
    env: { ...process.env, FIGCRAFT_NO_SYSTEM_FONTS: process.env.FIGCRAFT_NO_SYSTEM_FONTS ?? '1' },
  });
  const pending = new Map();
  let nextId = 0;
  proc.on('exit', (code) => {
    for (const p of pending.values()) p.reject(new Error(`figcraft-cli exited (${code})`));
    pending.clear();
  });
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
  const tool = async (name, args = {}) => {
    const res = await rpc('tools/call', { name, arguments: args });
    const text = (res.content || []).find((c) => c.type === 'text')?.text ?? '';
    if (res.isError) throw new Error(`${name}: ${text}`);
    try { return JSON.parse(text); } catch { return text; }
  };
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {},
    clientInfo: { name: 'figpulu-scripts', version: '1' } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return {
    tool,
    cmd: (command, params = {}) => tool('run_command', { command, params }),
    close: () => new Promise((resolve) => { proc.on('exit', resolve); proc.stdin.end(); }),
  };
}

// Every page of the open document with its full layer tree.
export async function pageTrees(fc) {
  const pages = (await fc.tool('inspect_document', { depth: 1 })).pages;
  const trees = [];
  for (const p of pages) {
    await fc.cmd('page.select', { id: p.id });
    trees.push((await fc.tool('inspect_document', { depth: 64 })).pages.find((q) => q.id === p.id));
  }
  return trees;
}

// Where each variable is used: {variableId: [{page, subpage, layer, id, field}]}. A layer outside
// any top-level frame has subpage null.
export function variableUses(trees) {
  const uses = {};
  const walk = (node, page, sub) => {
    for (const c of node.children || []) {
      for (const [field, v] of Object.entries(c.boundVariables || {})) {
        for (const id of [v].flat()) {
          (uses[id] ||= []).push({ page: page.name, pageId: page.id, subpage: sub?.name ?? null,
            subpageId: sub?.id ?? null, layer: c.name, id: c.id, field });
        }
      }
      walk(c, page, sub ?? c);
    }
  };
  for (const t of trees) walk(t, t, null);
  return uses;
}
