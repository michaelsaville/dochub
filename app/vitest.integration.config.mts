import { defineConfig } from "vitest/config"
import path from "node:path"

// Integration tests run ONLY against a throwaway database named dochub_test that
// carries the sentinel AppSetting 'test:sentinel' (see tests/integration/README).
// Usage: DOCHUB_TEST_DATABASE_URL=postgresql://…/dochub_test npx vitest run -c vitest.integration.config.mts
const url = process.env.DOCHUB_TEST_DATABASE_URL || ""

export default defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 30000,
    fileParallelism: false,
    env: {
      DATABASE_URL: url,
      ENCRYPTION_KEY: "11".repeat(32),
      AUDIT_HMAC_KEY: "test-audit-key",
      NOTES_DOCHUB_BFF_SECRET: "integration-secret",
      DOCHUB_PUBLIC_URL: "https://dochub.test",
      UPLOAD_DIR: process.env.DOCHUB_TEST_UPLOAD_DIR || "/tmp/dochub-test-uploads",
      CLAMAV_ENABLED: "false",
    },
  },
  resolve: {
    alias: {
      "server-only": path.resolve(__dirname, "tests/server-only-stub.ts"),
      "@": path.resolve(__dirname, "."),
    },
  },
})
