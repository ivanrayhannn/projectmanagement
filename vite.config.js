import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the build works under any sub-path, such as GitHub Pages
  // (https://<user>.github.io/<repo>/). Routing is hash-based, so no server rewrites are needed.
  base: './',
  // In development /api goes to the Next.js API (npm run api:dev, port 3001).
  server: {
    proxy: { '/api': 'http://localhost:3001' },
  },
})
