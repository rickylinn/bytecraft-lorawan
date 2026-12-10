import { Server, ServerCredentials, status } from "@grpc/grpc-js";
import { randomBytes } from "node:crypto";
import { expect, test, vi } from "vitest";
import { ChirpStackError, createChirpStackClient } from "./index.js";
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

test.each([
  // [auth context, upstream code, upstream details, expected code, HTTP]
  [
    "anonymous",
    status.UNAUTHENTICATED,
    "no authorization provided",
    "AUTH_REQUIRED",
    401,
  ],
  ["anonymous", status.UNAUTHENTICATED, "", "AUTH_REQUIRED", 401],
  [
    "resource",
    status.UNAUTHENTICATED,
    "InvalidSignature",
    "AUTH_REQUIRED",
    401,
  ],
  [
    "resource",
    status.UNAUTHENTICATED,
    "ExpiredSignature",
    "AUTH_REQUIRED",
    401,
  ],
  ["resource", status.UNAUTHENTICATED, "", "ACCESS_DENIED", 403],
  ["session", status.UNAUTHENTICATED, "", "AUTH_REQUIRED", 401],
  ["resource", status.PERMISSION_DENIED, "", "ACCESS_DENIED", 403],
  ["resource", status.INTERNAL, "", "UPSTREAM_ERROR", 502],
  ["resource", status.UNKNOWN, "secret detail", "UPSTREAM_ERROR", 502],
] as const)(
  "%s call with upstream %i %j maps to %s",
  async (auth, code, details, expected, httpStatus) => {
    const secret = randomBytes(16).toString("hex");
    const { server, endpoint } = await localServer({
      settings: (_call, callback) => {
        callback({ code, details: details && `${details} ${secret}` });
      },
    });
    const transport = new Transport({
      endpoint,
      security: { tls: false },
      timeoutMs: 2000,
    });
    const internal = transport.client(InternalServiceClient);
    try {
      const error: unknown = await transport
        .unary(
          internal.settings.bind(internal),
          {},
          "read",
          {},
          auth === "anonymous" ? undefined : "user-token",
          auth === "anonymous" ? undefined : auth,
        )
        .catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(ChirpStackError);
      expect(error).toMatchObject({ code: expected, statusCode: httpStatus });
      expect(JSON.stringify(error)).not.toContain(secret);
      expect(String(error)).not.toContain(secret);
    } finally {
      transport.channel.close();
      server.forceShutdown();
    }
  },
);

test("writes use their own deadline and are never retried", async () => {
  let loginCalls = 0;
  const { server, endpoint } = await localServer({
    // Never answers: only the client deadline can end the call.
    login: () => {
      loginCalls += 1;
    },
    settings: () => undefined,
  });
  const transport = new Transport({
    endpoint,
    security: { tls: false },
    timeoutMs: 150,
    writeTimeoutMs: 600,
  });
  const internal = transport.client(InternalServiceClient);
  const timed = async (call: () => Promise<unknown>) => {
    const started = Date.now();
    await expect(call()).rejects.toMatchObject({
      code: "UPSTREAM_TIMEOUT",
      statusCode: 504,
    });
    return Date.now() - started;
  };
  try {
    const read = await timed(() =>
      transport.unary(internal.settings.bind(internal), {}, "read", {}),
    );
    // Login stands in for a write here: it is the stub's only other handler.
    const write = await timed(() =>
      transport.unary(
        internal.login.bind(internal),
        { email: "", password: "" },
        "write",
        {},
      ),
    );
    expect(read).toBeLessThan(500);
    expect(write).toBeGreaterThanOrEqual(550);
    expect(loginCalls).toBe(1);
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
