// Unit tier: the upstream is a mock. Real-upstream behaviour is covered by
// packages/chirpstack-client/src/authorization.integration.ts and the stack E2E.
import { ChirpStackError } from "@bytecraft/chirpstack-client";
import type { ChirpStackUser } from "@bytecraft/chirpstack-client";
import { expect, test, vi } from "vitest";

/** gRPC status codes used by these cases (grpc-js is not an API dependency). */
const status = {
  PERMISSION_DENIED: 7,
  UNAVAILABLE: 14,
  UNAUTHENTICATED: 16,
} as const;
import { createApp, testOptions } from "./app.ts";
import type { AppOptions, Upstream } from "./app.ts";

const ORIGIN = testOptions.publicOrigin;
const USER_ID = "4a0a2fd8-4c2b-4c0e-9d6f-0c6c1bd1b0a1";
const TENANT_ID = "86de573b-6d80-4f7d-b022-7a5784c5a60e";
const UPSTREAM_JWT = "eyJhbGciOiJIUzI1NiJ9.upstream-secret.signature";

function profileResponse() {
  return {
    user: {
      id: USER_ID,
      email: "ops@example.invalid",
      isAdmin: false,
      isActive: true,
      note: "internal note",
    },
    tenants: [
      {
        tenantId: TENANT_ID,
        isAdmin: true,
        isDeviceAdmin: false,
        isGatewayAdmin: false,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
    ],
    applications: [],
    deviceProfiles: [],
  };
}

function fakeUser() {
  // The JWT lives only in this closure, mirroring the real facade.
  const jwt = UPSTREAM_JWT;
  void jwt;
  return {
    profile: vi.fn(async () => profileResponse()),
    listTenants: vi.fn(async () => ({
      totalCount: 1,
      result: [
        {
          id: TENANT_ID,
          name: "Tenant A",
          canHaveGateways: true,
          privateGatewaysUp: false,
          privateGatewaysDown: false,
          maxGatewayCount: 0,
          maxDeviceCount: 0,
          createdAt: new Date("2026-01-01T00:00:00Z"),
          updatedAt: undefined,
          unexpected: "dropped",
        },
      ],
    })),
    getTenant: vi.fn(async () => ({
      tenant: {
        id: TENANT_ID,
        name: "Tenant A",
        description: "",
        canHaveGateways: true,
        privateGatewaysUp: false,
        privateGatewaysDown: false,
        maxGatewayCount: 0,
        maxDeviceCount: 0,
        tags: {},
      },
      createdAt: undefined,
      updatedAt: undefined,
    })),
    updatePassword: vi.fn(async () => ({})),
  };
}

function setup(overrides: Partial<AppOptions> = {}) {
  let clock = 1_000_000;
  const users: ReturnType<typeof fakeUser>[] = [];
  const upstream = {
    check: vi.fn(async () => undefined),
    close: vi.fn(),
    settings: vi.fn(async () => ({
      openidConnect: {
        enabled: false,
        loginUrl: "https://idp.invalid/secret",
        loginLabel: "",
        logoutUrl: "",
      },
      oauth2: { enabled: false, loginUrl: "", loginLabel: "", logoutUrl: "" },
    })),
    login: vi.fn(async ({ password }: { password: string }) => {
      if (password !== "correct horse") {
        throw new ChirpStackError(status.UNAUTHENTICATED);
      }
      const user = fakeUser();
      users.push(user);
      return user as unknown as ChirpStackUser;
    }),
  };
  const app = createApp(upstream as unknown as Upstream, {
    ...testOptions,
    now: () => clock,
    ...overrides,
  });
  const advance = (ms: number) => {
    clock += ms;
  };
  return { app, upstream, users, advance };
}

const json = { "content-type": "application/json", origin: ORIGIN };

async function login(
  app: ReturnType<typeof setup>["app"],
  password = "correct horse",
  extraHeaders: Record<string, string> = {},
) {
  return app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    headers: { ...json, ...extraHeaders },
    payload: { email: "ops@example.invalid", password },
  });
}

