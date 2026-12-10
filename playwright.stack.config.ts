// Real-upstream browser suite. Started by infra/scripts/test-stack.sh against a
// running Bytecraft deployment backed by a disposable ChirpStack v4.20.2.
import { defineConfig } from "@playwright/test";

const baseURL = process.env.BYTECRAFT_STACK_WEB;
if (!baseURL || !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL)) {
  throw new Error("Run the stack suite through infra/scripts/test-stack.sh.");
}

export default defineConfig({
  testDir: "tests/e2e-stack",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL, trace: "off", screenshot: "off" },
});
