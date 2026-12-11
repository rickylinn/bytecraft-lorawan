// Unit tier for M5 device profile routes with a mocked upstream. Real
// ChirpStack behaviour (authorization, round trips, catalog) is covered by
// the integration and stack suites.
import {
  ChirpStackError,
  CodecRuntime,
  DeviceProfile,
  MacVersion,
  MeasurementKind,
  RegParamsRevision,
  Region,
  RelayModeActivation,
} from "@bytecraft/chirpstack-client";
import type { ChirpStackUser } from "@bytecraft/chirpstack-client";
import { deviceProfileFields } from "@bytecraft/shared";
import { expect, test, vi } from "vitest";
import { createApp, testOptions } from "./app.ts";
import type { Upstream } from "./app.ts";

const grpc = { PERMISSION_DENIED: 7 } as const;
const ORIGIN = testOptions.publicOrigin;
const TENANT = "86de573b-6d80-4f7d-b022-7a5784c5a60e";
const ELSEWHERE = "0d6f0c6c-1bd1-4b0a-84a0-a2fd84c2b4c0";
const PROFILE = "5f0c7a52-0f7e-4c42-9a51-8f6f1c0d2e11";
const GLOBAL = "6a0e5c1e-4b7d-4f3a-9c1e-0b5d2f7a8c21";
const CATALOG_DEVICE = "6a0e5c1e-4b7d-4f3a-9c1e-0b5d2f7a8c11";
const VENDOR = "6a0e5c1e-4b7d-4f3a-9c1e-0b5d2f7a8c01";
const BASE = `/api/v1/tenants/${TENANT}/device-profiles`;
const STAMP = new Date("2026-12-10T10:00:00Z");
const SCRIPT =
  "function decodeUplink(input) { process.exit(1); return { data: {} }; }";

/** A stored profile with non-default values everywhere, as upstream has it. */
const stored = (tenantId: string, id = PROFILE) =>
  DeviceProfile.fromPartial({
    id,
    tenantId,
    name: "Cold room sensor",
    description: "kept",
    region: Region.EU868,
    regionConfigId: "eu868",
    macVersion: MacVersion.LORAWAN_1_0_3,
    regParamsRevision: RegParamsRevision.RP002_1_0_3,
    adrAlgorithmId: "default",
    payloadCodecRuntime: CodecRuntime.JS,
    payloadCodecScript: SCRIPT,
    flushQueueOnActivate: true,
    uplinkInterval: 900,
    deviceStatusReqInterval: 2,
    supportsOtaa: true,
    supportsClassC: true,
    classCTimeout: 7,
    tags: { site: "dock-4" },
    measurements: {
      temperature: { name: "Temperature", kind: MeasurementKind.GAUGE },
    },
    isRelayEd: true,
    relayEdActivationMode: RelayModeActivation.DYNAMIC,
    relayEdBackOff: 12,
    allowRoaming: true,
    rx1Delay: 3,
    appLayerParams: { ts003FPort: 202 },
    supportedUplinkDataRates: [0, 1, 2],
    // Vendor-catalog fields ByteCraft never edits.
    deviceId: id === GLOBAL ? CATALOG_DEVICE : "",
    firmwareVersion: id === GLOBAL ? "1.2.0" : "",
  });

function fakeUser(owner: string) {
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
    getDeviceProfile: vi.fn(async (id: string) => ({
      deviceProfile: id === GLOBAL ? stored("", GLOBAL) : stored(owner, id),
      createdAt: STAMP,
      updatedAt: STAMP,
    })),
    listDeviceProfiles: vi.fn(async () => ({
      totalCount: 1,
      result: [
        {
          id: PROFILE,
          createdAt: STAMP,
          updatedAt: STAMP,
          name: "Cold room sensor",
          region: Region.US915,
          macVersion: MacVersion.LORAWAN_1_1_0,
          regParamsRevision: RegParamsRevision.RP002_1_0_5,
          supportsOtaa: true,
          supportsClassB: false,
          supportsClassC: true,
          vendorId: "",
          vendorName: "",
          deviceId: "",
          deviceName: "",
          firmwareVersion: "",
        },
      ],
    })),
    listGlobalDeviceProfiles: vi.fn(async () => ({
      totalCount: 0,
      result: [],
    })),
    createDeviceProfile: vi.fn(async () => ({ id: PROFILE })),
    updateDeviceProfile: vi.fn(async () => ({})),
    deleteDeviceProfile: vi.fn(async () => ({})),
    getProfileDevice: vi.fn(async () => ({
      device: {
        id: CATALOG_DEVICE,
        vendorId: VENDOR,
        name: "Fixture Climate Sensor",
        description: "",
        metadata: {},
      },
      createdAt: STAMP,
      updatedAt: STAMP,
    })),
    deleteProfileDevice: vi.fn(async () => ({})),
  };
}

