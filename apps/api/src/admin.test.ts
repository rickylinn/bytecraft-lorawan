// Unit tier for M3 administration routes with a mocked upstream. Real
// ChirpStack behaviour is covered by the integration and stack suites.
import { ChirpStackError } from "@bytecraft/chirpstack-client";
import type { ChirpStackUser } from "@bytecraft/chirpstack-client";
import { expect, test, vi } from "vitest";
import { createApp, testOptions } from "./app.ts";
import type { Upstream } from "./app.ts";

const grpc = { NOT_FOUND: 5, ALREADY_EXISTS: 6, PERMISSION_DENIED: 7 } as const;
const ORIGIN = testOptions.publicOrigin;
const SELF = "4a0a2fd8-4c2b-4c0e-9d6f-0c6c1bd1b0a1";
const OTHER = "0d6f0c6c-1bd1-4b0a-84a0-a2fd84c2b4c0";
const TENANT = "86de573b-6d80-4f7d-b022-7a5784c5a60e";
const APP_IN_TENANT = "6a1e3b55-9a3c-4f0d-8f0e-1d2c3b4a5f60";
const APP_ELSEWHERE = "7b2f4c66-0b4d-4a1e-9f1f-2e3d4c5b6a71";
const KEY = "5c3a5d77-1c5e-4b2f-8a2a-3f4e5d6c7b82";
const TOKEN = "eyJhbGciOiJIUzI1NiJ9.api-key-token.signature";

type Role = "admin" | "tenant-admin" | "member";

function fakeUser(role: Role) {
  const tenant = {
    id: TENANT,
    name: "Tenant A",
    description: "kept",
    canHaveGateways: true,
    privateGatewaysUp: true,
    privateGatewaysDown: false,
    maxGatewayCount: 5,
    maxDeviceCount: 50,
    tags: { site: "north" },
    devAddrPrefixes: ["01000000/8"],
  };
  const member = {
    tenantId: TENANT,
    userId: OTHER,
    email: "member@example.invalid",
    isAdmin: false,
    isDeviceAdmin: true,
    isGatewayAdmin: false,
    applications: [{ applicationId: APP_IN_TENANT, isReadOnly: true }],
    deviceProfiles: [],
  };
  return {
    profile: vi.fn(async () => ({
      user: {
        id: SELF,
        email: "ops@example.invalid",
        isAdmin: role === "admin",
        isActive: true,
        note: "",
      },
      tenants:
        role === "admin"
          ? []
          : [
              {
                tenantId: TENANT,
                isAdmin: role === "tenant-admin",
                isDeviceAdmin: false,
                isGatewayAdmin: false,
              },
            ],
      applications: [],
      deviceProfiles: [],
    })),
    getTenant: vi.fn(async () => ({
      tenant: { ...tenant },
      createdAt: undefined,
      updatedAt: undefined,
    })),
    createTenant: vi.fn(async () => ({ id: TENANT })),
    updateTenant: vi.fn(async () => ({})),
    deleteTenant: vi.fn(async () => ({})),
    listTenantUsers: vi.fn(async () => ({
      totalCount: 1,
      result: [{ ...member, createdAt: undefined, updatedAt: undefined }],
    })),
    getTenantUser: vi.fn(async () => ({
      tenantUser: { ...member },
      createdAt: undefined,
      updatedAt: undefined,
    })),
    addTenantUser: vi.fn(async () => ({})),
    updateTenantUser: vi.fn(async () => ({})),
    deleteTenantUser: vi.fn(async () => ({})),
    listApplications: vi.fn(async () => ({
      totalCount: 1,
      result: [
        {
          id: APP_IN_TENANT,
          name: "Sensors",
          description: "",
          createdAt: undefined,
          updatedAt: undefined,
        },
      ],
    })),
    listDeviceProfiles: vi.fn(async () => ({ totalCount: 0, result: [] })),
    listUsers: vi.fn(async () => ({ totalCount: 0, result: [] })),
    getUser: vi.fn(async () => ({
      user: {
        id: OTHER,
        email: "member@example.invalid",
        isAdmin: false,
        isActive: true,
        note: "keep",
      },
      createdAt: undefined,
      updatedAt: undefined,
    })),
    createUser: vi.fn(async () => ({ id: OTHER })),
    updateUser: vi.fn(async () => ({})),
    deleteUser: vi.fn(async () => ({})),
    updatePassword: vi.fn(async () => ({})),
    listApiKeys: vi.fn(async () => ({
      totalCount: 1,
      result: [
        {
          id: KEY,
          name: "ci",
          isAdmin: false,
          tenantId: TENANT,
          isReadOnly: false,
        },
      ],
    })),
    createApiKey: vi.fn(async () => ({ id: KEY, token: TOKEN })),
    deleteApiKey: vi.fn(async () => ({})),
  };
}