function cookieOf(response: { headers: Record<string, unknown> }) {
  const header = String(response.headers["set-cookie"]);
  return header.split(";")[0]!;
}

test("liveness is independent of upstream; readiness hides failures", async () => {
  const { app, upstream } = setup();
  upstream.check
    .mockRejectedValueOnce(new ChirpStackError(status.UNAVAILABLE))
    .mockResolvedValueOnce(undefined);
  try {
    expect((await app.inject("/health/live")).json()).toEqual({
      status: "alive",
    });
    const unavailable = await app.inject("/health/ready");
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ status: "unavailable" });
    expect(unavailable.headers["cache-control"]).toBe("no-store");
    expect((await app.inject("/health/ready")).statusCode).toBe(200);
  } finally {
    await app.close();
  }
  expect(upstream.close).toHaveBeenCalledOnce();
});

test("login sets an opaque HttpOnly cookie and never returns the upstream JWT", async () => {
  const { app } = setup();
  try {
    const response = await login(app);
    expect(response.statusCode).toBe(200);
    const cookie = String(response.headers["set-cookie"]);
    expect(cookie).toMatch(
      /^bytecraft_session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=28800$/,
    );
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    const body = response.json();
    expect(body.user).toEqual({
      id: USER_ID,
      email: "ops@example.invalid",
      isAdmin: false,
    });
    expect(body.session.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(response.body).not.toContain(UPSTREAM_JWT);
    expect(response.body).not.toContain("internal note");
    expect(cookie).not.toContain(UPSTREAM_JWT);

    const me = await app.inject({
      url: "/api/v1/auth/me",
      headers: { cookie: cookieOf(response) },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().tenants).toEqual([
      {
        tenantId: TENANT_ID,
        isAdmin: true,
        isDeviceAdmin: false,
        isGatewayAdmin: false,
      },
    ]);
  } finally {
    await app.close();
  }
});

test("an HTTPS origin gets a Secure __Host- cookie", async () => {
  const { app } = setup({
    publicOrigin: "https://lorawan.example.invalid",
    secureCookie: true,
  });
  try {
    const response = await login(app, "correct horse", {
      origin: "https://lorawan.example.invalid",
    });
    expect(String(response.headers["set-cookie"])).toMatch(
      /^__Host-bytecraft_session=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=28800; Secure$/,
    );
  } finally {
    await app.close();
  }
});

test("invalid credentials are generic and throttled per account and source", async () => {
  const { app, upstream, advance } = setup({
    throttle: { perSource: 8, perAccount: 3 },
  });
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const rejected = await login(app, `wrong-${attempt}`);
      expect(rejected.statusCode).toBe(401);
      expect(rejected.json().error).toMatchObject({
        code: "INVALID_CREDENTIALS",
        message: "The email or password is incorrect.",
      });
      expect(rejected.headers["set-cookie"]).toBeUndefined();
    }
    const blocked = await login(app);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe("LIMIT_EXCEEDED");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    expect(upstream.login).toHaveBeenCalledTimes(3);

    advance(15 * 60_000);
    expect((await login(app)).statusCode).toBe(200);
  } finally {
    await app.close();
  }
});

test("login attempts are throttled per source address", async () => {
  const { app } = setup({ throttle: { perSource: 2, perAccount: 100 } });
  try {
    expect((await login(app)).statusCode).toBe(200);
    expect((await login(app, "wrong")).statusCode).toBe(401);
    const blocked = await login(app);
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
  } finally {
    await app.close();
  }
});

test.each([
  ["a foreign Origin", { origin: "https://evil.invalid" }],
  ["no Origin and no fetch metadata", {}],
  ["cross-site fetch metadata", { "sec-fetch-site": "cross-site" }],
] as [string, Record<string, string>][])(
  "state-changing requests from %s are rejected",
  async (_name, headers) => {
    const { app, upstream } = setup();
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { "content-type": "application/json", ...headers },
        payload: { email: "ops@example.invalid", password: "correct horse" },
      });
      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("CSRF_REJECTED");
      expect(upstream.login).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  },
);

