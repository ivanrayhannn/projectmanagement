// Vite plugin: serves studio-dist/figcraft/ (scripts/studio-figcraft.mjs) at /figcraft-studio/ in
// `vite` and `vite preview`, on the same origin as Studio. FigCraft's host mode only talks to a
// parent page on its own origin, so the editor iframe must come from here and not from another port.
// Not part of `vite build`: the 26 MB wasm stays out of dist/ and the GitHub Pages deploy.

import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'

export const STUDIO_FIGCRAFT_PATH = '/figcraft-studio/'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json',
}

export function studioFigcraft({ dir }) {
  const root = normalize(dir)
  const handler = (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://x')
    if (url.pathname === STUDIO_FIGCRAFT_PATH.slice(0, -1)) {
      res.statusCode = 301
      res.setHeader('Location', STUDIO_FIGCRAFT_PATH + url.search)
      return res.end()
    }
    if (!url.pathname.startsWith(STUDIO_FIGCRAFT_PATH)) return next()
    let rel
    try {
      rel = decodeURIComponent(url.pathname.slice(STUDIO_FIGCRAFT_PATH.length)) || 'index.html'
    } catch {
      rel = ''
    }
    const file = normalize(join(root, rel))
    const send = (status, text) => {
      res.statusCode = status
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.end(text)
    }
    if (!rel || rel.startsWith('.') || (file !== root && !file.startsWith(root + sep))) return send(404, 'Not found')
    if (!existsSync(join(root, 'index.html'))) {
      return send(404, 'FigCraft for Studio is not installed. Run: npm run studio:figcraft')
    }
    if (!existsSync(file) || !statSync(file).isFile()) return send(404, 'Not found')
    res.statusCode = 200
    res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream')
    res.setHeader('Content-Length', String(statSync(file).size))
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', /figcraft-web-[0-9a-f]+(_bg\.wasm|\.js)$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache')
    if (req.method === 'HEAD') return res.end()
    createReadStream(file).pipe(res)
  }
  return {
    name: 'studio-figcraft',
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    },
  }
}