async function signedIn(role: Role) {
  const user = fakeUser(role);
  const upstream = {
    check: vi.fn(),
    close: vi.fn(),
    settings: vi.fn(),
    login: vi.fn(async () => user as unknown as ChirpStackUser),
  };
  const app = createApp(upstream as unknown as Upstream, testOptions);
  const login = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    headers: { "content-type": "application/json", origin: ORIGIN },
    payload: { email: "ops@example.invalid", password: "pw" },
  });
  expect(login.statusCode).toBe(200);
  const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
  const csrf = login.json().session.csrfToken as string;
  const call = (
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: object,
    csrfToken = csrf,
  ) =>
    app.inject({
      method,
      url,
      headers: {
        cookie,
        origin: ORIGIN,
        ...(method !== "GET" && csrfToken ? { "x-csrf-token": csrfToken } : {}),
        ...(payload ? { "content-type": "application/json" } : {}),
      },
      ...(payload ? { payload } : {}),
    });
  return { app, user, call };
}

test("tenant updates merge with the current tenant and validate input first", async () => {
  const { app, user, call } = await signedIn("admin");
  try {
    const bad = await call("PATCH", `/api/v1/tenants/${TENANT}`, {
      devAddrPrefixes: ["zz/8"],
    });
    expect(bad.statusCode).toBe(400);
    const unknown = await call("PATCH", `/api/v1/tenants/${TENANT}`, {
      id: OTHER,
    });
    expect(unknown.statusCode).toBe(400);
    const empty = await call("PATCH", `/api/v1/tenants/${TENANT}`, {});
    expect(empty.statusCode).toBe(400);
    expect(user.updateTenant).not.toHaveBeenCalled();

    const ok = await call("PATCH", `/api/v1/tenants/${TENANT}`, {
      name: "Renamed",
      maxDeviceCount: 0,
    });
    expect(ok.statusCode).toBe(200);
    expect(user.updateTenant).toHaveBeenCalledWith(
      expect.objectContaining({
        id: TENANT,
        name: "Renamed",
        maxDeviceCount: 0,
        description: "kept",
        maxGatewayCount: 5,
        tags: { site: "north" },
        devAddrPrefixes: ["01000000/8"],
      }),
      expect.anything(),
    );
    expect(ok.json().devAddrPrefixes).toEqual(["01000000/8"]);
  } finally {
    await app.close();
  }
});

test("writes need the CSRF token and upstream denials become 403", async () => {
  const { app, user, call } = await signedIn("member");
  try {
    const noToken = await call(
      "DELETE",
      `/api/v1/tenants/${TENANT}`,
      undefined,
      "",
    );
    expect(noToken.statusCode).toBe(403);
    expect(noToken.json().error.code).toBe("CSRF_REJECTED");
    expect(user.deleteTenant).not.toHaveBeenCalled();

    user.deleteTenant.mockRejectedValueOnce(
      new ChirpStackError(grpc.PERMISSION_DENIED),
    );
    const denied = await call("DELETE", `/api/v1/tenants/${TENANT}`);
    expect(denied.statusCode).toBe(403);
    expect(denied.json().error.code).toBe("ACCESS_DENIED");
  } finally {
    await app.close();
  }
});

