// Unit tier for M4 gateway routes with a mocked upstream. Real ChirpStack
// behaviour (authorization, duplicates, metrics) is covered by the
// integration and stack suites.
import {
  Aggregation,
  ChirpStackError,
  GatewayState,
  ListGatewaysRequest_OrderBy,
  MetricKind,
} from "@bytecraft/chirpstack-client";
import type { ChirpStackUser } from "@bytecraft/chirpstack-client";
import { expect, test, vi } from "vitest";
import { createApp, testOptions } from "./app.ts";
import type { AppOptions, Upstream } from "./app.ts";

const grpc = { INTERNAL: 13, PERMISSION_DENIED: 7 } as const;
const ORIGIN = testOptions.publicOrigin;
const TENANT = "86de573b-6d80-4f7d-b022-7a5784c5a60e";
const ELSEWHERE = "0d6f0c6c-1bd1-4b0a-84a0-a2fd84c2b4c0";
const GW = "0016c001f1500812";
const BASE = `/api/v1/tenants/${TENANT}/gateways`;
const KEY_PEM =
  "-----BEGIN PRIVATE KEY-----\nunit-test-not-a-real-key\n-----END PRIVATE KEY-----\n";
const LAST_SEEN = new Date("2026-12-10T10:00:00Z");

const metric = (name: string) => ({
  name,
  timestamps: [new Date("2026-12-10T09:00:00Z")],
  datasets: [
    { label: "868300000", data: [2] },
    { label: "868100000", data: [5] },
  ],
  kind: MetricKind.ABSOLUTE,
});

function fakeUser(gatewayTenant = TENANT) {
  const gateway = {
    gatewayId: GW,
    tenantId: gatewayTenant,
    name: "Harbour roof",
    description: "kept",
    location: {
      latitude: 0,
      longitude: 0,
      altitude: 0,
      source: 0,
      accuracy: 0,
    },
    tags: { site: "north" },
    metadata: { model: "reported-by-bridge" },
    statsInterval: 30,
    downlinkPriority: 10,
  };
  return {
    profile: vi.fn(async () => ({
      user: {
        id: "4a0a2fd8-4c2b-4c0e-9d6f-0c6c1bd1b0a1",
        email: "ops@example.invalid",
        isAdmin: true,
        isActive: true,
        note: "",
      },
      tenants: [],
      applications: [],
      deviceProfiles: [],
    })),
    getTenant: vi.fn(async () => ({
      tenant: { id: TENANT, canHaveGateways: true, maxGatewayCount: 0 },
    })),
    listGateways: vi.fn(async () => ({
      totalCount: 1,
      result: [
        {
          tenantId: gatewayTenant,
          gatewayId: GW,
          name: gateway.name,
          description: gateway.description,
          location: gateway.location,
          properties: {},
          createdAt: LAST_SEEN,
          updatedAt: LAST_SEEN,
          lastSeenAt: LAST_SEEN,
          state: GatewayState.OFFLINE,
          downlinkPriority: 10,
        },
      ],
    })),
    getGateway: vi.fn(async () => ({
      gateway: { ...gateway },
      createdAt: LAST_SEEN,
      updatedAt: LAST_SEEN,
      lastSeenAt: LAST_SEEN,
    })),
    createGateway: vi.fn(async () => ({})),
    updateGateway: vi.fn(async () => ({})),
    deleteGateway: vi.fn(async () => ({})),
    generateGatewayClientCertificate: vi.fn(async () => ({
      tlsCert: "-----BEGIN CERTIFICATE-----\ncert\n-----END CERTIFICATE-----\n",
      tlsKey: KEY_PEM,
      caCert: "-----BEGIN CERTIFICATE-----\nca\n-----END CERTIFICATE-----\n",
      expiresAt: new Date("2027-12-10T00:00:00Z"),
    })),
    getGatewayMetrics: vi.fn(async () => ({
      rxPackets: metric("Received"),
      txPackets: metric("Transmitted"),
      rxPacketsPerFreq: metric("Received / frequency"),
      txPacketsPerFreq: metric("Transmitted / frequency"),
      rxPacketsPerDr: metric("Received / DR"),
      txPacketsPerDr: metric("Transmitted / DR"),
      txPacketsPerStatus: metric("TX packets / status"),
    })),
    getGatewayDutyCycleMetrics: vi.fn(async () => ({
      maxLoadPercentage: metric("Percentage of max tx duty-cycle"),
      windowPercentage: metric("Tx duty-cycle"),
    })),
  };
}

