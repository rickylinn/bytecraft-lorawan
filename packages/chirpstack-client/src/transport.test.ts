import { Server, ServerCredentials, status } from "@grpc/grpc-js";
import { randomBytes } from "node:crypto";
import { expect, test, vi } from "vitest";
import { createChirpStackClient } from "./index.js";
import {
  GlobalSearchRequest,
  GlobalSearchResponse,
  InternalServiceClient,
  InternalServiceService,
  SettingsResponse,
} from "./generated/api/internal.js";
import type { InternalServiceServer } from "./generated/api/internal.js";
import { Transport } from "./transport.js";

async function localServer(
  handlers: Partial<
    Pick<InternalServiceServer, "login" | "settings" | "globalSearch">
  >,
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

test("pinned-release denial and credential failures map to distinct errors", async () => {
  const replies = [
    { code: status.UNAUTHENTICATED, details: "" },
    { code: status.UNAUTHENTICATED, details: "ExpiredSignature" },
    { code: status.UNAUTHENTICATED, details: "" },
  ];
  const { server, endpoint } = await localServer({
    settings: (_call, callback) => {
      callback(replies.shift()!);
    },
  });
  const transport = new Transport({
    endpoint,
    security: { tls: false },
    timeoutMs: 2000,
  });
  const internal = transport.client(InternalServiceClient);
  const settings = (token?: string) =>
    transport.unary(internal.settings.bind(internal), {}, "read", {}, token);
  try {
    await expect(settings("user-token")).rejects.toMatchObject({
      grpcStatus: status.PERMISSION_DENIED,
      code: "ACCESS_DENIED",
      statusCode: 403,
    });
    await expect(settings("user-token")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      statusCode: 401,
      message: "ChirpStack authentication is required.",
    });
    await expect(settings()).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
  } finally {
    transport.channel.close();
    server.forceShutdown();
  }
});

test("64-bit fields keep exact decimal values across the wire", async () => {
  const beyondDouble = "9007199254740993"; // 2^53 + 1 cannot be a JS number.
  let received: { limit: string; offset: string } | undefined;
  const { server, endpoint } = await localServer({
    globalSearch: (call, callback) => {
      received = { limit: call.request.limit, offset: call.request.offset };
      callback(null, GlobalSearchResponse.create());
    },
  });
  const transport = new Transport({
    endpoint,
    security: { tls: false },
    timeoutMs: 2000,
  });
  const internal = transport.client(InternalServiceClient);
  try {
    await transport.unary(
      internal.globalSearch.bind(internal),
      GlobalSearchRequest.create({
        search: "x",
        limit: "1",
        offset: beyondDouble,
      }),
      "read",
      {},
    );
    expect(received).toEqual({ limit: "1", offset: beyondDouble });
  } finally {
    transport.channel.close();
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