test("only tenant admins can try to add members, so emails cannot be probed", async () => {
  const body = {
    email: "someone@example.invalid",
    isAdmin: false,
    isDeviceAdmin: false,
    isGatewayAdmin: false,
    applications: [],
    deviceProfiles: [],
  };
  const member = await signedIn("member");
  try {
    const response = await member.call(
      "POST",
      `/api/v1/tenants/${TENANT}/users`,
      body,
    );
    expect(response.statusCode).toBe(403);
    expect(member.user.addTenantUser).not.toHaveBeenCalled();
  } finally {
    await member.app.close();
  }

  const admin = await signedIn("tenant-admin");
  try {
    admin.user.addTenantUser.mockRejectedValueOnce(
      new ChirpStackError(grpc.NOT_FOUND),
    );
    const unknown = await admin.call(
      "POST",
      `/api/v1/tenants/${TENANT}/users`,
      body,
    );
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().error.message).toBe(
      "No ChirpStack user has this email address.",
    );

    // v4.20.2 reports a duplicate as INTERNAL, so the BFF checks first.
    const duplicate = await admin.call(
      "POST",
      `/api/v1/tenants/${TENANT}/users`,
      { ...body, email: "member@example.invalid" },
    );
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.message).toBe(
      "This user is already a member of the tenant.",
    );
    expect(admin.user.addTenantUser).toHaveBeenCalledTimes(1);

    const added = await admin.call(
      "POST",
      `/api/v1/tenants/${TENANT}/users`,
      body,
    );
    expect(added.statusCode).toBe(204);
  } finally {
    await admin.app.close();
  }
});

