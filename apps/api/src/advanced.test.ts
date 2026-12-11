// Unit tier for M9 routes with a mocked upstream: path scope, confirmations,
// key redaction, firmware handling and the queue read guard. Role behavior
// against the real server is in the integration suite.
import { createHash } from "node:crypto";
import {
  ChirpStackError,
  GatewayState,
  MulticastGroupSchedulingType,
  MulticastGroupType,
  Region,
  RequestFragmentationSessionStatus,
} from "@bytecraft/chirpstack-client";
import type { ChirpStackUser } from "@bytecraft/chirpstack-client";
import { FUOTA_MAX_PAYLOAD_BYTES } from "@bytecraft/shared";
import { afterEach, expect, test, vi } from "vitest";
import { createApp, testOptions } from "./app.ts";
import type { Upstream } from "./app.ts";

const ORIGIN = testOptions.publicOrigin;
const TENANT = "86de573b-6d80-4f7d-b022-7a5784c5a60e";
const OTHER_TENANT = "0d6f0c6c-1bd1-4b0a-84a0-a2fd84c2b4c0";
const APP = "5f0c7a52-0f7e-4c42-9a51-8f6f1c0d2e11";
const OTHER_APP = "6a1d8b63-1f8f-4d53-8b62-9f7a2d1e3f22";
const GROUP = "7b2e9c74-2a9a-4e64-9c73-a08b3e2f4a33";
const FUOTA = "8c3fad85-3bab-4f75-ad84-b19c4f3a5b44";
const DEV = "0102030405060708";
const FOREIGN_DEV = "0807060504030201";
const GW = "aa555a0000000101";
const NWK = "11".repeat(16);
const APPS = "22".repeat(16);
const A = `/api/v1/tenants/${TENANT}/applications/${APP}`;
const ack = { confirm: true };

const group = (applicationId = APP) => ({
  id: GROUP,
  applicationId,
  name: "street lights",
  region: Region.EU868,
  mcAddr: "01020304",
  mcNwkSKey: NWK,
  mcAppSKey: APPS,
  fCnt: 3,
  groupType: MulticastGroupType.CLASS_C,
  dr: 0,
  frequency: 869_525_000,
  classBPingSlotPeriodicity: 0,
  classCSchedulingType: MulticastGroupSchedulingType.DELAY,
});

const firmware = Buffer.from("firmware image v2");
const deployment = (applicationId = APP) => ({
  id: FUOTA,
  applicationId,
  deviceProfileId: "9d40be96-4cbc-4086-be95-c2ad5a4b6c55",
  name: "v2 rollout",
  multicastGroupType: MulticastGroupType.CLASS_C,
  multicastClassCSchedulingType: MulticastGroupSchedulingType.DELAY,
  multicastDr: 0,
  multicastClassBPingSlotPeriodicity: 0,
  multicastFrequency: 869_525_000,
  multicastTimeout: 0,
  calculateMulticastTimeout: true,
  unicastMaxRetryCount: 1,
  fragmentationFragmentSize: 0,
  calculateFragmentationFragmentSize: true,
  fragmentationRedundancyPercentage: 10,
  fragmentationSessionIndex: 0,
  fragmentationMatrix: 0,
  fragmentationBlockAckDelay: 1,
  fragmentationDescriptor: Buffer.alloc(4),
  requestFragmentationSessionStatus:
    RequestFragmentationSessionStatus.AFTER_SESSION_TIMEOUT,
  payload: firmware,
  onCompleteSetDeviceTags: { firmware: "v2" },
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
      application: { id, tenantId: id === OTHER_APP ? OTHER_TENANT : TENANT },
    })),
    getDevice: vi.fn(async (devEui: string) => ({
      device: {
        devEui,
        applicationId: devEui === FOREIGN_DEV ? OTHER_APP : APP,
      },
    })),
    getGateway: vi.fn(async (gatewayId: string) => ({
      gateway: { gatewayId, tenantId: TENANT },
    })),
    getMulticastGroup: vi.fn(async () => ({ multicastGroup: group() })),
    createMulticastGroup: vi.fn<(group: object) => Promise<{ id: string }>>(
      async () => ({ id: GROUP }),
    ),
    updateMulticastGroup: vi.fn(async () => ({})),
    deleteMulticastGroup: vi.fn(async () => ({})),
    addMulticastDevice: vi.fn(async () => ({})),
    addMulticastGateway: vi.fn(async () => ({})),
    listMulticastQueue: vi.fn(async () => ({
      items: [
        {
          multicastGroupId: GROUP,
          fCnt: 3,
          fPort: 10,
          data: Buffer.from([1, 2]),
          expiresAt: undefined,
        },
      ],
    })),
    enqueueMulticast: vi.fn<(item: object) => Promise<{ fCnt: number }>>(
      async () => ({ fCnt: 4 }),
    ),
    flushMulticastQueue: vi.fn(async () => ({})),
    listDevices: vi.fn(async () => ({ totalCount: 0, result: [] })),
    addRelayDevice: vi.fn(async () => ({})),
    getRelayGateway: vi.fn(async (tenantId: string, relayId: string) => ({
      relayGateway: {
        tenantId,
        relayId,
        name: "mesh 1",
        description: "",
        statsInterval: 30,
        regionConfigId: "eu868",
      },
    })),
    listRelayGateways: vi.fn(async () => ({
      totalCount: 1,
      result: [{ relayId: "01020304", state: GatewayState.ONLINE }],
    })),
    getFuotaDeployment: vi.fn(async () => ({ deployment: deployment() })),
    createFuotaDeployment: vi.fn<
      (deployment: object) => Promise<{ id: string }>
    >(async () => ({ id: FUOTA })),
    startFuotaDeployment: vi.fn(async () => ({})),
    addFuotaDevices: vi.fn(async () => ({})),
  };
}

