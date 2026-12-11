// M5 device profiles against the real, digest-pinned ChirpStack v4.20.2 lab
// started by infra/scripts/test-stack.sh, which also imports the fictional
// fixture catalog with ChirpStack's own CLI (ADR 051). Every call runs as a
// real user, so the assertions are ChirpStack's own authorization.
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  CadPeriodicity,
  CodecRuntime,
  DeviceProfile,
  MacVersion,
  MeasurementKind,
  RegParamsRevision,
  Region,
  RelayModeActivation,
  SecondChAckOffset,
  Ts003Version,
  Ts004Version,
  Ts005Version,
  createChirpStackClient,
} from "./index.js";
import type { ChirpStackUser, Tenant } from "./index.js";
import { Transport } from "./transport.js";
import { InternalService } from "./internal/service.js";
import {
  Application,
  ApplicationServiceClient,
} from "./generated/api/application.js";
import { Device, DeviceServiceClient } from "./generated/api/device.js";

const endpoint = process.env.BYTECRAFT_M1_LAB_GRPC ?? "";
const fixtureDirectory = process.env.BYTECRAFT_M1_LAB_DIR ?? "";
if (!/^127\.0\.0\.1:\d+$/.test(endpoint) || !fixtureDirectory) {
  throw new Error(
    "Device profile integration requires the loopback fixture from infra/scripts/test-stack.sh.",
  );
}

const config = { endpoint, security: { tls: false } as const, timeoutMs: 5000 };
const client = createChirpStackClient(config);
const lab = new Transport(config);
const applications = lab.client(ApplicationServiceClient);
const devices = lab.client(DeviceServiceClient);
const tag = randomBytes(5).toString("hex");
const operator = {
  email: "admin",
  password: readFileSync(`${fixtureDirectory}/operator`, "utf8").trim(),
};
const denied = { code: "ACCESS_DENIED", statusCode: 403 };
const invalid = { code: "VALIDATION_ERROR", statusCode: 400 };

// Fixture catalog IDs (infra/chirpstack/fixture-catalog).
const VENDOR = "6a0e5c1e-4b7d-4f3a-9c1e-0b5d2f7a8c01";
const RETIRED_VENDOR = "6a0e5c1e-4b7d-4f3a-9c1e-0b5d2f7a8c02";
const CLIMATE = "6a0e5c1e-4b7d-4f3a-9c1e-0b5d2f7a8c11";
const RETIRED_TRACKER = "6a0e5c1e-4b7d-4f3a-9c1e-0b5d2f7a8c13";
const LEGACY_METER = "6a0e5c1e-4b7d-4f3a-9c1e-0b5d2f7a8c14";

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

/** A profile with a non-default value in every editable field. */
const everyField = (tenantId: string, name: string) =>
  DeviceProfile.fromPartial({
    tenantId,
    name,
    description: "Round trip of every editable field",
    region: Region.EU868,
    regionConfigId: "eu868",
    macVersion: MacVersion.LORAWAN_1_0_3,
    regParamsRevision: RegParamsRevision.RP002_1_0_3,
    adrAlgorithmId: "lr_fhss",
    payloadCodecRuntime: CodecRuntime.JS,
    payloadCodecScript:
      "function decodeUplink(input) { return { data: { n: input.bytes.length } }; }",
    flushQueueOnActivate: true,
    uplinkInterval: 1800,
    deviceStatusReqInterval: 3,
    supportsOtaa: false,
    supportsClassB: true,
    supportsClassC: true,
    classBTimeout: 9,
    classBPingSlotPeriodicity: 4,
    classBPingSlotDr: 3,
    classBPingSlotFreq: 869525000,
    classBDownlinkOnly: true,
    classCTimeout: 11,
    abpRx1Delay: 2,
    abpRx1DrOffset: 1,
    abpRx2Dr: 3,
    abpRx2Freq: 869525000,
    tags: { site: "dock-4", owner: "ops" },
    measurements: {
      temperature: { name: "Temperature", kind: MeasurementKind.GAUGE },
      packets: { name: "Packets", kind: MeasurementKind.COUNTER },
    },
    autoDetectMeasurements: true,
    isRelay: true,
    isRelayEd: true,
    relayEdRelayOnly: true,
    relayEnabled: true,
    relayCadPeriodicity: CadPeriodicity.MS_100,
    relayDefaultChannelIndex: 1,
    relaySecondChannelFreq: 869100000,
    relaySecondChannelDr: 2,
    relaySecondChannelAckOffset: SecondChAckOffset.KHZ_400,
    relayEdActivationMode: RelayModeActivation.END_DEVICE_CONTROLLED,
    relayEdSmartEnableLevel: 2,
    relayEdBackOff: 20,
    relayEdUplinkLimitBucketSize: 2,
    relayEdUplinkLimitReloadRate: 30,
    relayJoinReqLimitReloadRate: 40,
    relayNotifyLimitReloadRate: 41,
    relayGlobalUplinkLimitReloadRate: 42,
    relayOverallLimitReloadRate: 43,
    relayJoinReqLimitBucketSize: 1,
    relayNotifyLimitBucketSize: 2,
    relayGlobalUplinkLimitBucketSize: 3,
    relayOverallLimitBucketSize: 1,
    allowRoaming: true,
    rx1Delay: 5,
    appLayerParams: {
      ts003Version: Ts003Version.TS003_V100,
      ts003FPort: 202,
      ts004Version: Ts004Version.TS004_V100,
      ts004FPort: 201,
      ts005Version: Ts005Version.TS005_V100,
      ts005FPort: 200,
    },
    supportedUplinkDataRates: [0, 2, 5],
  });