test("membership links must belong to the tenant", async () => {
  const { app, user, call } = await signedIn("tenant-admin");
  try {
    const foreign = await call(
      "PATCH",
      `/api/v1/tenants/${TENANT}/users/${OTHER}`,
      {
        applications: [{ applicationId: APP_ELSEWHERE, isReadOnly: false }],
        replaceApplications: true,
      },
    );
    expect(foreign.statusCode).toBe(400);
    expect(foreign.json().error.message).toBe(
      "An application does not belong to this tenant.",
    );
    const duplicated = await call(
      "PATCH",
      `/api/v1/tenants/${TENANT}/users/${OTHER}`,
      {
        applications: [
          { applicationId: APP_IN_TENANT, isReadOnly: true },
          { applicationId: APP_IN_TENANT, isReadOnly: false },
        ],
        replaceApplications: true,
      },
    );
    expect(duplicated.statusCode).toBe(400);
    expect(user.updateTenantUser).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

// Regression for ADR 042: the fake member already holds a read-only link to
// APP_IN_TENANT, as an existing scoped user would. Upstream replaces
// application assignments on every update and cannot report them, so no
// update may reach ChirpStack without an explicit, confirmed full list.
test("editing an existing scoped member never silently revokes or grants applications", async () => {
  const { app, user, call } = await signedIn("tenant-admin");
  const url = `/api/v1/tenants/${TENANT}/users/${OTHER}`;
  try {
    const detail = await call("GET", url);
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).not.toHaveProperty("applications");
    const reads = user.getTenantUser.mock.calls.length;

    for (const body of [
      { isGatewayAdmin: true },
      { isGatewayAdmin: true, applications: [] },
      { isGatewayAdmin: true, replaceApplications: true },
      {
        isGatewayAdmin: true,
        applications: [{ applicationId: APP_IN_TENANT, isReadOnly: true }],
        replaceApplications: false,
      },
      { deviceProfiles: [] },
    ]) {
      const refused = await call("PATCH", url, body);
      expect(refused.statusCode, JSON.stringify(body)).toBe(428);
      expect(refused.json().error.code).toBe("PRECONDITION_FAILED");
    }
    expect(user.getTenantUser.mock.calls.length).toBe(reads);
    expect(user.updateTenantUser).not.toHaveBeenCalled();

    // Confirmed: exactly the stated list is written, never the list Get
    // returned, and flags and device profile links carry over.
    const keep = [{ applicationId: APP_IN_TENANT, isReadOnly: true }];
    const kept = await call("PATCH", url, {
      isGatewayAdmin: true,
      applications: keep,
      replaceApplications: true,
    });
    expect(kept.statusCode).toBe(200);
    expect(user.updateTenantUser).toHaveBeenLastCalledWith(
      expect.objectContaining({
        isGatewayAdmin: true,
        isDeviceAdmin: true,
        applications: keep,
        deviceProfiles: [],
      }),
      expect.anything(),
    );
    expect(kept.json()).not.toHaveProperty("applications");

    user.getTenantUser.mockResolvedValueOnce({
      tenantUser: {
        tenantId: TENANT,
        userId: OTHER,
        email: "member@example.invalid",
        isAdmin: false,
        isDeviceAdmin: false,
        isGatewayAdmin: false,
        // What v4.20.2 returns: another member's link, with no owner.
        applications: [{ applicationId: APP_ELSEWHERE, isReadOnly: false }],
        deviceProfiles: [],
      },
    } as never);
    const cleared = await call("PATCH", url, {
      applications: [],
      replaceApplications: true,
    });
    expect(cleared.statusCode).toBe(200);
    expect(user.updateTenantUser).toHaveBeenLastCalledWith(
      expect.objectContaining({ applications: [] }),
      expect.anything(),
    );
  } finally {
    await app.close();
  }
});

test("API key tokens are returned once and revocation stays inside its scope", async () => {
  const { app, user, call } = await signedIn("tenant-admin");
  try {
    const created = await call("POST", `/api/v1/tenants/${TENANT}/api-keys`, {
      name: "ci",
      isReadOnly: true,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ id: KEY, token: TOKEN });
    expect(user.createApiKey).toHaveBeenCalledWith(
      { tenantId: TENANT },
      { name: "ci", isReadOnly: true },
      expect.anything(),
    );

    const listed = await call("GET", `/api/v1/tenants/${TENANT}/api-keys`);
    expect(listed.body).not.toContain(TOKEN);
    expect(listed.json().items).toEqual([
      { id: KEY, name: "ci", isReadOnly: false },
    ]);

    const missing = await call(
      "DELETE",
      `/api/v1/tenants/${TENANT}/api-keys/${OTHER}`,
    );
    expect(missing.statusCode).toBe(404);
    expect(user.deleteApiKey).not.toHaveBeenCalled();

    const revoked = await call(
      "DELETE",
      `/api/v1/tenants/${TENANT}/api-keys/${KEY}`,
    );
    expect(revoked.statusCode).toBe(204);
    expect(user.deleteApiKey).toHaveBeenCalledWith(KEY, expect.anything());
  } finally {
    await app.close();
  }
});

test("administrators cannot lock themselves out and user edits merge", async () => {
  const { app, user, call } = await signedIn("admin");
  try {
    for (const [method, url, body] of [
      ["DELETE", `/api/v1/users/${SELF}`, undefined],
      ["PATCH", `/api/v1/users/${SELF}`, { isAdmin: false }],
      ["PATCH", `/api/v1/users/${SELF}`, { isActive: false }],
      ["POST", `/api/v1/users/${SELF}/password`, { password: "long enough" }],
    ] as const) {
      const response = await call(method, url, body);
      expect(response.statusCode).toBe(400);
    }
    expect(user.deleteUser).not.toHaveBeenCalled();
    expect(user.updateUser).not.toHaveBeenCalled();
    expect(user.updatePassword).not.toHaveBeenCalled();

    const edited = await call("PATCH", `/api/v1/users/${OTHER}`, {
      isAdmin: true,
    });
    expect(edited.statusCode).toBe(200);
    expect(user.updateUser).toHaveBeenCalledWith(
      {
        id: OTHER,
        email: "member@example.invalid",
        isAdmin: true,
        isActive: true,
        note: "keep",
      },
      expect.anything(),
    );

    user.listUsers.mockResolvedValueOnce({
      totalCount: 1,
      result: [
        {
          id: OTHER,
          email: "member@example.invalid",
          isAdmin: false,
          isActive: true,
          createdAt: undefined,
          updatedAt: undefined,
        },
      ],
    } as never);
    const createCalls = user.createUser.mock.calls.length;
    const duplicate = await call("POST", "/api/v1/users", {
      email: "member@example.invalid",
      password: "secret-value",
      note: "",
      isAdmin: false,
      isActive: true,
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.body).not.toContain("secret-value");
    expect(user.createUser.mock.calls.length).toBe(createCalls);

    const short = await call("POST", "/api/v1/users", {
      email: "new@example.invalid",
      password: "seven77",
      note: "",
      isAdmin: false,
      isActive: true,
    });
    expect(short.statusCode).toBe(400);

    const invalid = await call("POST", "/api/v1/users", {
      email: "not-an-email",
      password: "x",
      note: "",
      isAdmin: false,
      isActive: true,
    });
    expect(invalid.statusCode).toBe(400);
  } finally {
    await app.close();
  }
});
