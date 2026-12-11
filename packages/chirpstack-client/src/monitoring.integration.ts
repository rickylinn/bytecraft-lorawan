// M8 summaries, search, metrics and live streams against the real,
// digest-pinned ChirpStack v4.20.2 lab started by infra/scripts/test-stack.sh.
// Every call runs as a real user. One synthetic Semtech UDP packet through
// the lab gateway bridge gives a disposable ABP device a real uplink, so the
// streams and metrics carry ChirpStack's own data. No physical gateway or
// radio is involved, and nothing leaves the loopback lab.
import { randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  CodecRuntime,
  DeviceProfile,
  MacVersion,
  MeasurementKind,
  RegParamsRevision,
  Region,
  createChirpStackClient,
} from "./index.js";
import type { ChirpStackUser, LogItem, Tenant } from "./index.js";
import { Aggregation } from "./generated/common/common.js";
import { pushData, unconfirmedUplink } from "./fixtures/uplink.js";

const endpoint = process.env.BYTECRAFT_M1_LAB_GRPC ?? "";
const fixtureDirectory = process.env.BYTECRAFT_M1_LAB_DIR ?? "";
const udp = process.env.BYTECRAFT_M1_LAB_UDP ?? "";
if (
  !/^127\.0\.0\.1:\d+$/.test(endpoint) ||
  !/^127\.0\.0\.1:\d+$/.test(udp) ||
  !fixtureDirectory
) {
  throw new Error(
    "Monitoring integration requires the loopback fixture from infra/scripts/test-stack.sh.",
  );
}

const client = createChirpStackClient({
  endpoint,
  security: { tls: false },
  timeoutMs: 5000,
});
const tag = randomBytes(5).toString("hex");
const operator = {
  email: "admin",
  password: readFileSync(`${fixtureDirectory}/operator`, "utf8").trim(),
};
const denied = { code: "ACCESS_DENIED", statusCode: 403 };
const hex = (bytes: number) => randomBytes(bytes).toString("hex");

const tenantFields = (name: string): Tenant => ({
  id: "",
  name,
  description: "",
  canHaveGateways: true,
  privateGatewaysUp: false,
  privateGatewaysDown: false,
  maxGatewayCount: 0,
  maxDeviceCount: 0,
  tags: {},
  devAddrPrefixes: [],
});

let admin: ChirpStackUser;
let tenantA: string;
let tenantB: string;
let application: string;
let profile: string;
const devEui = hex(8);
const gatewayId = hex(8);
const session = {
  devAddr: `01${hex(3)}`,
  appSKey: hex(16),
  nwkSKey: hex(16),
};
const people = new Map<string, ChirpStackUser>();
const as = (name: string) => people.get(name)!;

async function person(
  name: string,
  membership?: {
    tenantId: string;
    isAdmin?: boolean;
    isGatewayAdmin?: boolean;
    isDeviceAdmin?: boolean;
    applications?: { applicationId: string; isReadOnly: boolean }[];
  },
) {
  const email = `m8-${name}-${tag}@example.invalid`;
  const password = hex(18);
  await admin.createUser(
    { id: "", email, isAdmin: false, isActive: true, note: "" },
    password,
  );
  if (membership) {
    await admin.addTenantUser({
      userId: "",
      email,
      isAdmin: false,
      isDeviceAdmin: false,
      isGatewayAdmin: false,
      applications: [],
      deviceProfiles: [],
      ...membership,
    });
  }
  people.set(name, await client.login({ email, password }));
}

