// Unit tier for M8 monitoring routes with a mocked upstream. Real
// summaries, search scope and streams are covered by the integration suite.
import { ChirpStackError, MetricKind } from "@bytecraft/chirpstack-client";
import type {
  ChirpStackUser,
  LogItem as UpstreamLogItem,
} from "@bytecraft/chirpstack-client";
import { afterEach, expect, test, vi } from "vitest";
import { createApp, testOptions } from "./app.ts";
import type { AppOptions, Upstream } from "./app.ts";

const ORIGIN = testOptions.publicOrigin;
const TENANT = "86de573b-6d80-4f7d-b022-7a5784c5a60e";
const ELSEWHERE = "0d6f0c6c-1bd1-4b0a-84a0-a2fd84c2b4c0";
const APP = "5f0c7a52-0f7e-4c42-9a51-8f6f1c0d2e11";
const DEV = "0102030405060708";
const GW = "aa555a0000000101";
const DEVICE = `/api/v1/tenants/${TENANT}/applications/${APP}/devices/${DEV}`;
const GATEWAY = `/api/v1/tenants/${TENANT}/gateways/${GW}`;
const STAMP = new Date("2026-12-11T10:00:00Z");
const denied = () => new ChirpStackError(7);

const item = (id: string, body: string): UpstreamLogItem => ({
  id,
  time: STAMP,
  description: "UnconfirmedDataUp",
  body,
  properties: { DevEUI: DEV },
});

/** Yields the given items, then waits until the bridge aborts. */
async function* live(items: UpstreamLogItem[], signal: AbortSignal) {
  for (const next of items) yield next;
  await new Promise((resolve) =>
    signal.addEventListener("abort", resolve, { once: true }),
  );
}

const metric = (name: string) => ({
  name,
  timestamps: [STAMP],
  datasets: [{ label: name, data: [1] }],
  kind: MetricKind.GAUGE,
});

function fakeUser() {
  return {
    profile: vi.fn(async () => ({
      user: {
        id: "4a0a2fd8-4c2b-4c0e-9d6f-0c6c1bd1b0a1",
        email: "ops@example.invalid",
        isAdmin: false,
        isActive: true,
        note: "",
      },
      tenants: [],
      applications: [],
      deviceProfiles: [],
    })),
    getApplication: vi.fn(async (id: string) => ({
      application: {
        id,
        tenantId: TENANT,
        name: "a",
        description: "",
        tags: {},
      },
    })),
    getDevice: vi.fn(async (devEui: string) => ({
      device: { devEui, applicationId: APP },
    })),
    getGateway: vi.fn(async (gatewayId: string) => ({
      gateway: { gatewayId, tenantId: TENANT },
    })),
    getVersion: vi.fn(async () => ({ version: "4.20.2" })),
    getDevicesSummary: vi.fn(async () => ({
      activeCount: 4,
      inactiveCount: 1,
      neverSeenCount: 2,
      drCount: { 5: 3, 0: 1 },
    })),
    getGatewaysSummary: vi.fn(async () => ({
      onlineCount: 2,
      offlineCount: 0,
      neverSeenCount: 1,
    })),
    globalSearch: vi.fn(async () => ({
      result: [
        {
          kind: "device",
          score: 0.9,
          tenantId: TENANT,
          tenantName: "Harbour",
          applicationId: APP,
          applicationName: "Cold chain",
          deviceDevEui: DEV,
          deviceName: "Reefer",
          gatewayId: "",
          gatewayName: "",
        },
        {
          kind: "gateway",
          score: 0.5,
          tenantId: TENANT,
          tenantName: "Harbour",
          applicationId: "",
          applicationName: "",
          deviceDevEui: "",
          deviceName: "",
          gatewayId: GW,
          gatewayName: "Dock gateway",
        },
        {
          kind: "something-new",
          score: 0.1,
          tenantId: TENANT,
          tenantName: "",
          applicationId: "",
          applicationName: "",
          deviceDevEui: "",
          deviceName: "",
          gatewayId: "",
          gatewayName: "",
        },
      ],
    })),
    getDeviceMetrics: vi.fn(async () => ({
      metrics: { temperature: metric("Temperature") },
      states: { door: { name: "Door", value: "closed" } },
    })),
    getDeviceLinkMetrics: vi.fn(async () => ({
      rxPackets: metric("rx"),
      gwRssi: metric("rssi"),
      gwSnr: metric("snr"),
      rxPacketsPerFreq: metric("freq"),
      rxPacketsPerDr: metric("dr"),
      errors: metric("errors"),
    })),
    streamDeviceFrames: vi.fn((_: string, signal: AbortSignal) =>
      live([item("1-0", '{"phy_payload":{"mhdr":{}}}')], signal),
    ),
    streamDeviceEvents: vi.fn((_: string, signal: AbortSignal) =>
      live([], signal),
    ),
    streamGatewayFrames: vi.fn((_: string, signal: AbortSignal) =>
      live([], signal),
    ),
  };
}