const opened: { close: () => Promise<unknown> }[] = [];
afterEach(async () => {
  while (opened.length) await opened.pop()!.close();
});

async function signedIn() {
  const user = fakeUser();
  const upstream = {
    check: vi.fn(),
    close: vi.fn(),
    settings: vi.fn(),
    login: vi.fn(async () => user as unknown as ChirpStackUser),
  };
  const app = createApp(upstream as unknown as Upstream, testOptions);
  opened.push(app);
  const login = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    headers: { "content-type": "application/json", origin: ORIGIN },
    payload: { email: "ops@example.invalid", password: "pw" },
  });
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
        "x-csrf-token": csrf,
        ...(payload && { "content-type": "application/json" }),
      },
      ...(payload && { payload }),
    });
  return { user, call };
}

const groupInput = {
  name: "street lights",
  region: "EU868",
  mcAddr: "01020304",
  mcNwkSKey: NWK,
  mcAppSKey: APPS,
  fCnt: 0,
  groupType: "CLASS_C",
  dr: 0,
  frequency: 869_525_000,
  classBPingSlotPeriodicity: 0,
  classCSchedulingType: "DELAY",
};

test("multicast group detail never carries keys; reveal needs confirmation", async () => {
  const { call, user } = await signedIn();
  const detail = await call("GET", `${A}/multicast-groups/${GROUP}`);
  expect(detail.statusCode).toBe(200);
  expect(detail.json()).toMatchObject({
    groupType: "CLASS_C",
    region: "EU868",
    classCSchedulingType: "DELAY",
  });
  expect(detail.body).not.toContain(NWK);
  expect(detail.body).not.toContain(APPS);

  expect(
    (await call("POST", `${A}/multicast-groups/${GROUP}/keys/reveal`, {}))
      .statusCode,
  ).toBe(400);
  const reveal = await call(
    "POST",
    `${A}/multicast-groups/${GROUP}/keys/reveal`,
    ack,
  );
  expect(reveal.json()).toEqual({ mcNwkSKey: NWK, mcAppSKey: APPS });
  expect(user.getMulticastGroup).toHaveBeenCalled();
});

test("multicast create maps enums and keeps the path's application", async () => {
  const { call, user } = await signedIn();
  const created = await call("POST", `${A}/multicast-groups`, groupInput);
  expect(created.statusCode).toBe(201);
  expect(user.createMulticastGroup.mock.calls[0]![0]).toMatchObject({
    id: "",
    applicationId: APP,
    region: Region.EU868,
    groupType: MulticastGroupType.CLASS_C,
    classCSchedulingType: MulticastGroupSchedulingType.DELAY,
  });
  expect(
    (
      await call("POST", `${A}/multicast-groups`, {
        ...groupInput,
        mcNwkSKey: "zz",
      })
    ).statusCode,
  ).toBe(400);
});

