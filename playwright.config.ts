import { defineConfig } from "@playwright/test";

const webOrigin = "http://127.0.0.1:4173";
const apiOrigin = "http://127.0.0.1:43101";

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: webOrigin },
  webServer: [
    {
      command: "pnpm --filter @bytecraft/api start",
      env: {
        BYTECRAFT_MODE: "development",
        CHIRPSTACK_GRPC_HOST: "127.0.0.1:8080",
        CHIRPSTACK_GRPC_TLS: "false",
        BYTECRAFT_API_HOST: "127.0.0.1",
        BYTECRAFT_API_PORT: "43101",
        BYTECRAFT_PUBLIC_ORIGIN: webOrigin,
        LOG_LEVEL: "warn",
      },
      url: `${apiOrigin}/api`,
    },
    {
      command:
        "pnpm --filter @bytecraft/web preview --host 127.0.0.1 --port 4173 --strictPort",
      env: { BYTECRAFT_DEV_API_ORIGIN: apiOrigin },
      url: webOrigin,
    },
  ],
});