const opened: { close: () => Promise<unknown> }[] = [];
afterEach(async () => {
  while (opened.length) await opened.pop()!.close();
});

async function signedIn(options: Partial<AppOptions> = {}) {
  const user = fakeUser();
  const upstream = {
    check: vi.fn(),
    close: vi.fn(),
    settings: vi.fn(),
    login: vi.fn(async () => user as unknown as ChirpStackUser),
  };
  const app = createApp(upstream as unknown as Upstream, {
    ...testOptions,
    ...options,
  });
  opened.push(app);
  const login = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    headers: { "content-type": "application/json", origin: ORIGIN },
    payload: { email: "ops@example.invalid", password: "pw" },
  });
  const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
  const csrf = login.json().session.csrfToken as string;
  const get = (url: string) =>
    app.inject({ method: "GET", url, headers: { cookie, origin: ORIGIN } });
  /** Real socket, for streams that stay open. */
  const listen = async () => {
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    return (path: string, signal?: AbortSignal) =>
      fetch(`${address}${path}`, {
        headers: { cookie },
        ...(signal && { signal }),
      });
  };
  const logout = () =>
    app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { cookie, origin: ORIGIN, "x-csrf-token": csrf },
    });
  return { app, user, get, listen, logout };
}

/** Reads server-sent events until the stream ends. */
async function events(response: Response) {
  const text = await response.text();
  return text
    .split("\n\n")
    .filter((block) => block.startsWith("event:"))
    .map((block) => {
      const [event, data] = block.split("\n");
      return {
        event: event!.slice("event: ".length),
        data: JSON.parse(data!.slice("data: ".length)) as Record<
          string,
          unknown
        >,
      };
    });
}

test("summaries map upstream counts for the server and a tenant", async () => {
  const { user, get } = await signedIn();
  const server = await get("/api/v1/dashboard/summary");
  expect(server.json()).toEqual({
    scope: "server",
    devices: {
      active: 4,
      inactive: 1,
      neverSeen: 2,
      dataRates: [
        { dataRate: 0, count: 1 },
        { dataRate: 5, count: 3 },
      ],
    },
    gateways: { online: 2, offline: 0, neverSeen: 1 },
  });
  expect(user.getDevicesSummary).toHaveBeenLastCalledWith(
    "",
    expect.anything(),
  );
  const tenant = await get(`/api/v1/tenants/${TENANT}/dashboard/summary`);
  expect(tenant.json().scope).toBe("tenant");
  expect(user.getGatewaysSummary).toHaveBeenLastCalledWith(
    TENANT,
    expect.anything(),
  );
  user.getDevicesSummary.mockRejectedValueOnce(denied());
  expect((await get("/api/v1/dashboard/summary")).statusCode).toBe(403);
});

test("search is bounded and returns only known kinds", async () => {
  const { user, get } = await signedIn();
  const response = await get("/api/v1/search?q=reefer&limit=5");
  expect(user.globalSearch).toHaveBeenCalledWith(
    { search: "reefer", limit: 5, offset: 0 },
    expect.anything(),
  );
  expect(response.json().items).toEqual([
    {
      kind: "device",
      score: 0.9,
      tenantId: TENANT,
      tenantName: "Harbour",
      applicationId: APP,
      applicationName: "Cold chain",
      devEui: DEV,
      deviceName: "Reefer",
    },
    {
      kind: "gateway",
      score: 0.5,
      tenantId: TENANT,
      tenantName: "Harbour",
      gatewayId: GW,
      gatewayName: "Dock gateway",
    },
  ]);
  for (const query of ["", "?q=", "?q=x&limit=21", `?q=${"x".repeat(101)}`]) {
    expect((await get(`/api/v1/search${query}`)).statusCode, query).toBe(400);
  }
  expect(user.globalSearch).toHaveBeenCalledTimes(1);
});

test("device metrics check scope first and name every series", async () => {
  const { user, get } = await signedIn();
  const metrics = await get(`${DEVICE}/metrics?range=31d`);
  expect(metrics.json()).toMatchObject({
    range: "31d",
    aggregation: "day",
    measurements: [{ key: "temperature", name: "Temperature" }],
    states: [{ key: "door", name: "Door", value: "closed" }],
  });
  const link = await get(`${DEVICE}/link-metrics`);
  expect(link.json()).toMatchObject({
    range: "24h",
    gwRssi: { name: "rssi" },
    errors: { name: "errors" },
  });
  user.getDevice.mockResolvedValueOnce({
    device: { devEui: DEV, applicationId: ELSEWHERE },
  });
  expect((await get(`${DEVICE}/metrics`)).statusCode).toBe(404);
  expect((await get(`${DEVICE}/metrics?range=7d`)).statusCode).toBe(400);
});

test("version is passed through for global administrators only", async () => {
  const { user, get } = await signedIn();
  expect((await get("/api/v1/metadata/version")).json()).toEqual({
    version: "4.20.2",
  });
  user.getVersion.mockRejectedValueOnce(denied());
  expect((await get("/api/v1/metadata/version")).statusCode).toBe(403);
});