test("a group from another application is 404 before any change", async () => {
  const { call, user } = await signedIn();
  user.getMulticastGroup.mockResolvedValue({
    multicastGroup: group(OTHER_APP),
  });
  for (const [method, url, body] of [
    ["GET", `${A}/multicast-groups/${GROUP}`, undefined],
    ["PATCH", `${A}/multicast-groups/${GROUP}`, { name: "x" }],
    ["DELETE", `${A}/multicast-groups/${GROUP}`, ack],
    ["GET", `${A}/multicast-groups/${GROUP}/queue`, undefined],
    ["DELETE", `${A}/multicast-groups/${GROUP}/queue`, ack],
  ] as const) {
    expect((await call(method, url, body)).statusCode).toBe(404);
  }
  expect(user.updateMulticastGroup).not.toHaveBeenCalled();
  expect(user.deleteMulticastGroup).not.toHaveBeenCalled();
  expect(user.listMulticastQueue).not.toHaveBeenCalled();
  expect(user.flushMulticastQueue).not.toHaveBeenCalled();
});

test("membership changes are confirmed and members must be in scope", async () => {
  const { call, user } = await signedIn();
  const url = `${A}/multicast-groups/${GROUP}/devices`;
  expect((await call("POST", url, { devEui: DEV })).statusCode).toBe(400);
  expect(
    (await call("POST", url, { devEui: FOREIGN_DEV, confirm: true }))
      .statusCode,
  ).toBe(404);
  expect(user.addMulticastDevice).not.toHaveBeenCalled();
  expect(
    (await call("POST", url, { devEui: DEV, confirm: true })).statusCode,
  ).toBe(204);
  expect(user.addMulticastDevice).toHaveBeenCalledWith(
    GROUP,
    DEV,
    expect.anything(),
  );

  user.getGateway.mockResolvedValue({
    gateway: { gatewayId: GW, tenantId: OTHER_TENANT },
  });
  expect(
    (
      await call("POST", `${A}/multicast-groups/${GROUP}/gateways`, {
        gatewayId: GW,
        confirm: true,
      })
    ).statusCode,
  ).toBe(404);
  expect(user.addMulticastGateway).not.toHaveBeenCalled();
});