async function signedIn(
  options: { gatewayTenant?: string; certificates?: boolean } = {},
) {
  const user = fakeUser(options.gatewayTenant);
  const upstream = {
    check: vi.fn(),
    close: vi.fn(),
    settings: vi.fn(),
    login: vi.fn(async () => user as unknown as ChirpStackUser),
  };
  const lines: string[] = [];
  const appOptions: AppOptions = {
    ...testOptions,
    logLevel: "info",
    // Capture the structured log to prove key material never reaches it.
    logStream: { write: (line) => void lines.push(line) },
    gatewayCertificates: options.certificates ?? false,
  };
  const app = createApp(upstream as unknown as Upstream, appOptions);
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
  ) =>
    app.inject({
      method,
      url,
      headers: {
        cookie,
        origin: ORIGIN,
        ...(method !== "GET" ? { "x-csrf-token": csrf } : {}),
        ...(payload ? { "content-type": "application/json" } : {}),
      },
      ...(payload ? { payload } : {}),
    });
  return { app, user, call, lines };
}

const valid = {
  gatewayId: "0016C001F1500813",
  name: "Quay gateway",
  description: "",
  location: { latitude: 1.29, longitude: 103.85, altitude: 12 },
  tags: {},
  statsInterval: 30,
  downlinkPriority: 10,
};

test("the list forwards search, order and paging, and reports upstream state", async () => {
  const { app, user, call } = await signedIn();
  try {
    const response = await call(
      "GET",
      `${BASE}?limit=10&offset=20&search=roof&orderBy=lastSeenAt&desc=true`,
    );
    expect(response.statusCode).toBe(200);
    expect(user.listGateways).toHaveBeenCalledWith(
      {
        tenantId: TENANT,
        limit: 10,
        offset: 20,
        search: "roof",
        multicastGroupId: "",
        orderBy: ListGatewaysRequest_OrderBy.LAST_SEEN_AT,
        orderByDesc: true,
      },
      expect.anything(),
    );
    const body = response.json();
    expect(body).toMatchObject({ totalCount: 1, limit: 10, offset: 20 });
    // 0, 0, 0 is ChirpStack's "no location", not a real point.
    expect(body.items[0]).toMatchObject({
      gatewayId: GW,
      state: "offline",
      lastSeenAt: LAST_SEEN.toISOString(),
      location: null,
    });

    for (const query of [
      "limit=0",
      "limit=101",
      "orderBy=tenant",
      "desc=yes",
      "unknown=1",
    ]) {
      expect((await call("GET", `${BASE}?${query}`)).statusCode).toBe(400);
    }
    expect((await call("GET", "/api/v1/tenants/x/gateways")).statusCode).toBe(
      400,
    );
  } finally {
    await app.close();
  }
});