/** Reads a stream until `found` matches or the time runs out. */
async function waitFor(
  open: (signal: AbortSignal) => AsyncIterable<LogItem>,
  found: (item: LogItem) => boolean,
  ms = 20_000,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  const seen: LogItem[] = [];
  try {
    for await (const item of open(controller.signal)) {
      seen.push(item);
      if (found(item)) return { item, seen };
    }
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  throw new Error(
    `Stream ended without the expected item (${seen.map((i) => i.description).join(", ")})`,
  );
}

function send(packet: Buffer) {
  const [host, port] = udp.split(":");
  const socket = createSocket("udp4");
  return new Promise<void>((resolve, reject) =>
    socket.send(packet, Number(port), host, (error) => {
      socket.close();
      if (error) reject(error);
      else resolve();
    }),
  );
}

const uplink = (fCnt: number, temperature: number) =>
  pushData(
    gatewayId,
    unconfirmedUplink({
      devAddr: session.devAddr,
      fCnt,
      fPort: 2,
      payload: Buffer.from([temperature]),
      appSKey: session.appSKey,
      nwkSKey: session.nwkSKey,
    }),
  );

beforeAll(async () => {
  admin = await client.login(operator);
  tenantA = (await admin.createTenant(tenantFields(`m8-${tag}-a`))).id;
  tenantB = (await admin.createTenant(tenantFields(`m8-${tag}-b`))).id;
  application = (
    await admin.createApplication({
      id: "",
      tenantId: tenantA,
      name: `m8-${tag}-cold-chain`,
      description: "",
      tags: {},
    })
  ).id;
  profile = (
    await admin.createDeviceProfile(
      DeviceProfile.fromPartial({
        tenantId: tenantA,
        name: `m8-${tag}-probe`,
        region: Region.EU868,
        macVersion: MacVersion.LORAWAN_1_0_3,
        regParamsRevision: RegParamsRevision.A,
        adrAlgorithmId: "default",
        supportsOtaa: false,
        uplinkInterval: 3600,
        abpRx1Delay: 1,
        abpRx2Freq: 869525000,
        payloadCodecRuntime: CodecRuntime.JS,
        payloadCodecScript:
          "function decodeUplink(input) { return { data: { temperature: input.bytes[0] } }; }",
        measurements: {
          temperature: { name: "Temperature", kind: MeasurementKind.GAUGE },
        },
      }),
    )
  ).id;
  await admin.createDevice({
    devEui,
    name: `m8-${tag}-probe`,
    description: "",
    applicationId: application,
    deviceProfileId: profile,
    skipFcntCheck: true,
    isDisabled: false,
    variables: {},
    tags: { site: `dock-${tag}` },
    joinEui: "",
  });
  await admin.activateDevice({
    devEui,
    devAddr: session.devAddr,
    appSKey: session.appSKey,
    nwkSEncKey: session.nwkSKey,
    sNwkSIntKey: session.nwkSKey,
    fNwkSIntKey: session.nwkSKey,
    fCntUp: 0,
    nFCntDown: 0,
    aFCntDown: 0,
  });
  await admin.createGateway({
    gatewayId,
    name: `m8-${tag}-dock-gateway`,
    description: "",
    location: {
      latitude: 0,
      longitude: 0,
      altitude: 0,
      source: 0,
      accuracy: 0,
    },
    tenantId: tenantA,
    tags: {},
    metadata: {},
    statsInterval: 30,
    downlinkPriority: 0,
  });
  await person("tenant-admin", { tenantId: tenantA, isAdmin: true });
  await person("device-admin", { tenantId: tenantA, isDeviceAdmin: true });
  await person("gateway-admin", { tenantId: tenantA, isGatewayAdmin: true });
  await person("regular", { tenantId: tenantA });
  await person("app-reader", {
    tenantId: tenantA,
    applications: [{ applicationId: application, isReadOnly: true }],
  });
  await person("outsider", { tenantId: tenantB, isAdmin: true });
  await person("no-tenant");
});

afterAll(async () => {
  await admin.deleteApplication(application).catch(() => undefined);
  await admin.deleteGateway(gatewayId).catch(() => undefined);
  await admin.deleteDeviceProfile(profile).catch(() => undefined);
  client.close();
});

test("server summaries are global-admin only; tenant summaries need membership", async () => {
  const server = await admin.getDevicesSummary("");
  expect(
    server.activeCount + server.inactiveCount + server.neverSeenCount,
  ).toBeGreaterThan(0);
  await expect(admin.getGatewaysSummary("")).resolves.toBeDefined();
  for (const name of ["tenant-admin", "regular", "outsider", "no-tenant"]) {
    await expect(as(name).getDevicesSummary(""), name).rejects.toMatchObject(
      denied,
    );
    await expect(as(name).getGatewaysSummary(""), name).rejects.toMatchObject(
      denied,
    );
  }
  // Any member reads the tenant's counts, including devices in applications
  // they cannot open (ADR 063): the counts are tenant-wide.
  for (const name of [
    "tenant-admin",
    "gateway-admin",
    "regular",
    "app-reader",
  ]) {
    const devices = await as(name).getDevicesSummary(tenantA);
    expect(
      devices.activeCount + devices.inactiveCount + devices.neverSeenCount,
      name,
    ).toBe(1);
    const gateways = await as(name).getGatewaysSummary(tenantA);
    expect(
      gateways.onlineCount + gateways.offlineCount + gateways.neverSeenCount,
      name,
    ).toBe(1);
  }
  for (const name of ["outsider", "no-tenant"]) {
    await expect(
      as(name).getDevicesSummary(tenantA),
      name,
    ).rejects.toMatchObject(denied);
    await expect(
      as(name).getGatewaysSummary(tenantA),
      name,
    ).rejects.toMatchObject(denied);
  }
});

test("global search returns only what each user may open", async () => {
  const kinds = async (user: ChirpStackUser) =>
    (
      await user.globalSearch({ search: `m8-${tag}`, limit: 20, offset: 0 })
    ).result
      .map((row) => row.kind)
      .sort();
  expect(await kinds(admin)).toEqual([
    "application",
    "device",
    "gateway",
    "tenant",
    "tenant",
  ]);
  expect(await kinds(as("tenant-admin"))).toEqual([
    "application",
    "device",
    "gateway",
    "tenant",
  ]);
  expect(await kinds(as("device-admin"))).toEqual([
    "application",
    "device",
    "gateway",
    "tenant",
  ]);
  // Members without an application link see the tenant and its gateways only.
  expect(await kinds(as("regular"))).toEqual(["gateway", "tenant"]);
  expect(await kinds(as("gateway-admin"))).toEqual(["gateway", "tenant"]);
  expect(await kinds(as("app-reader"))).toEqual([
    "application",
    "device",
    "gateway",
    "tenant",
  ]);
  expect(await kinds(as("outsider"))).toEqual(["tenant"]);
  expect(await kinds(as("no-tenant"))).toEqual([]);

  const device = (
    await admin.globalSearch({ search: devEui, limit: 5, offset: 0 })
  ).result.find((row) => row.kind === "device");
  expect(device).toMatchObject({
    tenantId: tenantA,
    applicationId: application,
    deviceDevEui: devEui,
  });
  // Pinned behaviour: `key:value` is cut from the text and OR'ed with a name
  // match, so a tag-only search matches every name (`ilike '%%'`). It widens
  // rather than filters, which is why ByteCraft does not offer tag search.
  const tagOnly = await admin.globalSearch({
    search: `site:dock-${tag}`,
    limit: 100,
    offset: 0,
  });
  expect(tagOnly.result.map((row) => row.deviceDevEui)).toContain(devEui);
  expect(tagOnly.result.length).toBeGreaterThan(1);
});

test("the server version is readable by global administrators only", async () => {
  expect((await admin.getVersion()).version).toMatch(/^4\.20\.2/);
  for (const name of ["tenant-admin", "regular"]) {
    await expect(as(name).getVersion(), name).rejects.toMatchObject(denied);
  }
});

test("streams authorize at open and refuse users without read access", async () => {
  const consume = async (stream: AsyncIterable<LogItem>) => {
    for await (const item of stream) void item;
  };
  for (const name of ["regular", "gateway-admin", "outsider", "no-tenant"]) {
    const controller = new AbortController();
    await expect(
      consume(as(name).streamDeviceEvents(devEui, controller.signal)),
      name,
    ).rejects.toMatchObject(denied);
    await expect(
      consume(as(name).streamDeviceFrames(devEui, controller.signal)),
      name,
    ).rejects.toMatchObject(denied);
  }
  for (const name of ["outsider", "no-tenant"]) {
    await expect(
      consume(
        as(name).streamGatewayFrames(gatewayId, new AbortController().signal),
      ),
      name,
    ).rejects.toMatchObject(denied);
  }
});

test("a lab uplink reaches the gateway, device frame and event streams", async () => {
  const reader = as("app-reader");
  const isData = (item: LogItem) => item.description === "UnconfirmedDataUp";
  // Open all three before sending; each also replays retained history.
  const gateway = waitFor(
    (signal) => as("gateway-admin").streamGatewayFrames(gatewayId, signal),
    isData,
  );
  const frames = waitFor(
    (signal) => reader.streamDeviceFrames(devEui, signal),
    isData,
  );
  const events = waitFor(
    (signal) => reader.streamDeviceEvents(devEui, signal),
    (item) => item.description === "up",
  );
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await send(uplink(0, 21));

  const gatewayFrame = (await gateway).item;
  expect(JSON.parse(gatewayFrame.body)).toMatchObject({
    phy_payload: { mhdr: { f_type: "UnconfirmedDataUp" } },
  });
  const deviceFrame = (await frames).item;
  expect(deviceFrame.properties).toMatchObject({
    DevEUI: devEui,
    DevAddr: session.devAddr,
  });
  const event = (await events).item;
  const up = JSON.parse(event.body) as Record<string, unknown>;
  expect(up).toMatchObject({
    deviceInfo: { devEui, applicationId: application },
    devAddr: session.devAddr,
    fPort: 2,
    object: { temperature: 21 },
  });
  // Events and frames carry no session or root keys.
  for (const body of [gatewayFrame.body, deviceFrame.body, event.body]) {
    expect(body).not.toContain(session.appSKey);
    expect(body).not.toContain(session.nwkSKey);
  }
});

test("device metrics record the uplink; link metrics count it", async () => {
  const end = new Date(Date.now() + 3_600_000);
  const start = new Date(end.getTime() - 24 * 3_600_000);
  await expect
    .poll(
      async () => {
        const link = await as("app-reader").getDeviceLinkMetrics({
          devEui,
          start,
          end,
          aggregation: Aggregation.HOUR,
        });
        return link.rxPackets?.datasets[0]?.data.reduce((a, b) => a + b, 0);
      },
      { timeout: 15_000, interval: 1000 },
    )
    .toBeGreaterThanOrEqual(1);
  const metrics = await as("app-reader").getDeviceMetrics({
    devEui,
    start,
    end,
    aggregation: Aggregation.HOUR,
  });
  expect(metrics.metrics.temperature?.name).toBe("Temperature");
  expect(metrics.metrics.temperature?.datasets[0]?.data).toContain(21);
  for (const name of ["regular", "outsider"]) {
    await expect(
      as(name).getDeviceLinkMetrics({
        devEui,
        start,
        end,
        aggregation: Aggregation.HOUR,
      }),
      name,
    ).rejects.toMatchObject(denied);
  }
  // The device is now active in the tenant summary.
  expect((await as("regular").getDevicesSummary(tenantA)).activeCount).toBe(1);
});

test("cancelling a stream ends it quietly", async () => {
  const controller = new AbortController();
  const started = Date.now();
  const reading = (async () => {
    let count = 0;
    for await (const item of admin.streamDeviceFrames(
      devEui,
      controller.signal,
    )) {
      void item;
      count += 1;
    }
    return count;
  })();
  setTimeout(() => controller.abort(), 1500);
  // History replays first; then the abort ends the loop without an error.
  await expect(reading).resolves.toBeGreaterThanOrEqual(1);
  expect(Date.now() - started).toBeLessThan(10_000);
});
