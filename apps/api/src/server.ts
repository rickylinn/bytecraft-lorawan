import { createApp } from "./app.ts";

const app = createApp();
const host = process.env.BYTECRAFT_API_HOST ?? "127.0.0.1";
const port = Number(process.env.BYTECRAFT_API_PORT ?? 3001);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("BYTECRAFT_API_PORT must be an integer from 1 to 65535.");
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().catch(() => {
      console.error("Bytecraft API shutdown failed.");
      process.exitCode = 1;
    });
  });
}

try {
  await app.listen({ host, port });
} catch {
  console.error("Bytecraft API failed to listen.");
  process.exitCode = 1;
}