test("same-origin fetch metadata is accepted and non-JSON bodies are refused", async () => {
  const { app } = setup();
  try {
    const sameOrigin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
      },
      payload: { email: "ops@example.invalid", password: "correct horse" },
    });
    expect(sameOrigin.statusCode).toBe(200);
    const form = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: { "content-type": "text/plain", origin: ORIGIN },
      payload: "email=a&password=b",
    });
    expect(form.statusCode).toBe(415);
    const extra = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: json,
      payload: { email: "a", password: "b", isAdmin: true },
    });
    expect(extra.statusCode).toBe(400);
    expect(extra.json().error.code).toBe("VALIDATION_ERROR");
  } finally {
    await app.close();
  }
});

test("protected routes need a live session; forged and malformed cookies fail", async () => {
  const { app } = setup();
  try {
    for (const cookie of [
      undefined,
      "bytecraft_session=" + "A".repeat(43),
      "bytecraft_session=../../etc",
    ]) {
      const response = await app.inject({
        url: "/api/v1/tenants",
        headers: cookie ? { cookie } : {},
      });
      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("AUTH_REQUIRED");
    }
  } finally {
    await app.close();
  }
});

test("logout destroys the session, requires the CSRF token and blocks replay", async () => {
  const { app } = setup();
  try {
    const signedIn = await login(app);
    const cookie = cookieOf(signedIn);
    const csrf = signedIn.json().session.csrfToken as string;

    const noToken = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { origin: ORIGIN, cookie },
    });
    expect(noToken.statusCode).toBe(403);

    const loggedOut = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { origin: ORIGIN, cookie, "x-csrf-token": csrf },
    });
    expect(loggedOut.statusCode).toBe(204);
    expect(String(loggedOut.headers["set-cookie"])).toContain("Max-Age=0");

    const replay = await app.inject({
      url: "/api/v1/auth/me",
      headers: { cookie },
    });
    expect(replay.statusCode).toBe(401);
  } finally {
    await app.close();
  }
});

test("login rotates the session identifier", async () => {
  const { app } = setup();
  try {
    const first = cookieOf(await login(app));
    const second = await login(app, "correct horse", { cookie: first });
    expect(cookieOf(second)).not.toBe(first);
    const old = await app.inject({
      url: "/api/v1/auth/me",
      headers: { cookie: first },
    });
    expect(old.statusCode).toBe(401);
  } finally {
    await app.close();
  }
});

test("sessions expire after the idle window and the absolute lifetime", async () => {
  const { app, advance } = setup({
    session: { idleMs: 60_000, maxMs: 150_000, maxSessions: 10 },
  });
  try {
    const idle = cookieOf(await login(app));
    advance(60_000);
    expect(
      (await app.inject({ url: "/api/v1/auth/me", headers: { cookie: idle } }))
        .statusCode,
    ).toBe(401);

    const active = cookieOf(await login(app));
    for (let step = 0; step < 3; step += 1) {
      advance(45_000); // stays under the idle window each time
      expect(
        (
          await app.inject({
            url: "/api/v1/auth/me",
            headers: { cookie: active },
          })
        ).statusCode,
      ).toBe(200);
    }
    advance(20_000); // 135 s + 20 s passes the 150 s absolute limit
    expect(
      (
        await app.inject({
          url: "/api/v1/auth/me",
          headers: { cookie: active },
        })
      ).statusCode,
    ).toBe(401);
  } finally {
    await app.close();
  }
});

test("the session cap refuses new logins instead of evicting live users", async () => {
  const { app } = setup({
    session: { idleMs: 60_000, maxMs: 120_000, maxSessions: 1 },
  });
  try {
    expect((await login(app)).statusCode).toBe(200);
    const refused = await login(app);
    expect(refused.statusCode).toBe(503);
    expect(refused.json().error.code).toBe("LIMIT_EXCEEDED");
  } finally {
    await app.close();
  }
});

