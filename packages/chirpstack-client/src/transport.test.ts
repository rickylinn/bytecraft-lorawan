import { Server, ServerCredentials, status } from "@grpc/grpc-js";
import { randomBytes } from "node:crypto";
import { expect, test, vi } from "vitest";
import { createChirpStackClient } from "./index.js";
import {
  InternalServiceService,
  SettingsResponse,
} from "./generated/api/internal.js";
import type { InternalServiceServer } from "./generated/api/internal.js";

async function localServer(
  handlers: Partial<Pick<InternalServiceServer, "login" | "settings">>,
) {
  const server = new Server();
  server.addService(InternalServiceService, handlers);
  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync(
      "127.0.0.1:0",
      ServerCredentials.createInsecure(),
      (error, assigned) => {
        if (error) reject(error);
        else resolve(assigned);
      },
    );
  });
  return { server, endpoint: `127.0.0.1:${port}` };
}

test("only read operations retry a transient failure and errors are sanitized", async () => {
  const secret = randomBytes(20).toString("hex");
  let readAttempts = 0;
  const login = vi.fn<InternalServiceServer["login"]>((_call, callback) => {
    callback({ code: status.UNAVAILABLE, message: secret });
  });
  const { server, endpoint } = await localServer({
    login,
    settings: (_call, callback) => {
      readAttempts += 1;
      if (readAttempts === 1)
        callback({ code: status.UNAVAILABLE, message: secret });
      else callback(null, SettingsResponse.create());
    },
  });
  const client = createChirpStackClient({
    endpoint,
    security: { tls: false },
    timeoutMs: 2000,
  });
  try {
    await expect(
      client.login({ email: "fixture@example.invalid", password: secret }),
    ).rejects.toMatchObject({
      code: "UPSTREAM_UNAVAILABLE",
      message: "ChirpStack is unavailable.",
    });
    expect(login).toHaveBeenCalledOnce();
    await client.check();
    expect(readAttempts).toBe(2);
  } finally {
    client.close();
    server.forceShutdown();
  }
});

test("enforces the RPC deadline and cancels on caller abort", async () => {
  let arrived!: () => void;
  const requestArrived = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  const { server, endpoint } = await localServer({
    settings: () => {
      arrived();
    },
  });
  const client = createChirpStackClient({
    endpoint,
    security: { tls: false },
    timeoutMs: 300,
  });
  const abort = new AbortController();
  try {
    const pending = client.check({ signal: abort.signal });
    const assertion = expect(pending).rejects.toMatchObject({
      grpcStatus: status.CANCELLED,
    });
    await requestArrived;
    abort.abort();
    await assertion;
    await expect(client.check()).rejects.toMatchObject({
      grpcStatus: status.DEADLINE_EXCEEDED,
    });
  } finally {
    client.close();
    server.forceShutdown();
  }
});
