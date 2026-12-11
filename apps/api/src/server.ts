import { createChirpStackClient } from "@bytecraft/chirpstack-client";
import { createApp } from "./app.ts";
import { ConfigurationError, loadConfig } from "./config.ts";

async function start() {
  const config = loadConfig();
  const app = createApp(createChirpStackClient(config.upstream), config);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void app.close().catch(() => {
        console.error("ByteCraft API shutdown failed.");
        process.exitCode = 1;
      });
    });
  }

  try {
    await app.listen({ host: config.host, port: config.port });
  } catch {
    await app.close();
    throw new Error("ByteCraft API failed to listen.");
  }
}

try {
  await start();
} catch (error) {
  console.error(
    error instanceof ConfigurationError
      ? error.message
      : "ByteCraft API startup failed.",
  );
  process.exitCode = 1;
}
