import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

const proxy = {
  "/api": process.env.BYTECRAFT_DEV_API_ORIGIN ?? "http://127.0.0.1:3001",
};

/**
 * Fails the build when the entry chunk grows past the M10 budget (ADR 073).
 * Pages load on demand, so the entry holds the shell, sign-in and frameworks.
 */
const ENTRY_BUDGET_BYTES = 750 * 1024;
const entryBudget: Plugin = {
  name: "bytecraft-entry-budget",
  generateBundle(_options, bundle) {
    for (const chunk of Object.values(bundle)) {
      if (chunk.type === "chunk" && chunk.isEntry) {
        const size = Buffer.byteLength(chunk.code);
        if (size > ENTRY_BUDGET_BYTES) {
          this.error(
            `Entry chunk ${chunk.fileName} is ${size} bytes; the budget is ${ENTRY_BUDGET_BYTES}.`,
          );
        }
      }
    }
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), entryBudget],
  build: { chunkSizeWarningLimit: 750 },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: { proxy },
  preview: { proxy },
});