test("upstream 401 ends the session; 403 re-checks Profile before deciding", async () => {
  const { app, users } = setup();
  try {
    const cookie = cookieOf(await login(app));
    const user = users[0]!;

    user.getTenant.mockRejectedValueOnce(
      new ChirpStackError(status.PERMISSION_DENIED),
    );
    const denied = await app.inject({
      url: `/api/v1/tenants/${TENANT_ID}`,
      headers: { cookie },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().error.code).toBe("ACCESS_DENIED");
    expect(
      (await app.inject({ url: "/api/v1/auth/me", headers: { cookie } }))
        .statusCode,
    ).toBe(200);

    // Deactivated upstream: resource call denied, Profile no longer valid.
    user.getTenant.mockRejectedValueOnce(
      new ChirpStackError(status.PERMISSION_DENIED),
    );
    user.profile.mockRejectedValueOnce(
      new ChirpStackError(status.UNAUTHENTICATED),
    );
    const ended = await app.inject({
      url: `/api/v1/tenants/${TENANT_ID}`,
      headers: { cookie },
    });
    expect(ended.statusCode).toBe(401);
    expect(String(ended.headers["set-cookie"])).toContain("Max-Age=0");
    expect(
      (await app.inject({ url: "/api/v1/auth/me", headers: { cookie } }))
        .statusCode,
    ).toBe(401);
  } finally {
    await app.close();
  }
});

test("tenant routes validate input and strip unexpected upstream fields", async () => {
  const { app, users } = setup();
  try {
    const cookie = cookieOf(await login(app));
    const list = await app.inject({
      url: "/api/v1/tenants?limit=10&search=lab",
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({
      items: [
        {
          id: TENANT_ID,
          name: "Tenant A",
          canHaveGateways: true,
          privateGatewaysUp: false,
          privateGatewaysDown: false,
          maxGatewayCount: 0,
          maxDeviceCount: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: null,
        },
      ],
      totalCount: 1,
      limit: 10,
      offset: 0,
    });
    expect(users[0]!.listTenants).toHaveBeenCalledWith(
      { limit: 10, offset: 0, search: "lab" },
      expect.anything(),
    );
    for (const url of [
      "/api/v1/tenants?limit=500",
      "/api/v1/tenants?offset=-1",
      "/api/v1/tenants?userId=x",
      "/api/v1/tenants/not-a-uuid",
    ]) {
      const response = await app.inject({ url, headers: { cookie } });
      expect(response.statusCode).toBe(400);
    }
  } finally {
    await app.close();
  }
});

test("password change re-authenticates and needs the CSRF token", async () => {
  const { app, users, upstream } = setup();
  try {
    const signedIn = await login(app);
    const cookie = cookieOf(signedIn);
    const csrf = signedIn.json().session.csrfToken as string;
    const change = (headers: Record<string, string>, currentPassword: string) =>
      app.inject({
        method: "POST",
        url: "/api/v1/auth/password",
        headers: { ...json, cookie, ...headers },
        payload: { currentPassword, newPassword: "battery staple 2" },
      });

    expect((await change({}, "correct horse")).statusCode).toBe(403);
    const wrong = await change({ "x-csrf-token": csrf }, "wrong");
    expect(wrong.statusCode).toBe(400);
    expect(users[0]!.updatePassword).not.toHaveBeenCalled();

    const ok = await change({ "x-csrf-token": csrf }, "correct horse");
    expect(ok.statusCode).toBe(204);
    expect(upstream.login).toHaveBeenLastCalledWith(
      { email: "ops@example.invalid", password: "correct horse" },
      expect.anything(),
    );
    expect(users[0]!.updatePassword).toHaveBeenCalledWith(
      USER_ID,
      "battery staple 2",
      expect.anything(),
    );
  } finally {
    await app.close();
  }
});

test("auth settings expose only capability flags", async () => {
  const { app } = setup();
  try {
    const response = await app.inject("/api/v1/auth/settings");
    expect(response.json()).toEqual({
      openIdConnect: { enabled: false },
      oauth2: { enabled: false },
    });
    expect(response.body).not.toContain("idp.invalid");
  } finally {
    await app.close();
  }
});

test("unknown API routes return the JSON error shape", async () => {
  const { app } = setup();
  try {
    const response = await app.inject("/api/v1/nope");
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("NOT_FOUND");
  } finally {
    await app.close();
  }
});
