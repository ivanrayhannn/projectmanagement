import path from 'node:path'
import type { NextConfig } from 'next'

// API-only Next.js app (route handlers under app/api). The pages are still the Vite app in
// src/, which proxies /api here in development (vite.config.js).
const root = path.join(__dirname, '..')

const config: NextConfig = {
  turbopack: { root },
  outputFileTracingRoot: root,
  // Agent instructions for this repo live in the root AGENTS.md; next dev must not write its own.
  agentRules: false,
  experimental: { agentUpgrade: false },
}

export default config