test("invalid gateway IDs and inputs are refused before any upstream call", async () => {
  const { app, user, call } = await signedIn();
  try {
    for (const gatewayId of [
      "",
      "0016c001f150081",
      "0016c001f15008123",
      "0016c001f150081g",
      "00-16-c0-01-f1-50-08-12",
    ]) {
      const response = await call("POST", BASE, { ...valid, gatewayId });
      expect(response.statusCode).toBe(400);
    }
    for (const patch of [
      { name: "" },
      { location: { latitude: 91, longitude: 0, altitude: 0 } },
      { statsInterval: 0 },
      { downlinkPriority: 0 },
      { metadata: { model: "forged" } },
      { tenantId: ELSEWHERE },
      {},
    ]) {
      const response = await call("POST", BASE, { ...valid, ...patch });
      if (Object.keys(patch).length) expect(response.statusCode).toBe(400);
      const edited = await call("PATCH", `${BASE}/${GW}`, patch);
      expect(edited.statusCode).toBe(400);
    }
    expect((await call("GET", `${BASE}/not-an-eui`)).statusCode).toBe(400);
    expect(user.createGateway).not.toHaveBeenCalled();
    expect(user.updateGateway).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("registration normalises the ID and names duplicates and tenant limits", async () => {
  const { app, user, call } = await signedIn();
  try {
    // Not visible to the caller (missing or another tenant): create runs.
    user.getGateway.mockRejectedValueOnce(
      new ChirpStackError(grpc.PERMISSION_DENIED),
    );
    const created = await call("POST", BASE, valid);
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ gatewayId: "0016c001f1500813" });
    expect(user.createGateway).toHaveBeenCalledWith(
      expect.objectContaining({
        gatewayId: "0016c001f1500813",
        tenantId: TENANT,
        location: expect.objectContaining({ latitude: 1.29, altitude: 12 }),
        metadata: {},
      }),
      expect.anything(),
    );

    // Visible duplicate: refused without a write.
    user.createGateway.mockClear();
    const visible = await call("POST", BASE, valid);
    expect(visible.statusCode).toBe(409);
    expect(user.createGateway).not.toHaveBeenCalled();

    // Invisible duplicate: v4.20.2 answers INTERNAL; Bytecraft says 409.
    user.getGateway.mockRejectedValueOnce(
      new ChirpStackError(grpc.PERMISSION_DENIED),
    );
    user.createGateway.mockRejectedValueOnce(
      new ChirpStackError(grpc.INTERNAL),
    );
    const hidden = await call("POST", BASE, valid);
    expect(hidden.statusCode).toBe(409);
    expect(hidden.json().error.code).toBe("CONFLICT");

    user.getTenant.mockResolvedValueOnce({
      tenant: { id: TENANT, canHaveGateways: false, maxGatewayCount: 0 },
    });
    const notAllowed = await call("POST", BASE, valid);
    expect(notAllowed.statusCode).toBe(400);

    user.getTenant.mockResolvedValueOnce({
      tenant: { id: TENANT, canHaveGateways: true, maxGatewayCount: 1 },
    });
    const full = await call("POST", BASE, valid);
    expect(full.statusCode).toBe(400);
    expect(full.json().error.code).toBe("LIMIT_EXCEEDED");
  } finally {
    await app.close();
  }
});

test("detail takes state from ChirpStack's list and merges edits", async () => {
  const { app, user, call } = await signedIn();
  try {
    const detail = await call("GET", `${BASE}/${GW.toUpperCase()}`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      gatewayId: GW,
      tenantId: TENANT,
      state: "offline",
      location: null,
      metadata: { model: "reported-by-bridge" },
      certificates: false,
    });
    expect(user.getGateway).toHaveBeenCalledWith(GW, expect.anything());

    const edited = await call("PATCH", `${BASE}/${GW}`, {
      name: "Renamed",
      location: { latitude: 1.5, longitude: 103.8, altitude: 0 },
    });
    expect(edited.statusCode).toBe(200);
    expect(user.updateGateway).toHaveBeenCalledWith(
      expect.objectContaining({
        gatewayId: GW,
        tenantId: TENANT,
        name: "Renamed",
        description: "kept",
        tags: { site: "north" },
        statsInterval: 30,
        downlinkPriority: 10,
        location: expect.objectContaining({ latitude: 1.5, longitude: 103.8 }),
      }),
      expect.anything(),
    );

    // Clearing the location writes ChirpStack's 0, 0, 0.
    await call("PATCH", `${BASE}/${GW}`, { location: null });
    expect(user.updateGateway).toHaveBeenLastCalledWith(
      expect.objectContaining({
        location: expect.objectContaining({
          latitude: 0,
          longitude: 0,
          altitude: 0,
        }),
      }),
      expect.anything(),
    );

    const removed = await call("DELETE", `${BASE}/${GW}`);
    expect(removed.statusCode).toBe(204);
    expect(user.deleteGateway).toHaveBeenCalledWith(GW, expect.anything());
  } finally {
    await app.close();
  }
});

