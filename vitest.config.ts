import { defineConfig } from 'vitest/config'

// Server tests (domain rules and API). Tests that need PostgreSQL run when TEST_DATABASE_URL
// points at a throwaway database: they migrate it and load the demo portfolio.
// Front-end unit tests under src/ (FigCraft Dev Mode model and store) run in the same node environment.
export default defineConfig({
  test: {
    include: ['server/**/*.test.ts', 'src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
    fileParallelism: false,
  },
})