test("a stream checks scope before opening anything upstream", async () => {
  const { user, get } = await signedIn();
  user.getGateway.mockResolvedValueOnce({
    gateway: { gatewayId: GW, tenantId: ELSEWHERE },
  });
  const response = await get(`${GATEWAY}/frames/stream`);
  expect(response.statusCode).toBe(404);
  expect(response.headers["content-type"]).toContain("application/json");
  expect(user.streamGatewayFrames).not.toHaveBeenCalled();
  user.getDevice.mockRejectedValueOnce(denied());
  expect((await get(`${DEVICE}/events/stream`)).statusCode).toBe(403);
  expect(user.streamDeviceEvents).not.toHaveBeenCalled();
});

test("stream items are parsed, bounded and end with a reason", async () => {
  const { user, listen } = await signedIn({
    streamLimits: { maxItemBytes: 64, maxDurationMs: 300 },
  });
  user.streamDeviceFrames.mockImplementationOnce((_, signal) =>
    live(
      [
        item("1-0", '{"phy_payload":{"mhdr":{"f_type":"UnconfirmedDataUp"}}}'),
        item("2-0", JSON.stringify({ data: "x".repeat(100) })),
        item("3-0", "not json"),
      ],
      signal,
    ),
  );
  const fetcher = await listen();
  const response = await fetcher(`${DEVICE}/frames/stream`);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await events(response)).toEqual([
    {
      event: "item",
      data: {
        id: "1-0",
        time: STAMP.toISOString(),
        description: "UnconfirmedDataUp",
        properties: { DevEUI: DEV },
        body: { phy_payload: { mhdr: { f_type: "UnconfirmedDataUp" } } },
        truncated: false,
      },
    },
    {
      event: "item",
      data: expect.objectContaining({ id: "2-0", body: null, truncated: true }),
    },
    {
      event: "item",
      data: expect.objectContaining({ id: "3-0", body: "not json" }),
    },
    { event: "end", data: { reason: "expired" } },
  ]);
});

test("an upstream denial or outage mid-stream ends the view", async () => {
  const { user, listen } = await signedIn();
  user.streamDeviceEvents.mockImplementationOnce(async function* () {
    yield item("1-0", "{}");
    throw denied();
  });
  user.streamDeviceFrames.mockImplementationOnce(async function* () {
    yield* [];
    throw new ChirpStackError(14);
  });
  user.streamGatewayFrames.mockImplementationOnce(async function* () {
    yield* [];
  });
  const fetcher = await listen();
  const ends = async (path: string) =>
    (await events(await fetcher(path))).at(-1);
  expect(await ends(`${DEVICE}/events/stream`)).toEqual({
    event: "end",
    data: { reason: "permission-lost" },
  });
  expect(await ends(`${DEVICE}/frames/stream`)).toEqual({
    event: "end",
    data: { reason: "upstream-unavailable" },
  });
  expect(await ends(`${GATEWAY}/frames/stream`)).toEqual({
    event: "end",
    data: { reason: "upstream-closed" },
  });
});

test("losing access during a stream is detected by the periodic re-check", async () => {
  const { user, listen } = await signedIn({
    streamLimits: { recheckMs: 20 },
  });
  const fetcher = await listen();
  const pending = fetcher(`${DEVICE}/events/stream`);
  const response = await pending;
  user.getDevice.mockRejectedValue(denied());
  expect((await events(response)).at(-1)).toEqual({
    event: "end",
    data: { reason: "permission-lost" },
  });
});

test("signing out ends the session's open streams at once", async () => {
  const { listen, logout } = await signedIn();
  const fetcher = await listen();
  const response = await fetcher(`${GATEWAY}/frames/stream`);
  expect(response.status).toBe(200);
  const done = events(response);
  expect((await logout()).statusCode).toBe(204);
  expect((await done).at(-1)).toEqual({
    event: "end",
    data: { reason: "signed-out" },
  });
});

test("open streams are limited per session and released on close", async () => {
  const { user, listen } = await signedIn({
    streamLimits: { perSession: 2 },
  });
  const fetcher = await listen();
  const first = new AbortController();
  const second = new AbortController();
  expect((await fetcher(`${DEVICE}/frames/stream`, first.signal)).status).toBe(
    200,
  );
  expect((await fetcher(`${DEVICE}/events/stream`, second.signal)).status).toBe(
    200,
  );
  const third = await fetcher(`${GATEWAY}/frames/stream`);
  expect(third.status).toBe(429);
  expect((await third.json()).error.code).toBe("LIMIT_EXCEEDED");
  expect(user.streamGatewayFrames).not.toHaveBeenCalled();

  // Closing a view releases its slot and cancels the upstream stream.
  first.abort();
  await vi.waitFor(async () => {
    const retry = new AbortController();
    const response = await fetcher(`${GATEWAY}/frames/stream`, retry.signal);
    retry.abort();
    expect(response.status).toBe(200);
  });
  const signal = user.streamDeviceFrames.mock.calls[0]![1];
  expect(signal.aborted).toBe(true);
  second.abort();
});
