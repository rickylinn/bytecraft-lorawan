// M9 multicast, relay, relay-gateway and FUOTA behavior against the real,
// digest-pinned ChirpStack v4.20.2 lab started by infra/scripts/test-stack.sh.
// Every call runs as a real user. Queue and FUOTA start actions are owner
// approved for this disposable lab only (2026-12-11): its gateway never
// polls the loopback bridge, so nothing is transmitted.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  ChirpStackError,
  DeviceProfile,
  MacVersion,
  MulticastGroupSchedulingType,
  MulticastGroupType,
  RegParamsRevision,
  Region,
  RequestFragmentationSessionStatus,
  createChirpStackClient,
} from "./index.js";
import type {
  ChirpStackUser,
  FuotaDeployment,
  MulticastGroup,
  Tenant,
} from "./index.js";

const endpoint = process.env.BYTECRAFT_M1_LAB_GRPC ?? "";
const fixtureDirectory = process.env.BYTECRAFT_M1_LAB_DIR ?? "";
if (!/^127\.0\.0\.1:\d+$/.test(endpoint) || !fixtureDirectory) {
  throw new Error(
    "Advanced integration requires the loopback fixture from infra/scripts/test-stack.sh.",
  );
}

const client = createChirpStackClient({
  endpoint,
  security: { tls: false },
  timeoutMs: 10_000,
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
let foreignApplication: string;
let profile: string;
let relayProfile: string;
let foreignProfile: string;
const member = hex(8);
const relay = hex(8);
const relayed = hex(8);
const foreignDevice = hex(8);
const gatewayId = hex(8);
const foreignGateway = hex(8);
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
  const email = `m9-${name}-${tag}@example.invalid`;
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

const baseProfile = (tenantId: string, name: string) =>
  DeviceProfile.fromPartial({
    tenantId,
    name,
    region: Region.EU868,
    macVersion: MacVersion.LORAWAN_1_0_4,
    regParamsRevision: RegParamsRevision.RP002_1_0_3,
    adrAlgorithmId: "default",
    supportsOtaa: true,
    uplinkInterval: 3600,
  });

async function device(
  devEui: string,
  applicationId: string,
  profileId: string,
) {
  await admin.createDevice({
    devEui,
    name: `m9-${tag}-${devEui.slice(0, 4)}`,
    description: "",
    applicationId,
    deviceProfileId: profileId,
    skipFcntCheck: false,
    isDisabled: true,
    variables: {},
    tags: {},
    joinEui: "",
  });
}

async function gateway(id: string, tenantId: string) {
  await admin.createGateway({
    gatewayId: id,
    name: `m9-${tag}-${id.slice(0, 4)}`,
    description: "",
    location: {
      latitude: 0,
      longitude: 0,
      altitude: 0,
      source: 0,
      accuracy: 0,
    },
    tenantId,
    tags: {},
    metadata: {},
    statsInterval: 30,
    downlinkPriority: 0,
  });
}

const groupFields = (applicationId: string): MulticastGroup => ({
  id: "",
  applicationId,
  name: `m9-${tag}-lights`,
  region: Region.EU868,
  mcAddr: hex(4),
  mcNwkSKey: hex(16),
  mcAppSKey: hex(16),
  fCnt: 0,
  // Class B with the longest ping-slot period keeps queue items scheduled
  // for up to 128 s, so the queue can be observed and flushed.
  groupType: MulticastGroupType.CLASS_B,
  dr: 3,
  frequency: 869_525_000,
  classBPingSlotPeriodicity: 7,
  classCSchedulingType: MulticastGroupSchedulingType.DELAY,
});

const deploymentFields = (
  applicationId: string,
  deviceProfileId: string,
  payload: Buffer,
): FuotaDeployment => ({
  id: "",
  applicationId,
  deviceProfileId,
  name: `m9-${tag}-firmware`,
  multicastGroupType: MulticastGroupType.CLASS_C,
  multicastClassCSchedulingType: MulticastGroupSchedulingType.DELAY,
  multicastDr: 3,
  multicastClassBPingSlotPeriodicity: 0,
  multicastFrequency: 869_525_000,
  multicastTimeout: 0,
  calculateMulticastTimeout: true,
  unicastMaxRetryCount: 0,
  fragmentationFragmentSize: 0,
  calculateFragmentationFragmentSize: true,
  fragmentationRedundancyPercentage: 10,
  fragmentationSessionIndex: 0,
  fragmentationMatrix: 0,
  fragmentationBlockAckDelay: 1,
  fragmentationDescriptor: Buffer.alloc(4),
  requestFragmentationSessionStatus:
    RequestFragmentationSessionStatus.AFTER_SESSION_TIMEOUT,
  payload,
  onCompleteSetDeviceTags: {},
});

beforeAll(async () => {
  admin = await client.login(operator);
  tenantA = (await admin.createTenant(tenantFields(`m9-${tag}-a`))).id;
  tenantB = (await admin.createTenant(tenantFields(`m9-${tag}-b`))).id;
  const app = (tenantId: string, name: string) =>
    admin.createApplication({
      id: "",
      tenantId,
      name: `m9-${tag}-${name}`,
      description: "",
      tags: {},
    });
  application = (await app(tenantA, "lights")).id;
  foreignApplication = (await app(tenantB, "other")).id;
  profile = (await admin.createDeviceProfile(baseProfile(tenantA, `m9-${tag}`)))
    .id;
  relayProfile = (
    await admin.createDeviceProfile({
      ...baseProfile(tenantA, `m9-${tag}-relay`),
      isRelay: true,
    })
  ).id;
  foreignProfile = (
    await admin.createDeviceProfile(baseProfile(tenantB, `m9-${tag}-b`))
  ).id;
  await device(member, application, profile);
  await device(relay, application, relayProfile);
  await device(relayed, application, profile);
  await device(foreignDevice, foreignApplication, foreignProfile);
  await gateway(gatewayId, tenantA);
  await gateway(foreignGateway, tenantB);
  await person("tenant-admin", { tenantId: tenantA, isAdmin: true });
  await person("device-admin", { tenantId: tenantA, isDeviceAdmin: true });
  await person("gateway-admin", { tenantId: tenantA, isGatewayAdmin: true });
  await person("regular", { tenantId: tenantA });
  await person("app-reader", {
    tenantId: tenantA,
    applications: [{ applicationId: application, isReadOnly: true }],
  });
  await person("app-writer", {
    tenantId: tenantA,
    applications: [{ applicationId: application, isReadOnly: false }],
  });
  await person("outsider", { tenantId: tenantB, isAdmin: true });
  await person("no-tenant");
});

afterAll(async () => {
  for (const id of [application, foreignApplication]) {
    await admin.deleteApplication(id).catch(() => undefined);
  }
  for (const id of [gatewayId, foreignGateway]) {
    await admin.deleteGateway(id).catch(() => undefined);
  }
  for (const id of [profile, relayProfile, foreignProfile]) {
    await admin.deleteDeviceProfile(id).catch(() => undefined);
  }
  client.close();
});

test("multicast group CRUD follows ChirpStack's application roles", async () => {
  const writers = ["tenant-admin", "device-admin", "app-writer"];
  const refused = [
    "gateway-admin",
    "regular",
    "app-reader",
    "outsider",
    "no-tenant",
  ];
  const ids: string[] = [];
  for (const name of writers) {
    ids.push(
      (await as(name).createMulticastGroup(groupFields(application))).id,
    );
  }
  for (const name of refused) {
    await expect(
      as(name).createMulticastGroup(groupFields(application)),
      name,
    ).rejects.toMatchObject(denied);
  }
  const [id] = ids;
  for (const name of [...writers, "app-reader"]) {
    const { multicastGroup } = await as(name).getMulticastGroup(id!);
    expect(multicastGroup?.applicationId, name).toBe(application);
  }
  for (const name of ["gateway-admin", "regular", "outsider", "no-tenant"]) {
    await expect(as(name).getMulticastGroup(id!), name).rejects.toMatchObject(
      denied,
    );
  }
  const listed = await as("app-reader").listMulticastGroups({
    applicationId: application,
    limit: 100,
    offset: 0,
  });
  expect(listed.result.map((item) => item.id).sort()).toEqual([...ids].sort());
  await expect(
    as("app-reader").updateMulticastGroup({
      ...groupFields(application),
      id: id!,
    }),
  ).rejects.toMatchObject(denied);
  await as("app-writer").updateMulticastGroup({
    ...groupFields(application),
    id: id!,
    name: `m9-${tag}-renamed`,
  });
  expect((await admin.getMulticastGroup(id!)).multicastGroup?.name).toBe(
    `m9-${tag}-renamed`,
  );
  await expect(
    as("app-reader").deleteMulticastGroup(id!),
  ).rejects.toMatchObject(denied);
  for (const groupId of ids)
    await as("tenant-admin").deleteMulticastGroup(groupId);
});

test("multicast members stay in the group's application and tenant", async () => {
  const { id } = await admin.createMulticastGroup(groupFields(application));
  await as("app-writer").addMulticastDevice(id, member);
  await expect(
    as("app-writer").addMulticastDevice(id, foreignDevice),
  ).rejects.toBeInstanceOf(ChirpStackError);
  await as("tenant-admin").addMulticastGateway(id, gatewayId);
  await expect(
    as("tenant-admin").addMulticastGateway(id, foreignGateway),
  ).rejects.toBeInstanceOf(ChirpStackError);
  await expect(
    as("app-reader").addMulticastDevice(id, relayed),
  ).rejects.toMatchObject(denied);
  const devices = await as("app-reader").listDevices({
    applicationId: application,
    multicastGroupId: id,
    limit: 100,
    offset: 0,
  });
  expect(devices.result.map((item) => item.devEui)).toEqual([member]);
  await as("app-writer").removeMulticastDevice(id, member);
  await as("tenant-admin").removeMulticastGateway(id, gatewayId);
  expect(
    (
      await admin.listDevices({
        applicationId: application,
        multicastGroupId: id,
        limit: 100,
        offset: 0,
      })
    ).totalCount,
  ).toBe(0);
  await admin.deleteMulticastGroup(id);
});

test("multicast queue writes need tenant or device administration", async () => {
  const { id } = await admin.createMulticastGroup(groupFields(application));
  await admin.addMulticastGateway(id, gatewayId);
  const item = {
    multicastGroupId: id,
    fCnt: 0,
    fPort: 10,
    data: Buffer.from([1, 2, 3]),
    expiresAt: undefined,
  };
  // Pinned upstream: an application write link is not enough to enqueue.
  for (const name of ["app-writer", "app-reader", "regular", "outsider"]) {
    await expect(as(name).enqueueMulticast(item), name).rejects.toMatchObject(
      denied,
    );
  }
  const { fCnt } = await as("device-admin").enqueueMulticast(item);
  expect(fCnt).toBe(0);
  const queue = await as("app-reader").listMulticastQueue(id);
  expect(queue.items.length).toBeGreaterThan(0);
  expect(queue.items[0]).toMatchObject({ fPort: 10, fCnt: 0 });
  // Pinned upstream lets any tenant member list the queue, even without
  // read access to the group; ByteCraft loads the group first (ADR 067).
  await expect(as("regular").getMulticastGroup(id)).rejects.toMatchObject(
    denied,
  );
  await expect(as("regular").listMulticastQueue(id)).resolves.toBeDefined();
  await expect(as("outsider").listMulticastQueue(id)).rejects.toMatchObject(
    denied,
  );
  await expect(as("app-writer").flushMulticastQueue(id)).rejects.toMatchObject(
    denied,
  );
  await as("tenant-admin").flushMulticastQueue(id);
  expect((await admin.listMulticastQueue(id)).items).toEqual([]);
  await admin.deleteMulticastGroup(id);
});

test("relays attach devices of the same application only", async () => {
  const relays = await as("app-reader").listRelays(application, {
    limit: 100,
    offset: 0,
  });
  expect(relays.result.map((item) => item.devEui)).toEqual([relay]);
  await expect(
    as("app-reader").addRelayDevice(relay, relayed),
  ).rejects.toMatchObject(denied);
  await expect(
    as("regular").listRelayDevices(relay, { limit: 10, offset: 0 }),
  ).rejects.toMatchObject(denied);
  // A device that is not a relay cannot relay; a foreign device is refused.
  await expect(
    as("app-writer").addRelayDevice(member, relayed),
  ).rejects.toBeInstanceOf(ChirpStackError);
  await expect(
    as("tenant-admin").addRelayDevice(relay, foreignDevice),
  ).rejects.toBeInstanceOf(ChirpStackError);
  await as("app-writer").addRelayDevice(relay, relayed);
  const attached = await as("app-reader").listRelayDevices(relay, {
    limit: 10,
    offset: 0,
  });
  expect(attached.result.map((item) => item.devEui)).toEqual([relayed]);
  await as("app-writer").removeRelayDevice(relay, relayed);
  expect(
    (await admin.listRelayDevices(relay, { limit: 10, offset: 0 })).totalCount,
  ).toBe(0);
});

test("relay gateways are tenant-scoped; none exist without mesh hardware", async () => {
  for (const name of ["tenant-admin", "gateway-admin", "regular"]) {
    const list = await as(name).listRelayGateways(tenantA, {
      limit: 10,
      offset: 0,
    });
    expect(list.totalCount, name).toBe(0);
  }
  for (const name of ["outsider", "no-tenant"]) {
    await expect(
      as(name).listRelayGateways(tenantA, { limit: 10, offset: 0 }),
      name,
    ).rejects.toMatchObject(denied);
  }
  await expect(
    as("tenant-admin").getRelayGateway(tenantA, "01020304"),
  ).rejects.toMatchObject({ statusCode: 404 });
  await expect(
    as("regular").deleteRelayGateway(tenantA, "01020304"),
  ).rejects.toMatchObject(denied);
});

test("FUOTA deployments: roles, membership scope, start once", async () => {
  const image = randomBytes(2048);
  for (const name of ["gateway-admin", "regular", "app-reader", "outsider"]) {
    await expect(
      as(name).createFuotaDeployment(
        deploymentFields(application, profile, image),
      ),
      name,
    ).rejects.toMatchObject(denied);
  }
  await expect(
    admin.createFuotaDeployment(
      deploymentFields(application, foreignProfile, image),
    ),
  ).rejects.toBeInstanceOf(ChirpStackError);
  const { id } = await as("app-writer").createFuotaDeployment(
    deploymentFields(application, profile, image),
  );
  const read = await as("app-reader").getFuotaDeployment(id);
  expect(Buffer.from(read.deployment!.payload).equals(image)).toBe(true);
  await expect(as("regular").getFuotaDeployment(id)).rejects.toMatchObject(
    denied,
  );
  await expect(
    as("app-reader").addFuotaDevices(id, [member]),
  ).rejects.toMatchObject(denied);
  // Devices must use the deployment's profile; gateways its tenant.
  await expect(
    as("app-writer").addFuotaDevices(id, [relay]),
  ).rejects.toBeInstanceOf(ChirpStackError);
  await expect(
    as("app-writer").addFuotaGateways(id, [foreignGateway]),
  ).rejects.toBeInstanceOf(ChirpStackError);
  await as("app-writer").addFuotaDevices(id, [member]);
  await as("app-writer").addFuotaGateways(id, [gatewayId]);
  expect(
    (await as("app-reader").listFuotaDevices(id, { limit: 10, offset: 0 }))
      .result[0]?.devEui,
  ).toBe(member);
  expect(
    (await as("app-reader").listFuotaGateways(id, { limit: 10, offset: 0 }))
      .result[0]?.gatewayId,
  ).toBe(gatewayId);
  await as("app-writer").updateFuotaDeployment({
    ...read.deployment!,
    name: `m9-${tag}-firmware-v2`,
  });
  await expect(as("app-reader").startFuotaDeployment(id)).rejects.toMatchObject(
    denied,
  );
  await as("app-writer").startFuotaDeployment(id);
  await expect(as("app-writer").startFuotaDeployment(id)).rejects.toMatchObject(
    { statusCode: 409 },
  );
  await expect(
    as("app-writer").updateFuotaDeployment({
      ...read.deployment!,
      name: "after start",
    }),
  ).rejects.toMatchObject({ statusCode: 409 });
  const started = await as("app-reader").getFuotaDeployment(id);
  expect(started.startedAt).toBeInstanceOf(Date);
  const jobs = await as("app-reader").listFuotaJobs(id);
  expect(jobs.jobs.map((job) => job.job)).toContain("CREATE_MC_GROUP");
  await as("app-writer").deleteFuotaDeployment(id);
});

// Owner decision 3 (2026-12-11): measure the real firmware limits on the
// pinned server instead of assuming tonic's 4 MiB default. Two limits apply:
// the transport/storage limit (fixed multicast timeout), and ChirpStack's own
// session-length check when it calculates the timeout from the image. The
// probe finds both at 16 KiB resolution and proves the largest accepted image
// reads back intact. Numbers are recorded in ADR 069.
const largestAccepted = async (fixedTimeout: boolean) => {
  const step = 16 * 1024;
  const attempt = async (bytes: number) => {
    let stage = "create";
    try {
      const { id } = await admin.createFuotaDeployment({
        ...deploymentFields(application, profile, Buffer.alloc(bytes, 0xa5)),
        ...(fixedTimeout && {
          calculateMulticastTimeout: false,
          multicastTimeout: 15,
        }),
      });
      stage = "delete";
      try {
        await admin.deleteFuotaDeployment(id);
      } catch (error) {
        // Seen twice in about six runs: pinned DeleteFuotaDeployment answers
        // NOT_FOUND for a deployment created moments before. The create was
        // accepted, which is what this probe measures, so it counts once a
        // read confirms the deployment is gone. Any other outcome fails.
        if (!(error instanceof ChirpStackError) || error.grpcStatus !== 5)
          throw error;
        stage = "delete check";
        await expect(admin.getFuotaDeployment(id)).rejects.toMatchObject({
          grpcStatus: 5,
        });
        console.info(
          `M9 FUOTA probe: delete of ${bytes} B returned NOT_FOUND; read confirms it is gone`,
        );
      }
      return undefined;
    } catch (error) {
      if (error instanceof ChirpStackError)
        return `${stage}: grpc status ${error.grpcStatus}`;
      throw error;
    }
  };
  let low = step;
  let high = 8 * 1024 * 1024;
  expect(await attempt(low)).toBeUndefined();
  const refusal = await attempt(high);
  expect(refusal).toMatch(/^create: /);
  let last = refusal;
  while (high - low > step) {
    const middle = Math.floor((low + high) / 2 / step) * step;
    const outcome = await attempt(middle);
    if (outcome === undefined) low = middle;
    else [high, last] = [middle, outcome];
  }
  expect(last).toMatch(/^create: /);
  return { low, high, refusal: last };
};

test("FUOTA image size limits are measured on the pinned server", async () => {
  const fixed = await largestAccepted(true);
  const { id } = await admin.createFuotaDeployment({
    ...deploymentFields(application, profile, Buffer.alloc(fixed.low, 0xa5)),
    calculateMulticastTimeout: false,
    multicastTimeout: 15,
  });
  let readBack: number | string;
  try {
    readBack =
      (await admin.getFuotaDeployment(id)).deployment?.payload.length ?? -1;
  } catch (error) {
    readBack = `grpc status ${(error as ChirpStackError).grpcStatus}`;
  }
  await admin.deleteFuotaDeployment(id);
  const calculated = await largestAccepted(false);
  console.info(
    `M9 FUOTA limit, fixed timeout: accepted ${fixed.low} B, refused ${fixed.high} B (${fixed.refusal}), read-back ${readBack}`,
  );
  console.info(
    `M9 FUOTA limit, calculated timeout (Class C, DR3, 10%): accepted ${calculated.low} B, refused ${calculated.high} B (${calculated.refusal})`,
  );
  expect(readBack).toBe(fixed.low);
  // ByteCraft's FUOTA_MAX_PAYLOAD_BYTES (4 MiB - 64 KiB) must stay below it.
  expect(fixed.low).toBeGreaterThanOrEqual(4 * 1024 * 1024 - 64 * 1024);
  expect(calculated.low).toBeLessThanOrEqual(fixed.low);
});