async function signedIn(owner = TENANT) {
  const user = fakeUser(owner);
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
    payload?: object | string,
  ) =>
    app.inject({
      method,
      url,
      headers: {
        cookie,
        origin: ORIGIN,
        ...(method !== "GET" ? { "x-csrf-token": csrf } : {}),
        ...(payload !== undefined
          ? { "content-type": "application/json" }
          : {}),
      },
      ...(payload !== undefined ? { payload } : {}),
    });
  return { app, user, call };
}

/** The message passed to the first call of a mocked write. */
const sent = (write: { mock: { calls: unknown[][] } }) =>
  write.mock.calls[0]![0] as DeviceProfile;

/** A complete, valid contract body (the editable fields of `stored`). */
async function validBody() {
  const { app, call } = await signedIn();
  try {
    const detail = (await call("GET", `${BASE}/${PROFILE}`)).json() as Record<
      string,
      unknown
    >;
    return Object.fromEntries(
      Object.entries(detail).filter(([key]) => key in deviceProfileFields),
    );
  } finally {
    await app.close();
  }
}

test("the tenant list asks for tenant-only profiles and names enums", async () => {
  const { app, user, call } = await signedIn();
  try {
    const response = await call("GET", `${BASE}?limit=10&offset=5&search=cold`);
    expect(response.statusCode).toBe(200);
    expect(user.listDeviceProfiles).toHaveBeenCalledWith(
      TENANT,
      { limit: 10, offset: 5, search: "cold" },
      expect.anything(),
    );
    expect(response.json()).toMatchObject({
      totalCount: 1,
      items: [
        {
          id: PROFILE,
          region: "US915",
          macVersion: "LORAWAN_1_1_0",
          regParamsRevision: "RP002_1_0_5",
          supportsClassC: true,
          vendorId: null,
        },
      ],
    });
  } finally {
    await app.close();
  }
});

test("detail returns every field and the catalog link as read-only data", async () => {
  const { app, call } = await signedIn();
  try {
    const body = (await call("GET", `${BASE}/${PROFILE}`)).json();
    expect(body).toMatchObject({
      tenantId: TENANT,
      region: "EU868",
      payloadCodecRuntime: "JS",
      payloadCodecScript: SCRIPT,
      measurements: { temperature: { name: "Temperature", kind: "GAUGE" } },
      relayEdActivationMode: "DYNAMIC",
      appLayerParams: {
        ts003FPort: 202,
        ts003Version: "TS003_NOT_IMPLEMENTED",
      },
      supportedUplinkDataRates: [0, 1, 2],
      deviceId: null,
    });
  } finally {
    await app.close();
  }
});

test("create sends the full message for the tenant and never runs the codec", async () => {
  const body = await validBody();
  const { app, user, call } = await signedIn();
  try {
    const response = await call("POST", BASE, { ...body, name: "New" });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ id: PROFILE });
    const message = sent(user.createDeviceProfile);
    expect(message).toMatchObject({
      id: "",
      tenantId: TENANT,
      name: "New",
      region: Region.EU868,
      payloadCodecRuntime: CodecRuntime.JS,
      payloadCodecScript: SCRIPT,
      relayEdActivationMode: RelayModeActivation.DYNAMIC,
      deviceId: "",
    });
  } finally {
    await app.close();
  }
});

test("a codec script above the 64 KiB default body limit is accepted", async () => {
  const body = await validBody();
  const { app, user, call } = await signedIn();
  try {
    const big = `// ${"x".repeat(200 * 1024)}\n${SCRIPT}`;
    const response = await call("POST", BASE, {
      ...body,
      payloadCodecScript: big,
    });
    expect(response.statusCode).toBe(201);
    expect(sent(user.createDeviceProfile).payloadCodecScript).toBe(big);
    const tooLong = await call("POST", BASE, {
      ...body,
      payloadCodecScript: "x".repeat(256 * 1024 + 1),
    });
    expect(tooLong.statusCode).toBe(400);
    const tooLarge = await call("POST", BASE, {
      ...body,
      description: "x".repeat(1100 * 1024),
    });
    expect(tooLarge.statusCode).toBe(413);
    expect(user.createDeviceProfile).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
  }
});