test("multicast enqueue is confirmed, bytes only and in the future", async () => {
  const { call, user } = await signedIn();
  const url = `${A}/multicast-groups/${GROUP}/queue`;
  const body = {
    fPort: 10,
    expiresAt: null,
    payload: { format: "hex", value: "0102" },
  };
  expect((await call("POST", url, body)).statusCode).toBe(400);
  expect(
    (
      await call("POST", url, {
        ...body,
        ...ack,
        payload: { format: "json", value: {} },
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await call("POST", url, {
        ...body,
        ...ack,
        expiresAt: "2020-01-01T00:00:00.000Z",
      })
    ).statusCode,
  ).toBe(400);
  const queued = await call("POST", url, { ...body, ...ack });
  expect(queued.statusCode).toBe(201);
  expect(queued.json()).toEqual({ fCnt: 4, status: "queued" });
  expect(user.enqueueMulticast.mock.calls[0]![0]).toMatchObject({
    multicastGroupId: GROUP,
    fPort: 10,
    data: Buffer.from([1, 2]),
  });
  const queue = await call("GET", url);
  expect(queue.json().items[0]).toMatchObject({ fCnt: 3, data: "AQI=" });
});

test("relay members must belong to the relay's application", async () => {
  const { call, user } = await signedIn();
  const url = `${A}/relays/${DEV}/devices`;
  expect(
    (await call("POST", url, { devEui: FOREIGN_DEV, confirm: true }))
      .statusCode,
  ).toBe(404);
  expect(user.addRelayDevice).not.toHaveBeenCalled();
  expect(
    (
      await call("POST", `${A}/relays/${FOREIGN_DEV}/devices`, {
        devEui: DEV,
        confirm: true,
      })
    ).statusCode,
  ).toBe(404);
});

test("relay gateway detail takes its state from ChirpStack's list", async () => {
  const { call } = await signedIn();
  const detail = await call(
    "GET",
    `/api/v1/tenants/${TENANT}/relay-gateways/01020304`,
  );
  expect(detail.json()).toMatchObject({ relayId: "01020304", state: "online" });
  expect(
    (await call("GET", `/api/v1/tenants/${TENANT}/relay-gateways/0102`))
      .statusCode,
  ).toBe(400);
});

const fuotaInput = {
  name: "v2 rollout",
  deviceProfileId: "9d40be96-4cbc-4086-be95-c2ad5a4b6c55",
  multicastGroupType: "CLASS_C",
  multicastClassCSchedulingType: "DELAY",
  multicastDr: 0,
  multicastClassBPingSlotPeriodicity: 0,
  multicastFrequency: 869_525_000,
  multicastTimeout: 0,
  calculateMulticastTimeout: true,
  unicastMaxRetryCount: 1,
  fragmentationFragmentSize: 0,
  calculateFragmentationFragmentSize: true,
  fragmentationRedundancyPercentage: 10,
  requestFragmentationSessionStatus: "AFTER_SESSION_TIMEOUT",
  onCompleteSetDeviceTags: { firmware: "v2" },
  payload: firmware.toString("base64"),
};

test("FUOTA detail reports firmware size and digest, never the image", async () => {
  const { call } = await signedIn();
  const detail = await call("GET", `${A}/fuota-deployments/${FUOTA}`);
  expect(detail.statusCode).toBe(200);
  expect(detail.json()).toMatchObject({
    payloadBytes: firmware.length,
    payloadSha256: createHash("sha256").update(firmware).digest("hex"),
    requestFragmentationSessionStatus: "AFTER_SESSION_TIMEOUT",
  });
  expect(detail.body).not.toContain(firmware.toString("base64"));
});

test("FUOTA create decodes the image and enforces the size cap", async () => {
  const { call, user } = await signedIn();
  const created = await call("POST", `${A}/fuota-deployments`, fuotaInput);
  expect(created.statusCode).toBe(201);
  expect(user.createFuotaDeployment.mock.calls[0]![0]).toMatchObject({
    applicationId: APP,
    payload: firmware,
    fragmentationBlockAckDelay: 1,
    requestFragmentationSessionStatus:
      RequestFragmentationSessionStatus.AFTER_SESSION_TIMEOUT,
  });
  const tooLarge = Buffer.alloc(FUOTA_MAX_PAYLOAD_BYTES + 1).toString("base64");
  const refused = await call("POST", `${A}/fuota-deployments`, {
    ...fuotaInput,
    payload: tooLarge,
  });
  expect(refused.statusCode).toBe(400);
  expect(user.createFuotaDeployment).toHaveBeenCalledTimes(1);
});

test("a session ChirpStack cannot time is explained, not hidden", async () => {
  const { call, user } = await signedIn();
  user.createFuotaDeployment.mockRejectedValueOnce(new ChirpStackError(13));
  const refused = await call("POST", `${A}/fuota-deployments`, {
    ...fuotaInput,
    calculateMulticastTimeout: true,
  });
  expect(refused.statusCode).toBe(502);
  expect(refused.json().error.message).toMatch(/longer multicast session/);
  user.createFuotaDeployment.mockRejectedValueOnce(new ChirpStackError(13));
  const fixed = await call("POST", `${A}/fuota-deployments`, {
    ...fuotaInput,
    calculateMulticastTimeout: false,
  });
  expect(fixed.statusCode).toBe(502);
  expect(fixed.json().error.message).not.toMatch(/multicast session/);
});

test("starting a deployment is confirmed and scoped; restarts map to 409", async () => {
  const { call, user } = await signedIn();
  const url = `${A}/fuota-deployments/${FUOTA}/start`;
  expect((await call("POST", url, {})).statusCode).toBe(400);
  expect((await call("POST", url, ack)).statusCode).toBe(204);
  user.startFuotaDeployment.mockRejectedValueOnce(new ChirpStackError(9));
  expect((await call("POST", url, ack)).statusCode).toBe(409);
  user.getFuotaDeployment.mockResolvedValue({
    deployment: deployment(OTHER_APP),
  });
  expect((await call("POST", url, ack)).statusCode).toBe(404);
  expect(user.startFuotaDeployment).toHaveBeenCalledTimes(2);
  expect(
    (
      await call("POST", `${A}/fuota-deployments/${FUOTA}/devices`, {
        devEuis: [DEV, DEV],
        confirm: true,
      })
    ).statusCode,
  ).toBe(400);
  expect(user.addFuotaDevices).not.toHaveBeenCalled();
});
