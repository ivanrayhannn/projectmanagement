import { defineConfig } from 'vitest/config'

// Server tests (domain rules and API). Tests that need PostgreSQL run when TEST_DATABASE_URL
// points at a throwaway database: they migrate it and load the demo portfolio.
export default defineConfig({
  test: {
    include: ['server/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
  },
})
