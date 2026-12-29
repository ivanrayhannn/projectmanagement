import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { studioFigcraft } from './scripts/lib/studio-figcraft-serve.mjs'

// Studio (studio/index.html, the design-file screens) runs from the Vite dev server at /studio/,
// next to the Next.js API. It is left out of `vite build` (the GitHub Pages site has no API) unless
// STUDIO_BUILD=1 (npm run build:studio, into studio-dist/app for `vite preview`).
const studioBuild = process.env.STUDIO_BUILD === '1'

/** /studio -> /studio/ in dev and preview, so the page's relative URLs resolve. */
const studioSlash = () => {
  const redirect = (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://x')
    if (url.pathname !== '/studio') return next()
    res.statusCode = 301
    res.setHeader('Location', '/studio/' + url.search)
    res.end()
  }
  return { name: 'studio-slash', configureServer: s => void s.middlewares.use(redirect), configurePreviewServer: s => void s.middlewares.use(redirect) }
}

export default defineConfig({
  // studioFigcraft: the FigCraft editor for Studio at /figcraft-studio/ (dev and preview only;
  // install it with npm run studio:figcraft).
  plugins: [react(), studioSlash(), studioFigcraft({ dir: fileURLToPath(new URL('./studio-dist/figcraft', import.meta.url)) })],
  // Relative asset paths so the build works under any sub-path, such as GitHub Pages
  // (https://<user>.github.io/<repo>/). Routing is hash-based, so no server rewrites are needed.
  base: './',
  build: studioBuild
    ? { outDir: 'studio-dist/app', emptyOutDir: true, rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), studio: fileURLToPath(new URL('./studio/index.html', import.meta.url)) } } }
    : undefined,
  // In development /api goes to the Next.js API (npm run api:dev, port 3001). STUDIO_API_URL
  // points it elsewhere, for example at an API started on another port by the end-to-end tests.
  // changeOrigin stays false so the API sees the Vite Host header, which the Studio CSRF check
  // compares with the page's Origin (the string shorthand would rewrite Host to the target).
  server: {
    proxy: { '/api': { target: process.env.STUDIO_API_URL || 'http://localhost:3001', changeOrigin: false } },
  },
})