test("invalid values and unknown fields are refused before any write", async () => {
  const body = await validBody();
  const { app, user, call } = await signedIn();
  try {
    for (const bad of [
      { ...body, region: "MARS868" },
      { ...body, rx1Delay: 16 },
      { ...body, abpRx2Dr: 16 },
      { ...body, classBPingSlotPeriodicity: 8 },
      { ...body, relayEdBackOff: 64 },
      { ...body, supportedUplinkDataRates: [1, 1] },
      { ...body, adrAlgorithmId: "" },
      { ...body, measurements: { "": { name: "x", kind: "GAUGE" } } },
      { ...body, deviceId: CATALOG_DEVICE },
      { ...body, name: undefined },
    ]) {
      const response = await call("POST", BASE, bad);
      expect(response.statusCode).toBe(400);
    }
    const emptyPatch = await call("PATCH", `${BASE}/${PROFILE}`, {});
    expect(emptyPatch.statusCode).toBe(400);
    expect(user.createDeviceProfile).not.toHaveBeenCalled();
    expect(user.updateDeviceProfile).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("PATCH changes only the sent fields and preserves upstream-only ones", async () => {
  const { app, user, call } = await signedIn();
  try {
    const response = await call("PATCH", `${BASE}/${PROFILE}`, {
      name: "Renamed",
      supportsClassC: false,
    });
    expect(response.statusCode).toBe(200);
    const message = sent(user.updateDeviceProfile);
    expect(message).toEqual({
      ...stored(TENANT),
      name: "Renamed",
      supportsClassC: false,
    });
  } finally {
    await app.close();
  }
});

test("PATCH of a global profile keeps its catalog device and firmware", async () => {
  const { app, user, call } = await signedIn();
  try {
    const response = await call(
      "PATCH",
      `/api/v1/global-device-profiles/${GLOBAL}`,
      { description: "Edited by an administrator" },
    );
    expect(response.statusCode).toBe(200);
    const message = sent(user.updateDeviceProfile);
    expect(message).toEqual({
      ...stored("", GLOBAL),
      description: "Edited by an administrator",
    });
    expect(message.deviceId).toBe(CATALOG_DEVICE);
  } finally {
    await app.close();
  }
});

test("a profile owned elsewhere is 404 under the tenant and is never changed", async () => {
  const { app, user, call } = await signedIn(ELSEWHERE);
  try {
    expect((await call("GET", `${BASE}/${PROFILE}`)).statusCode).toBe(404);
    expect(
      (await call("PATCH", `${BASE}/${PROFILE}`, { name: "x" })).statusCode,
    ).toBe(404);
    expect((await call("DELETE", `${BASE}/${PROFILE}`)).statusCode).toBe(404);
    // A global profile is not a tenant profile either way round.
    expect((await call("GET", `${BASE}/${GLOBAL}`)).statusCode).toBe(404);
    expect(
      (await call("GET", `/api/v1/global-device-profiles/${PROFILE}`))
        .statusCode,
    ).toBe(404);
    expect(user.updateDeviceProfile).not.toHaveBeenCalled();
    expect(user.deleteDeviceProfile).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("copy creates a tenant profile with every editable global field", async () => {
  const { app, user, call } = await signedIn();
  try {
    const response = await call("POST", `${BASE}/copy`, {
      globalProfileId: GLOBAL,
      name: "Climate sensor (dock 4)",
    });
    expect(response.statusCode).toBe(201);
    const message = sent(user.createDeviceProfile);
    expect(message).toEqual({
      ...stored("", GLOBAL),
      id: "",
      tenantId: TENANT,
      name: "Climate sensor (dock 4)",
      // The copy is the tenant's own profile, not linked to the catalog.
      deviceId: "",
      firmwareVersion: "",
    });
    // A tenant profile is not a template.
    const refused = await call("POST", `${BASE}/copy`, {
      globalProfileId: PROFILE,
    });
    expect(refused.statusCode).toBe(404);
    expect(user.createDeviceProfile).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
  }
});

test("upstream denials pass through unchanged", async () => {
  const { app, user, call } = await signedIn();
  try {
    user.deleteDeviceProfile.mockRejectedValueOnce(
      new ChirpStackError(grpc.PERMISSION_DENIED),
    );
    const response = await call("DELETE", `${BASE}/${PROFILE}`);
    expect(response.statusCode).toBe(403);
  } finally {
    await app.close();
  }
});

test("a catalog device must belong to the vendor in the path", async () => {
  const { app, user, call } = await signedIn();
  try {
    const wrong = await call(
      "DELETE",
      `/api/v1/profile-vendors/${ELSEWHERE}/devices/${CATALOG_DEVICE}`,
    );
    expect(wrong.statusCode).toBe(404);
    expect(user.deleteProfileDevice).not.toHaveBeenCalled();
    const right = await call(
      "GET",
      `/api/v1/profile-vendors/${VENDOR}/devices/${CATALOG_DEVICE}`,
    );
    expect(right.statusCode).toBe(200);
    expect(right.json()).toMatchObject({ vendorId: VENDOR });
  } finally {
    await app.close();
  }
});

test("an enum value this release does not know is an upstream error", async () => {
  const { app, user, call } = await signedIn();
  try {
    user.getDeviceProfile.mockResolvedValueOnce({
      deviceProfile: { ...stored(TENANT), region: 99 as Region },
      createdAt: STAMP,
      updatedAt: STAMP,
    });
    const response = await call("GET", `${BASE}/${PROFILE}`);
    expect(response.statusCode).toBe(502);
  } finally {
    await app.close();
  }
});
