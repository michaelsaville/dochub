import { defineConfig } from "vitest/config"
import path from "node:path"

export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], exclude: ["tests/integration/**", "node_modules/**"], environment: "node" },
  resolve: {
    alias: {
      "server-only": path.resolve(__dirname, "tests/server-only-stub.ts"),
      "@": path.resolve(__dirname, "."),
    },
  },
})