let admin: ChirpStackUser;
let adminToken: string;
let tenantA: string;
let tenantB: string;
const people = new Map<string, ChirpStackUser>();
const as = (name: string) => people.get(name)!;

async function person(
  name: string,
  membership?: {
    tenantId: string;
    isAdmin?: boolean;
    isGatewayAdmin?: boolean;
    isDeviceAdmin?: boolean;
    deviceProfiles?: { deviceProfileId: string }[];
  },
) {
  const email = `m5-${name}-${tag}@example.invalid`;
  const password = randomBytes(18).toString("hex");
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

const create = async (user: ChirpStackUser, profile: DeviceProfile) =>
  (await user.createDeviceProfile(profile)).id;
/** Everything but the identity, which Get adds. */
const editable = (profile: DeviceProfile | undefined) =>
  Object.fromEntries(
    Object.entries(profile ?? DeviceProfile.fromPartial({})).filter(
      ([key]) => key !== "id" && key !== "tenantId",
    ),
  );
const page = { limit: 100, offset: 0 };

let scopedProfile: string;
let otherProfile: string;

beforeAll(async () => {
  admin = await client.login(operator);
  adminToken = await new InternalService(lab).login(operator, {});
  tenantA = (await admin.createTenant(tenantFields(`m5-${tag}-a`))).id;
  tenantB = (await admin.createTenant(tenantFields(`m5-${tag}-b`))).id;
  scopedProfile = await create(
    admin,
    DeviceProfile.fromPartial({
      tenantId: tenantA,
      name: `m5-scoped-${tag}`,
      adrAlgorithmId: "default",
    }),
  );
  otherProfile = await create(
    admin,
    DeviceProfile.fromPartial({
      tenantId: tenantA,
      name: `m5-other-${tag}`,
      adrAlgorithmId: "default",
    }),
  );
  await person("tenant-admin", { tenantId: tenantA, isAdmin: true });
  await person("device-admin", { tenantId: tenantA, isDeviceAdmin: true });
  await person("gateway-admin", { tenantId: tenantA, isGatewayAdmin: true });
  await person("regular", { tenantId: tenantA });
  await person("profile-admin", {
    tenantId: tenantA,
    deviceProfiles: [{ deviceProfileId: scopedProfile }],
  });
  await person("outsider", { tenantId: tenantB });
  await person("no-tenant");
});

afterAll(() => {
  client.close();
  lab.channel.close();
});

test("every editable field round-trips through Create, Get and Update", async () => {
  const sent = everyField(tenantA, `m5-every-${tag}`);
  const id = await create(admin, sent);
  try {
    const read = await admin.getDeviceProfile(id);
    expect(read.deviceProfile?.tenantId).toBe(tenantA);
    expect(editable(read.deviceProfile)).toEqual(editable(sent));
    // Update replaces the editable fields: sending the stored message with
    // one change must keep every other value.
    await admin.updateDeviceProfile({
      ...read.deviceProfile!,
      name: `m5-every-${tag}-renamed`,
    });
    const updated = await admin.getDeviceProfile(id);
    expect(editable(updated.deviceProfile)).toEqual({
      ...editable(sent),
      name: `m5-every-${tag}-renamed`,
    });
  } finally {
    await admin.deleteDeviceProfile(id);
  }
});

test("device profile CRUD by role follows DeviceProfile(s)Access", async () => {
  for (const name of ["tenant-admin", "device-admin"]) {
    const id = await create(
      as(name),
      DeviceProfile.fromPartial({
        tenantId: tenantA,
        name: `m5-${name}-${tag}`,
        adrAlgorithmId: "default",
      }),
    );
    const read = await as(name).getDeviceProfile(id);
    await as(name).updateDeviceProfile({
      ...read.deviceProfile!,
      description: "updated",
    });
    expect(
      (await as(name).getDeviceProfile(id)).deviceProfile?.description,
    ).toBe("updated");
    await as(name).deleteDeviceProfile(id);
  }

  const seeded = await create(
    admin,
    DeviceProfile.fromPartial({
      tenantId: tenantA,
      name: `m5-seeded-${tag}`,
      adrAlgorithmId: "default",
    }),
  );
  const stored = (await admin.getDeviceProfile(seeded)).deviceProfile!;
  // Members without device rights read and list but cannot write.
  for (const name of ["regular", "gateway-admin"]) {
    expect((await as(name).getDeviceProfile(seeded)).deviceProfile?.id).toBe(
      seeded,
    );
    const listed = await as(name).listDeviceProfiles(tenantA, {
      ...page,
      search: `m5-seeded-${tag}`,
    });
    expect(listed.result.map((item) => item.id)).toEqual([seeded]);
    await expect(
      as(name).createDeviceProfile({ ...stored, id: "", name: "x" }),
    ).rejects.toMatchObject(denied);
    await expect(
      as(name).updateDeviceProfile({ ...stored, name: "x" }),
    ).rejects.toMatchObject(denied);
    await expect(as(name).deleteDeviceProfile(seeded)).rejects.toMatchObject(
      denied,
    );
  }
  await admin.deleteDeviceProfile(seeded);
});

test("a scoped device-profile admin updates only the linked profile", async () => {
  const user = as("profile-admin");
  const linked = (await user.getDeviceProfile(scopedProfile)).deviceProfile!;
  await user.updateDeviceProfile({ ...linked, description: "scoped edit" });
  expect(
    (await admin.getDeviceProfile(scopedProfile)).deviceProfile?.description,
  ).toBe("scoped edit");
  const other = (await user.getDeviceProfile(otherProfile)).deviceProfile!;
  await expect(
    user.updateDeviceProfile({ ...other, description: "x" }),
  ).rejects.toMatchObject(denied);
  // The link grants update only: no delete and no create.
  await expect(user.deleteDeviceProfile(scopedProfile)).rejects.toMatchObject(
    denied,
  );
  await expect(
    user.createDeviceProfile({ ...linked, id: "", name: "x" }),
  ).rejects.toMatchObject(denied);
});

test("other tenants and users without a tenant cannot see or change profiles", async () => {
  const stored = (await admin.getDeviceProfile(scopedProfile)).deviceProfile!;
  for (const name of ["outsider", "no-tenant"]) {
    await expect(
      as(name).getDeviceProfile(scopedProfile),
    ).rejects.toMatchObject(denied);
    await expect(
      as(name).listDeviceProfiles(tenantA, { ...page, search: "" }),
    ).rejects.toMatchObject(denied);
    await expect(
      as(name).updateDeviceProfile({ ...stored, name: "x" }),
    ).rejects.toMatchObject(denied);
    await expect(
      as(name).deleteDeviceProfile(scopedProfile),
    ).rejects.toMatchObject(denied);
    await expect(
      as(name).createDeviceProfile({ ...stored, id: "", name: "x" }),
    ).rejects.toMatchObject(denied);
  }
  // The tenant list never includes global or foreign profiles.
  const listed = await as("tenant-admin").listDeviceProfiles(tenantA, {
    ...page,
    search: "",
  });
  expect(listed.result.map((item) => item.id).sort()).toEqual(
    [scopedProfile, otherProfile].sort(),
  );
});

test("upstream validates names and RX1 delay; other combinations are accepted as sent", async () => {
  const base = DeviceProfile.fromPartial({
    tenantId: tenantA,
    name: `m5-invalid-${tag}`,
    adrAlgorithmId: "default",
  });
  await expect(create(admin, { ...base, name: "" })).rejects.toMatchObject(
    invalid,
  );
  await expect(create(admin, { ...base, rx1Delay: 16 })).rejects.toMatchObject(
    invalid,
  );
  // v4.20.2 stores a region configuration ID it does not have and a region /
  // revision pairing without checking them (ADR 049): the BFF offers only
  // configured regions, and these facts are recorded here.
  const unchecked = await create(admin, {
    ...base,
    region: Region.US915,
    regionConfigId: "not-configured",
    regParamsRevision: RegParamsRevision.A,
  });
  expect(
    (await admin.getDeviceProfile(unchecked)).deviceProfile?.regionConfigId,
  ).toBe("not-configured");
  await admin.deleteDeviceProfile(unchecked);
});

test("global profiles: everyone reads, only global administrators write", async () => {
  const id = await create(
    admin,
    DeviceProfile.fromPartial({
      tenantId: "",
      name: `m5-global-${tag}`,
      adrAlgorithmId: "default",
    }),
  );
  const stored = (await admin.getDeviceProfile(id)).deviceProfile!;
  expect(stored.tenantId).toBe("");
  for (const name of ["tenant-admin", "regular", "outsider", "no-tenant"]) {
    expect((await as(name).getDeviceProfile(id)).deviceProfile?.id).toBe(id);
    const listed = await as(name).listGlobalDeviceProfiles({
      ...page,
      search: `m5-global-${tag}`,
      deviceId: "",
    });
    expect(listed.result.map((item) => item.id)).toEqual([id]);
    await expect(
      as(name).updateDeviceProfile({ ...stored, name: "x" }),
    ).rejects.toMatchObject(denied);
    await expect(as(name).deleteDeviceProfile(id)).rejects.toMatchObject(
      denied,
    );
    await expect(
      as(name).createDeviceProfile({ ...stored, id: "", name: "x" }),
    ).rejects.toMatchObject(denied);
  }
  await admin.updateDeviceProfile({ ...stored, description: "admin edit" });
  expect((await admin.getDeviceProfile(id)).deviceProfile?.description).toBe(
    "admin edit",
  );
  await admin.deleteDeviceProfile(id);
});

test("the imported catalog is browsable by every user", async () => {
  const user = as("no-tenant");
  const vendors = await user.listProfileVendors(page);
  const vendor = vendors.result.find((item) => item.id === VENDOR);
  expect(vendor).toMatchObject({
    name: "ByteCraft Fixture Devices",
    vendorId: 65001,
  });
  expect((await user.getProfileVendor(VENDOR)).vendor?.name).toBe(
    "ByteCraft Fixture Devices",
  );
  const catalog = await user.listProfileDevices({ ...page, vendorId: VENDOR });
  expect(catalog.result.map((item) => item.name)).toEqual(
    expect.arrayContaining([
      "Fixture Climate Sensor",
      "Fixture Valve Controller",
    ]),
  );
  const device = await user.getProfileDevice(CLIMATE);
  expect(device.device).toMatchObject({ vendorId: VENDOR });
  // Global profiles of one catalog device, one per region and firmware.
  const profiles = await user.listGlobalDeviceProfiles({
    ...page,
    search: "",
    deviceId: CLIMATE,
  });
  expect(
    profiles.result.map((item) => [Region[item.region], item.firmwareVersion]),
  ).toEqual(
    expect.arrayContaining([
      ["EU868", "1.2.0"],
      ["US915", "1.2.0"],
    ]),
  );
  expect(profiles.result[0]).toMatchObject({
    vendorName: "ByteCraft Fixture Devices",
    deviceName: "Fixture Climate Sensor",
  });
  const byId = await user.getDeviceProfileByProfileId(65001, 101);
  expect(byId.deviceProfile).toMatchObject({
    tenantId: "",
    deviceId: CLIMATE,
    firmwareVersion: "1.2.0",
    region: Region.EU868,
    payloadCodecRuntime: CodecRuntime.JS,
  });
});

test("updating a catalog profile keeps its catalog link", async () => {
  const listed = await admin.listGlobalDeviceProfiles({
    ...page,
    search: "",
    deviceId: CLIMATE,
  });
  const id = listed.result.find((item) => Region[item.region] === "US915")!.id;
  const stored = (await admin.getDeviceProfile(id)).deviceProfile!;
  // A client that drops the link (empty) must not detach the profile.
  await admin.updateDeviceProfile({
    ...stored,
    description: `m5 ${tag}`,
    deviceId: "",
    firmwareVersion: "",
  });
  const after = (await admin.getDeviceProfile(id)).deviceProfile!;
  expect(after).toMatchObject({
    description: `m5 ${tag}`,
    deviceId: CLIMATE,
    firmwareVersion: "1.2.0",
  });
  await admin.updateDeviceProfile({
    ...after,
    description: stored.description,
  });
});

test("copying a global profile gives the tenant an independent profile", async () => {
  const global = (await admin.getDeviceProfileByProfileId(65001, 101))
    .deviceProfile!;
  const copy = await create(as("tenant-admin"), {
    ...global,
    id: "",
    tenantId: tenantA,
    deviceId: "",
    name: `m5-copy-${tag}`,
  });
  const stored = (await as("tenant-admin").getDeviceProfile(copy))
    .deviceProfile!;
  expect(stored).toMatchObject({
    tenantId: tenantA,
    payloadCodecScript: global.payloadCodecScript,
    region: global.region,
    macVersion: global.macVersion,
    // Create ignores catalog fields: the copy is not linked to the vendor.
    deviceId: "",
    firmwareVersion: "",
  });
  await as("tenant-admin").deleteDeviceProfile(copy);
  expect(
    (await admin.getDeviceProfileByProfileId(65001, 101)).deviceProfile?.id,
  ).toBe(global.id);
});

test("deleting a profile also deletes its devices (ADR 052)", async () => {
  const profile = await create(
    admin,
    DeviceProfile.fromPartial({
      tenantId: tenantA,
      name: `m5-cascade-${tag}`,
      adrAlgorithmId: "default",
    }),
  );
  const application = Application.create({
    tenantId: tenantA,
    name: `m5-cascade-${tag}`,
  });
  application.id = (
    await lab.unary(
      applications.create.bind(applications),
      { application },
      "write",
      {},
      adminToken,
    )
  ).id;
  const devEui = randomBytes(8).toString("hex");
  await lab.unary(
    devices.create.bind(devices),
    {
      device: Device.create({
        devEui,
        name: `m5-cascade-${tag}`,
        applicationId: application.id,
        deviceProfileId: profile,
        isDisabled: true,
      }),
    },
    "write",
    {},
    adminToken,
  );
  await admin.deleteDeviceProfile(profile);
  await expect(
    lab.unary(devices.get.bind(devices), { devEui }, "read", {}, adminToken),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  await lab.unary(
    applications.delete.bind(applications),
    { id: application.id },
    "write",
    {},
    adminToken,
  );
});

test("only global administrators delete catalog devices and vendors", async () => {
  for (const name of ["tenant-admin", "regular"]) {
    await expect(
      as(name).deleteProfileDevice(RETIRED_TRACKER),
    ).rejects.toMatchObject(denied);
    await expect(
      as(name).deleteProfileVendor(RETIRED_VENDOR),
    ).rejects.toMatchObject(denied);
  }
  // Deleting a catalog device removes its global profiles too.
  const before = await admin.listGlobalDeviceProfiles({
    ...page,
    search: "",
    deviceId: RETIRED_TRACKER,
  });
  expect(before.totalCount).toBe(1);
  await admin.deleteProfileDevice(RETIRED_TRACKER);
  await expect(admin.getProfileDevice(RETIRED_TRACKER)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(
    admin.getDeviceProfile(before.result[0]!.id),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });

  // Deleting a vendor removes its devices and their profiles.
  await admin.deleteProfileVendor(RETIRED_VENDOR);
  await expect(admin.getProfileVendor(RETIRED_VENDOR)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(admin.getProfileDevice(LEGACY_METER)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
});

test("form metadata comes from the server", async () => {
  const user = as("no-tenant");
  const algorithms = await user.listAdrAlgorithms();
  expect(algorithms.result.map((item) => item.id)).toContain("default");
  const regions = await user.listRegions();
  expect(regions.regions).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: "eu868", region: Region.EU868 }),
    ]),
  );
  const eu868 = await user.getRegion("eu868");
  expect(eu868).toMatchObject({ id: "eu868", region: Region.EU868 });
  expect(eu868.rx2Frequency).toBeGreaterThan(0);
  expect(eu868.uplinkChannels.length).toBeGreaterThan(0);
});