test("a gateway of another tenant is refused on every route under this tenant", async () => {
  const { app, user, call } = await signedIn({
    gatewayTenant: ELSEWHERE,
    certificates: true,
  });
  try {
    const attempts = [
      call("GET", `${BASE}/${GW}`),
      call("PATCH", `${BASE}/${GW}`, { name: "Hijacked" }),
      call("DELETE", `${BASE}/${GW}`),
      call("GET", `${BASE}/${GW}/metrics`),
      call("GET", `${BASE}/${GW}/duty-cycle-metrics`),
      call("POST", `${BASE}/${GW}/certificate`),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.statusCode).toBe(404);
    }
    expect(user.updateGateway).not.toHaveBeenCalled();
    expect(user.deleteGateway).not.toHaveBeenCalled();
    expect(user.getGatewayMetrics).not.toHaveBeenCalled();
    expect(user.generateGatewayClientCertificate).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("upstream denials pass through without a write", async () => {
  const { app, user, call } = await signedIn();
  try {
    user.getGateway.mockRejectedValue(
      new ChirpStackError(grpc.PERMISSION_DENIED),
    );
    expect((await call("GET", `${BASE}/${GW}`)).statusCode).toBe(403);
    expect(
      (await call("PATCH", `${BASE}/${GW}`, { name: "x" })).statusCode,
    ).toBe(403);
    expect((await call("DELETE", `${BASE}/${GW}`)).statusCode).toBe(403);
    expect(user.updateGateway).not.toHaveBeenCalled();
    expect(user.deleteGateway).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("metrics use bounded presets and report the aggregation", async () => {
  const { app, user, call } = await signedIn();
  try {
    const day = await call("GET", `${BASE}/${GW}/metrics`);
    expect(day.statusCode).toBe(200);
    expect(day.json()).toMatchObject({ range: "24h", aggregation: "hour" });
    const month = await call("GET", `${BASE}/${GW}/metrics?range=31d`);
    expect(month.json().aggregation).toBe("day");
    const year = await call("GET", `${BASE}/${GW}/metrics?range=1y`);
    expect(year.json().aggregation).toBe("month");
    const calls = user.getGatewayMetrics.mock.calls as unknown as [
      { start: Date; end: Date; aggregation: Aggregation },
    ][];
    expect(calls.map(([input]) => input.aggregation)).toEqual([
      Aggregation.HOUR,
      Aggregation.DAY,
      Aggregation.MONTH,
    ]);
    const [first] = calls[0]!;
    expect(first.end.getTime() - first.start.getTime()).toBe(86_400_000);
    // Datasets are sorted for a stable legend; values are passed through.
    expect(day.json().rxPacketsPerFrequency.datasets).toEqual([
      { label: "868100000", data: [5] },
      { label: "868300000", data: [2] },
    ]);
    expect(
      (await call("GET", `${BASE}/${GW}/metrics?range=10y`)).statusCode,
    ).toBe(400);
    expect(
      (await call("GET", `${BASE}/${GW}/metrics?start=2020-01-01`)).statusCode,
    ).toBe(400);

    const duty = await call("GET", `${BASE}/${GW}/duty-cycle-metrics`);
    expect(duty.statusCode).toBe(200);
    expect(duty.json().maxLoadPercentage.kind).toBe("absolute");
  } finally {
    await app.close();
  }
});

test("certificates are refused unless the deployment declares a CA", async () => {
  const { app, user, call } = await signedIn({ certificates: false });
  try {
    const response = await call("POST", `${BASE}/${GW}/certificate`);
    expect(response.statusCode).toBe(501);
    expect(response.json().error.code).toBe("UNSUPPORTED_CAPABILITY");
    expect(user.generateGatewayClientCertificate).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("a certificate is returned once, uncached and never logged", async () => {
  const { app, user, call, lines } = await signedIn({ certificates: true });
  try {
    const response = await call("POST", `${BASE}/${GW}/certificate`);
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toMatchObject({
      tlsKey: KEY_PEM,
      expiresAt: "2027-12-10T00:00:00.000Z",
    });
    expect(user.generateGatewayClientCertificate).toHaveBeenCalledTimes(1);
    expect(lines.join("\n")).toContain("gateway-certificate");
    expect(lines.join("\n")).not.toContain("unit-test-not-a-real-key");
    const detail = await call("GET", `${BASE}/${GW}`);
    expect(detail.json().certificates).toBe(true);
    expect(detail.body).not.toContain("unit-test-not-a-real-key");
  } finally {
    await app.close();
  }
});
