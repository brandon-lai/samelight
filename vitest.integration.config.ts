import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

// Runs against a real Postgres with pgvector. The database name must end in _test, because every file
// truncates the tables. Usage: TEST_DATABASE_URL=postgres://localhost/samelight_test npm run test:integration
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    setupFiles: ["tests/integration/setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
