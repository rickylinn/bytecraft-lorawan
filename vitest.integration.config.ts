import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/*.integration.ts"],
    testTimeout: 20000,
    hookTimeout: 120000,
  },
});
