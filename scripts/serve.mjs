#!/usr/bin/env node
// Local server for site/ that applies hosting/headers.json: the header rules a production host
// should send. Unlike `python3 -m http.server` it sends Cache-Control, negotiates br/gzip with
// Vary: Accept-Encoding, redirects a directory without its trailing slash, and answers a missing
// file with a plain-text 404 instead of index.html.
//
//   node scripts/serve.mjs [--port 8767] [--prefix /figcraft/]
//
// The site is mounted under --prefix (default /figcraft/, as on GitHub Pages) so relative URLs
// and the trailing-slash rule are exercised the same way.

import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync, constants as zc } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const siteDir = join(root, 'site');
const conf = JSON.parse(readFileSync(join(root, 'hosting', 'headers.json'), 'utf8'));

const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : def;
};
const port = Number(arg('--port', 8767));
let prefix = arg('--prefix', '/figcraft/');
if (!prefix.startsWith('/')) prefix = `/${prefix}`;
if (!prefix.endsWith('/')) prefix = `${prefix}/`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};
const rules = new Map(conf.rules.map((r) => [r.path, r.headers]));
const cache = new Map(); // `${file}:${encoding}` -> Buffer

function encoded(file, body, enc) {
  const key = `${file}:${enc}`;
  if (!cache.has(key)) {
    cache.set(key, enc === 'br'
      ? brotliCompressSync(body, { params: { [zc.BROTLI_PARAM_QUALITY]: 9, [zc.BROTLI_PARAM_SIZE_HINT]: body.length } })
      : gzipSync(body, { level: 9 }));
  }
  return cache.get(key);
}

function pickEncoding(header = '') {
  const offered = header.toLowerCase().split(',').map((s) => s.trim().split(';'))
    .filter(([, q]) => !q || Number(q.split('=')[1]) > 0).map(([e]) => e);
  return conf.compress.encodings.find((e) => offered.includes(e) || offered.includes('*'));
}

function notFound(res) {
  const body = Buffer.from('404 Not Found\n');
  res.writeHead(conf.notFound.status, {
    ...conf.global,
    'Content-Type': conf.notFound.contentType,
    'Cache-Control': 'no-cache',
    'Content-Length': body.length,
  });
  res.end(res.req.method === 'HEAD' ? undefined : body);
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  // The mount point without its slash: redirect, keeping the query (e.g. ?webgl).
  if (url.pathname === prefix.slice(0, -1)) {
    res.writeHead(301, { Location: `${prefix}${url.search}`, 'Cache-Control': 'no-cache' }).end();
    return;
  }
  if (!url.pathname.startsWith(prefix)) return notFound(res);

  let rel;
  try {
    rel = decodeURIComponent(url.pathname.slice(prefix.length));
  } catch {
    return notFound(res);
  }
  const ruleKey = `/${rel}`;
  const file = normalize(join(siteDir, rel));
  // No escaping site/, no dotfiles (.htaccess is Apache config, not content).
  if (!(file + sep).startsWith(siteDir + sep) || rel.split('/').some((p) => p.startsWith('.'))) return notFound(res);

  let st;
  try {
    st = statSync(file);
  } catch {
    return notFound(res);
  }
  let target = file;
  if (st.isDirectory()) {
    if (!url.pathname.endsWith('/')) {
      res.writeHead(301, { Location: `${url.pathname}/${url.search}`, 'Cache-Control': 'no-cache' }).end();
      return;
    }
    target = join(file, 'index.html');
    try {
      statSync(target);
    } catch {
      return notFound(res);
    }
  }

  const ext = target.slice(target.lastIndexOf('.'));
  const headers = {
    ...conf.global,
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Cache-Control': conf.defaultCacheControl,
    ...(rules.get(ruleKey) ?? {}),
  };
  let body = readFileSync(target);
  const type = headers['Content-Type'].split(';')[0];
  if (conf.compress.types.includes(type)) {
    headers.Vary = conf.compress.vary;
    const enc = pickEncoding(req.headers['accept-encoding']);
    if (enc) {
      body = encoded(target, body, enc);
      headers['Content-Encoding'] = enc;
    }
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`serving site/ at http://127.0.0.1:${port}${prefix} (rules: hosting/headers.json)`);
});
