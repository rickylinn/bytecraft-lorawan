import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { status } from "@grpc/grpc-js";
import { afterAll, beforeAll, expect, test } from "vitest";
import { ChirpStackError, createChirpStackClient } from "./index.js";
import type { ChirpStackUser } from "./index.js";
import { Transport } from "./transport.js";
import { InternalService } from "./internal/service.js";
import { InternalServiceClient } from "./generated/api/internal.js";
import {
  Tenant,
  TenantServiceClient,
  TenantUser,
} from "./generated/api/tenant.js";
import { User, UserServiceClient } from "./generated/api/user.js";
import {
  Gateway,
  GatewayServiceClient,
  ListGatewaysRequest,
} from "./generated/api/gateway.js";
import {
  Application,
  ApplicationServiceClient,
} from "./generated/api/application.js";
import { Device, DeviceServiceClient } from "./generated/api/device.js";
import {
  CodecRuntime,
  DeviceProfile,
  DeviceProfileServiceClient,
} from "./generated/api/device_profile.js";
import {
  MacVersion,
  RegParamsRevision,
  Region,
} from "./generated/common/common.js";

const endpoint = process.env.BYTECRAFT_M1_LAB_GRPC ?? "";
const tlsEndpoint = process.env.BYTECRAFT_M1_LAB_TLS ?? "";
const fixtureDirectory = process.env.BYTECRAFT_M1_LAB_DIR ?? "";
if (
  !/^127\.0\.0\.1:\d+$/.test(endpoint) ||
  !/^localhost:\d+$/.test(tlsEndpoint) ||
  !fixtureDirectory
) {
  throw new Error(
    "M1 integration requires the isolated loopback fixture from infra/scripts/test-stack.sh.",
  );
}
const operator = {
  email: "admin",
  password: readFileSync(`${fixtureDirectory}/operator`, "utf8").trim(),
};
const config = { endpoint, security: { tls: false } as const, timeoutMs: 5000 };
const client = createChirpStackClient(config);
const lab = new Transport(config);
const labLogin = new InternalService(lab);
const users = lab.client(UserServiceClient);
const tenants = lab.client(TenantServiceClient);
const gateways = lab.client(GatewayServiceClient);
const applications = lab.client(ApplicationServiceClient);
const profiles = lab.client(DeviceProfileServiceClient);
const devices = lab.client(DeviceServiceClient);
const internal = lab.client(InternalServiceClient);
const denied = {
  grpcStatus: status.PERMISSION_DENIED,
  code: "ACCESS_DENIED",
  statusCode: 403,
};
const tag = randomBytes(5).toString("hex");
const gatewayRequest = (tenantId: string) =>
  ListGatewaysRequest.create({ tenantId, limit: 25 });

async function fixtureStep<T>(name: string, operation: () => Promise<T>) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof ChirpStackError)
      throw new Error(`Fixture ${name} failed (${error.code}).`);
    throw error;
  }
}

async function seedResources(tenantId: string, token: string) {
  const gateway = Gateway.create({
    tenantId,
    name: `lab-${tag}`,
    gatewayId: randomBytes(8).toString("hex"),
    downlinkPriority: 10,
    statsInterval: 30,
  });
  await lab.unary(
    gateways.create.bind(gateways),
    { gateway },
    "write",
    {},
    token,
  );
  const app = Application.create({ name: `lab-${tag}`, tenantId });
  app.id = (
    await lab.unary(
      applications.create.bind(applications),
      { application: app },
      "write",
      {},
      token,
    )
  ).id;
  const profile = DeviceProfile.create({
    tenantId,
    name: `lab-${tag}`,
    region: Region.EU868,
    regionConfigId: "eu868",
    macVersion: MacVersion.LORAWAN_1_0_4,
    regParamsRevision: RegParamsRevision.RP002_1_0_3,
    adrAlgorithmId: "default",
    supportsOtaa: true,
  });
  profile.id = (
    await lab.unary(
      profiles.create.bind(profiles),
      { deviceProfile: profile },
      "write",
      {},
      token,
    )
  ).id;
  const device = Device.create({
    devEui: randomBytes(8).toString("hex"),
    name: `lab-${tag}`,
    applicationId: app.id,
    deviceProfileId: profile.id,
    isDisabled: true,
  });
  await lab.unary(devices.create.bind(devices), { device }, "write", {}, token);
  return { tenantId, gateway, app, profile, device };
}

const roles = [
  {
    name: "tenant-admin",
    permissions: { isAdmin: true },
    appRead: true,
    appWrite: true,
    gatewayWrite: true,
  },
  {
    name: "device-admin",
    permissions: { isDeviceAdmin: true },
    appRead: true,
    appWrite: true,
    gatewayWrite: false,
  },
  {
    name: "gateway-admin",
    permissions: { isGatewayAdmin: true },
    appRead: false,
    appWrite: false,
    gatewayWrite: true,
  },
  {
    name: "regular-user",
    permissions: {},
    appRead: false,
    appWrite: false,
    gatewayWrite: false,
  },
  {
    name: "app-write",
    permissions: {},
    appRead: true,
    appWrite: true,
    gatewayWrite: false,
  },
  {
    name: "app-read",
    permissions: {},
    appRead: true,
    appWrite: false,
    gatewayWrite: false,
  },
  {
    name: "profile-admin",
    permissions: {},
    appRead: false,
    appWrite: false,
    gatewayWrite: false,
  },
] as const;
type Role = (typeof roles)[number];
type Actor = {
  id: string;
  user: ChirpStackUser;
  credential: { email: string; password: string };
};

let admin: ChirpStackUser;
let tenantA: Awaited<ReturnType<typeof seedResources>>;
let tenantB: typeof tenantA;
let alternateApp: Application;
let alternateProfile: DeviceProfile;
let abpProfile: DeviceProfile;
let otherUser: Actor;
const actors = new Map<Role["name"], Actor>();

async function seedActor(
  role: string,
  membership: Partial<TenantUser>,
  createToken: string,
) {
  const credential = {
    email: `${role}-${tag}@example.invalid`,
    password: randomBytes(24).toString("hex"),
  };
  const { id } = await lab.unary(
    users.create.bind(users),
    {
      user: User.create({ email: credential.email, isActive: true }),
      password: credential.password,
      tenants: [],
    },
    "write",
    {},
    createToken,
  );
  const tenantUser = TenantUser.create({
    ...membership,
    userId: id,
    email: credential.email,
  });
  await lab.unary(
    tenants.addUser.bind(tenants),
    { tenantUser },
    "write",
    {},
    createToken,
  );
  return { id, user: await client.login(credential), credential };
}

beforeAll(async () => {
  admin = await client.login(operator);
  const version = await admin.getVersion();
  expect(version.version).toBe("4.20.2");
  const createToken = await labLogin.login(operator, {});
  const makeTenant = async (suffix: string) =>
    (
      await lab.unary(
        tenants.create.bind(tenants),
        {
          tenant: Tenant.create({
            name: `lab-${tag}-${suffix}`,
            canHaveGateways: true,
          }),
        },
        "write",
        {},
        createToken,
      )
    ).id;
  tenantA = await fixtureStep("tenant A resources", async () =>
    seedResources(await makeTenant("a"), createToken),
  );
  tenantB = await fixtureStep("tenant B resources", async () =>
    seedResources(await makeTenant("b"), createToken),
  );
  alternateApp = Application.create({
    tenantId: tenantA.tenantId,
    name: `other-${tag}`,
  });
  alternateApp.id = (
    await lab.unary(
      applications.create.bind(applications),
      { application: alternateApp },
      "write",
      {},
      createToken,
    )
  ).id;
  alternateProfile = DeviceProfile.create({
    ...tenantA.profile,
    id: "",
    name: `other-${tag}`,
  });
  alternateProfile.id = (
    await lab.unary(
      profiles.create.bind(profiles),
      { deviceProfile: alternateProfile },
      "write",
      {},
      createToken,
    )
  ).id;

  abpProfile = DeviceProfile.create({
    ...tenantA.profile,
    id: "",
    name: `abp-${tag}`,
    supportsOtaa: false,
    payloadCodecRuntime: CodecRuntime.JS,
    payloadCodecScript:
      "function encodeDownlink(input) { return { bytes: [input.data.value] }; }",
  });
  abpProfile.id = (await admin.createDeviceProfile(abpProfile)).id;

  for (const role of roles) {
    const membership = TenantUser.create({
      tenantId: tenantA.tenantId,
      ...role.permissions,
    });
    if (role.name === "app-read" || role.name === "app-write") {
      membership.applications = [
        { applicationId: tenantA.app.id, isReadOnly: role.name === "app-read" },
      ];
    }
    if (role.name === "profile-admin")
      membership.deviceProfiles = [{ deviceProfileId: tenantA.profile.id }];
    actors.set(
      role.name,
      await fixtureStep(role.name, () =>
        seedActor(role.name, membership, createToken),
      ),
    );
  }
  otherUser = await seedActor(
    "other-regular",
    { tenantId: tenantB.tenantId },
    createToken,
  );
  writeFileSync(`${fixtureDirectory}/tenant-id`, `${tenantA.tenantId}\n`, {
    mode: 0o600,
  });
  // Disposable identities for the browser suite (tests/e2e-stack), kept in the
  // protected, throwaway lab directory that test-stack.sh deletes on exit.
  const passwordUser = await seedActor(
    "password-change",
    { tenantId: tenantA.tenantId },
    createToken,
  );
  // An existing scoped member (read-only link to its own application) for
  // the ADR 042 browser regression.
  const scopedApplication = { id: "", name: `scoped-${tag}` };
  scopedApplication.id = (
    await lab.unary(
      applications.create.bind(applications),
      {
        application: Application.create({
          tenantId: tenantA.tenantId,
          name: scopedApplication.name,
        }),
      },
      "write",
      {},
      createToken,
    )
  ).id;
  const scopedUser = await seedActor(
    "scoped",
    {
      tenantId: tenantA.tenantId,
      applications: [{ applicationId: scopedApplication.id, isReadOnly: true }],
    },
    createToken,
  );
  const scopedWriter = await seedActor(
    "scoped-writer",
    {
      tenantId: tenantA.tenantId,
      applications: [
        { applicationId: scopedApplication.id, isReadOnly: false },
      ],
    },
    createToken,
  );
  // An account in no tenant, for the administration browser flows.
  const spare = {
    email: `spare-${tag}@example.invalid`,
    password: randomBytes(24).toString("hex"),
  };
  await lab.unary(
    users.create.bind(users),
    {
      user: User.create({ email: spare.email, isActive: true }),
      password: spare.password,
      tenants: [],
    },
    "write",
    {},
    createToken,
  );
  writeFileSync(
    `${fixtureDirectory}/e2e.json`,
    JSON.stringify({
      tenantA: { id: tenantA.tenantId, name: `lab-${tag}-a` },
      tenantB: { id: tenantB.tenantId, name: `lab-${tag}-b` },
      tag,
      users: {
        tenantAdmin: actors.get("tenant-admin")!.credential,
        gatewayAdmin: actors.get("gateway-admin")!.credential,
        regular: actors.get("regular-user")!.credential,
        other: otherUser.credential,
        password: passwordUser.credential,
        spare,
        scoped: scopedUser.credential,
        scopedWriter: scopedWriter.credential,
        deviceAdmin: actors.get("device-admin")!.credential,
        // Member whose only right is a link to tenant A's seeded profile.
        profileAdmin: actors.get("profile-admin")!.credential,
      },
      scopedApplication,
      profile: { id: tenantA.profile.id, name: tenantA.profile.name },
      abpProfile: { id: abpProfile.id, name: abpProfile.name },
      foreignDevice: {
        devEui: tenantB.device.devEui,
        applicationId: tenantB.app.id,
        profileId: tenantB.profile.id,
      },
    }),
    { mode: 0o600 },
  );
});

afterAll(() => {
  client.close();
  lab.channel.close();
});

test("Login, Profile, GetVersion, gateway list and anonymous capability discovery", async () => {
  const profile = await admin.profile();
  expect(profile.user?.isAdmin).toBe(true);
  expect((await admin.getVersion()).version).toBe("4.20.2");
  const all = await admin.listGateways(gatewayRequest(""));
  expect(all.result.map((item) => item.gatewayId)).toEqual(
    expect.arrayContaining([
      tenantA.gateway.gatewayId,
      tenantB.gateway.gatewayId,
    ]),
  );
  await expect(
    client.login({ ...operator, password: randomBytes(24).toString("hex") }),
  ).rejects.toMatchObject({
    grpcStatus: status.UNAUTHENTICATED,
    code: "AUTH_REQUIRED",
  });
  const settings = await lab.unary(
    internal.settings.bind(internal),
    {},
    "read",
    {},
  );
  expect(settings.openidConnect?.enabled).toBe(false);
  expect(settings.oauth2?.enabled).toBe(false);
  await expect(
    lab.unary(internal.profile.bind(internal), {}, "read", {}),
  ).rejects.toMatchObject({
    grpcStatus: status.UNAUTHENTICATED,
  });
  // Credential failures stay 401, distinct from a valid user's denial (ADR 029).
  const authRequired = { code: "AUTH_REQUIRED", statusCode: 401 };
  const forged = `${randomBytes(12).toString("hex")}.${randomBytes(12).toString("hex")}.x`;
  await expect(
    lab.unary(internal.profile.bind(internal), {}, "read", {}, forged),
  ).rejects.toMatchObject(authRequired);
  await expect(
    lab.unary(
      gateways.get.bind(gateways),
      { gatewayId: tenantA.gateway.gatewayId },
      "read",
      {},
      forged,
    ),
  ).rejects.toMatchObject(authRequired);
  await expect(
    lab.unary(
      gateways.get.bind(gateways),
      { gatewayId: tenantA.gateway.gatewayId },
      "read",
      {},
    ),
  ).rejects.toMatchObject(authRequired);
});

/**
 * Test-only: signs claims with the disposable fixture's own API secret to
 * reach the upstream expiry check without waiting a day. The unexpired
 * control proves the signature is accepted, so only `exp` differs.
 */
function fixtureToken(sub: string, exp: number) {
  const secret = readFileSync(
    `${fixtureDirectory}/secrets/chirpstack_api_secret`,
    "utf8",
  ).trim();
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({
    aud: "chirpstack",
    exp,
    iss: "chirpstack",
    sub,
    typ: "user",
  })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

test("expired credentials are 401 and a deactivated user ends the session", async () => {
  const authRequired = { code: "AUTH_REQUIRED", statusCode: 401 };
  const actor = actors.get("tenant-admin")!;
  const now = Math.floor(Date.now() / 1000);
  const profile = (token: string) =>
    lab.unary(
      internal.profile.bind(internal),
      {},
      "read",
      {},
      token,
      "session",
    );
  expect((await profile(fixtureToken(actor.id, now + 300))).user?.id).toBe(
    actor.id,
  );
  const expired = fixtureToken(actor.id, now - 3600);
  await expect(profile(expired)).rejects.toMatchObject(authRequired);
  await expect(
    lab.unary(
      gateways.get.bind(gateways),
      { gatewayId: tenantA.gateway.gatewayId },
      "read",
      {},
      expired,
    ),
  ).rejects.toMatchObject(authRequired);

  const createToken = await labLogin.login(operator, {});
  const revoked = await seedActor(
    "deactivated",
    { tenantId: tenantA.tenantId, isAdmin: true },
    createToken,
  );
  expect((await revoked.user.profile()).user?.id).toBe(revoked.id);
  await lab.unary(
    users.update.bind(users),
    {
      user: User.create({
        id: revoked.id,
        email: revoked.credential.email,
        isActive: false,
      }),
    },
    "write",
    {},
    createToken,
  );
  // Profile is the session check: an inactive user is no longer authenticated.
  await expect(revoked.user.profile()).rejects.toMatchObject(authRequired);
  // Resource calls cannot tell inactivity from denial upstream; they fail closed.
  await expect(
    revoked.user.getGateway(tenantA.gateway.gatewayId),
  ).rejects.toMatchObject({ code: "ACCESS_DENIED", statusCode: 403 });
});

test.each(roles)(
  "$name honors tenant and resource boundaries",
  async (role) => {
    const { id, user, credential } = actors.get(role.name)!;
    const profile = await user.profile();
    expect(profile.user?.id).toBe(id);
    expect(profile.tenants.map((tenant) => tenant.tenantId)).toEqual([
      tenantA.tenantId,
    ]);
    if (role.name === "app-read" || role.name === "app-write") {
      expect(
        profile.applications.map(({ applicationId, isReadOnly }) => ({
          applicationId,
          isReadOnly,
        })),
      ).toEqual([
        { applicationId: tenantA.app.id, isReadOnly: role.name === "app-read" },
      ]);
    }
    if (role.name === "profile-admin") {
      expect(
        profile.deviceProfiles.map(
          (deviceProfile) => deviceProfile.deviceProfileId,
        ),
      ).toEqual([tenantA.profile.id]);
    }

    const ownGateways = await user.listGateways(
      gatewayRequest(tenantA.tenantId),
    );
    expect(ownGateways.result.map((item) => item.gatewayId)).toEqual([
      tenantA.gateway.gatewayId,
    ]);
    expect(
      (await user.getGateway(tenantA.gateway.gatewayId)).gateway?.tenantId,
    ).toBe(tenantA.tenantId);
    expect(
      (await user.getDeviceProfile(tenantA.profile.id)).deviceProfile?.id,
    ).toBe(tenantA.profile.id);
    if (role.appRead) {
      expect((await user.getApplication(tenantA.app.id)).application?.id).toBe(
        tenantA.app.id,
      );
      expect((await user.getDevice(tenantA.device.devEui)).device?.devEui).toBe(
        tenantA.device.devEui,
      );
    } else {
      await expect(user.getApplication(tenantA.app.id)).rejects.toMatchObject(
        denied,
      );
      await expect(user.getDevice(tenantA.device.devEui)).rejects.toMatchObject(
        denied,
      );
    }
    if (role.name === "app-read" || role.name === "app-write") {
      await expect(user.getApplication(alternateApp.id)).rejects.toMatchObject(
        denied,
      );
    }

    await Promise.all([
      expect(user.getVersion()).rejects.toMatchObject(denied),
      expect(
        user.listGateways(gatewayRequest(tenantB.tenantId)),
      ).rejects.toMatchObject(denied),
      expect(user.getGateway(tenantB.gateway.gatewayId)).rejects.toMatchObject(
        denied,
      ),
      expect(user.getApplication(tenantB.app.id)).rejects.toMatchObject(denied),
      expect(user.getDevice(tenantB.device.devEui)).rejects.toMatchObject(
        denied,
      ),
      expect(user.getDeviceProfile(tenantB.profile.id)).rejects.toMatchObject(
        denied,
      ),
    ]);

    // These harmless same-value writes exercise role permissions through the release API in a disposable stack.
    const token = await labLogin.login(credential, {});
    const updateGateway = lab.unary(
      gateways.update.bind(gateways),
      { gateway: tenantA.gateway },
      "write",
      {},
      token,
    );
    if (role.gatewayWrite) await expect(updateGateway).resolves.toBeDefined();
    else await expect(updateGateway).rejects.toMatchObject(denied);
    const updateApp = lab.unary(
      applications.update.bind(applications),
      { application: tenantA.app },
      "write",
      {},
      token,
    );
    if (role.appWrite) await expect(updateApp).resolves.toBeDefined();
    else await expect(updateApp).rejects.toMatchObject(denied);
    await expect(
      lab.unary(
        gateways.update.bind(gateways),
        { gateway: tenantB.gateway },
        "write",
        {},
        token,
      ),
    ).rejects.toMatchObject(denied);
    if (role.name === "profile-admin") {
      await expect(
        lab.unary(
          profiles.update.bind(profiles),
          { deviceProfile: tenantA.profile },
          "write",
          {},
          token,
        ),
      ).resolves.toBeDefined();
      await expect(
        lab.unary(
          profiles.update.bind(profiles),
          { deviceProfile: alternateProfile },
          "write",
          {},
          token,
        ),
      ).rejects.toMatchObject(denied);
      await expect(
        lab.unary(
          profiles.update.bind(profiles),
          { deviceProfile: tenantB.profile },
          "write",
          {},
          token,
        ),
      ).rejects.toMatchObject(denied);
    }
  },
);

test("concurrent identities share one client without sharing credentials", async () => {
  const first = actors.get("regular-user")!;
  const scopes = [
    { actor: first, own: tenantA, foreign: tenantB },
    { actor: otherUser, own: tenantB, foreign: tenantA },
  ];
  await Promise.all(
    Array.from({ length: 6 }, async (_, trial) => {
      const { actor, own, foreign } = scopes[trial % scopes.length]!;
      const [profile, list] = await Promise.all([
        actor.user.profile(),
        actor.user.listGateways(gatewayRequest(own.tenantId)),
        expect(
          actor.user.getGateway(foreign.gateway.gatewayId),
        ).rejects.toMatchObject(denied),
      ]);
      expect(profile.user?.id).toBe(actor.id);
      expect(list.result.map((item) => item.gatewayId)).toEqual([
        own.gateway.gatewayId,
      ]);
    }),
  );
});

test("real TLS verifies the CA and host and preserves native per-user permissions", async () => {
  const privateCa = readFileSync(`${fixtureDirectory}/test-ca.pem`);
  const standalone = createChirpStackClient({
    endpoint: tlsEndpoint,
    security: { tls: true, ca: privateCa },
    timeoutMs: 5000,
  });
  const wrongHost = createChirpStackClient({
    endpoint: tlsEndpoint.replace("localhost", "127.0.0.1"),
    security: { tls: true, ca: privateCa },
    timeoutMs: 5000,
  });
  const unknownCa = createChirpStackClient({
    endpoint: tlsEndpoint,
    security: { tls: true },
    timeoutMs: 5000,
  });
  try {
    await standalone.check();
    const role = actors.get("app-read")!;
    const user = await standalone.login(role.credential);
    expect((await user.profile()).user?.id).toBe(role.id);
    expect(
      (await user.listGateways(gatewayRequest(tenantA.tenantId))).result[0]
        ?.gatewayId,
    ).toBe(tenantA.gateway.gatewayId);
    await expect(
      user.getGateway(tenantB.gateway.gatewayId),
    ).rejects.toMatchObject(denied);
    await expect(wrongHost.check()).rejects.toMatchObject({
      code: "UPSTREAM_UNAVAILABLE",
    });
    await expect(unknownCa.check()).rejects.toMatchObject({
      code: "UPSTREAM_UNAVAILABLE",
    });
  } finally {
    standalone.close();
    wrongHost.close();
    unknownCa.close();
  }
});

test("DeviceService lifecycle preserves scope and accepts native list filters", async () => {
  const writer = actors.get("app-write")!.user;
  const devEui = randomBytes(8).toString("hex");
  const name = `m7-device-${tag}`;
  const value = Device.create({
    devEui,
    name,
    applicationId: tenantA.app.id,
    deviceProfileId: tenantA.profile.id,
    isDisabled: true,
    tags: { site: "fixture" },
    variables: { calibration: "fixture" },
  });
  await writer.createDevice(value);
  await expect(writer.createDevice(value)).rejects.toMatchObject({
    code: "CONFLICT",
  });
  const filter = {
    applicationId: tenantA.app.id,
    deviceProfileId: tenantA.profile.id,
    search: name,
    tags: { site: "fixture" },
    limit: 1,
  };
  const found = await writer.listDevices(filter);
  expect(found.totalCount).toBe(1);
  expect(found.result[0]?.devEui).toBe(devEui);
  expect(
    (await writer.listDevices({ ...filter, offset: 1 })).result,
  ).toHaveLength(0);
  const loaded = await writer.getDevice(devEui);
  expect(loaded.device?.isDisabled).toBe(true);
  await writer.updateDevice({ ...loaded.device!, description: "Updated" });
  expect((await writer.getDevice(devEui)).device).toMatchObject({
    description: "Updated",
    tags: value.tags,
    variables: value.variables,
  });
  await writer.deleteDevice(devEui);
  expect((await writer.listDevices(filter)).totalCount).toBe(0);
});

test("DeviceService credentials, nonce reset, ABP session and queue round-trip", async () => {
  const writer = actors.get("device-admin")!.user;
  const eui = tenantA.device.devEui;
  const [root, replacement, sessionKey, networkKey] = Array.from(
    { length: 4 },
    () => randomBytes(16).toString("hex"),
  ) as [string, string, string, string];
  appendFileSync(
    `${fixtureDirectory}/device-secrets`,
    [root, replacement, sessionKey, networkKey].join("\n") + "\n",
    { mode: 0o600 },
  );
  const initial = {
    devEui: eui,
    nwkKey: root,
    appKey: "0".repeat(32),
    genAppKey: "0".repeat(32),
  };
  await writer.createDeviceKeys(initial);
  await expect(writer.createDeviceKeys(initial)).rejects.toMatchObject({
    code: "CONFLICT",
  });
  const reader = actors.get("app-read")!.user;
  expect((await reader.getDeviceKeys(eui)).deviceKeys?.nwkKey === root).toBe(
    true,
  );
  await writer.updateDeviceKeys({ ...initial, nwkKey: replacement });
  expect(
    (await writer.getDeviceKeys(eui)).deviceKeys?.nwkKey === replacement,
  ).toBe(true);
  await writer.resetDeviceNonces(eui);
  await writer.deleteDeviceKeys(eui);
  await expect(writer.getDeviceKeys(eui)).rejects.toMatchObject({
    statusCode: 404,
  });

  const devEui = randomBytes(8).toString("hex");
  await writer.createDevice(
    Device.create({
      devEui,
      name: `m7-abp-${tag}`,
      applicationId: tenantA.app.id,
      deviceProfileId: abpProfile.id,
      isDisabled: true,
    }),
  );
  const { devAddr } = await writer.randomDeviceAddress(devEui);
  expect(devAddr).toMatch(/^[a-f0-9]{8}$/);
  const activation = {
    devEui,
    devAddr,
    appSKey: sessionKey,
    nwkSEncKey: networkKey,
    sNwkSIntKey: networkKey,
    fNwkSIntKey: networkKey,
    fCntUp: 3,
    nFCntDown: 4,
    aFCntDown: 5,
  };
  await writer.activateDevice(activation);
  const activated = await reader.getDeviceActivation(devEui);
  expect(activated.deviceActivation?.appSKey === sessionKey).toBe(true);
  expect(activated.deviceActivation?.devAddr).toBe(devAddr);
  expect(activated.deviceActivation?.aFCntDown).toBe(5);
  const base = {
    id: "",
    devEui,
    fPort: 10,
    isPending: false,
    confirmed: true,
    fCntDown: 0,
    isEncrypted: false,
    expiresAt: undefined,
  };
  const raw = await writer.enqueueDeviceDownlink({
    ...base,
    data: Buffer.from("0102", "hex"),
    object: undefined,
  });
  const encoded = await writer.enqueueDeviceDownlink({
    ...base,
    data: Buffer.alloc(0),
    object: { value: 67 },
  });
  const result = await reader.listDeviceQueue(devEui);
  expect(result.totalCount).toBe(2);
  expect(result.result.find((item) => item.id === raw.id)?.isPending).toBe(
    false,
  );
  expect(
    Array.from(
      result.result.find((item) => item.id === encoded.id)?.data ?? [],
    ),
  ).toEqual([67]);
  expect((await reader.nextDeviceDownlinkCounter(devEui)).fCntDown).toBe(4);
  await expect(
    reader.deleteDeviceQueueItem(devEui, raw.id),
  ).rejects.toMatchObject(denied);
  await expect(
    writer.deleteDeviceQueueItem(tenantA.device.devEui, raw.id),
  ).rejects.toMatchObject({ statusCode: 404 });
  await writer.deleteDeviceQueueItem(devEui, raw.id);
  expect((await reader.listDeviceQueue(devEui)).totalCount).toBe(1);
  await writer.flushDeviceQueue(devEui);
  expect((await reader.listDeviceQueue(devEui)).totalCount).toBe(0);
  await writer.enqueueDeviceDownlink({
    ...base,
    data: Buffer.from([1]),
    object: undefined,
  });
  await writer.deactivateDevice(devEui);
  expect(
    (await reader.getDeviceActivation(devEui)).deviceActivation,
  ).toBeUndefined();
  expect((await reader.listDeviceQueue(devEui)).totalCount).toBe(0);
  await writer.deleteDevice(devEui);
});

test("LoRaWAN 1.1 manual activation preserves separate keys and downlink counters", async () => {
  const user = actors.get("device-admin")!.user;
  const devEui = randomBytes(8).toString("hex");
  const { id } = await user.createDeviceProfile(
    DeviceProfile.create({
      ...abpProfile,
      id: "",
      name: `m7-abp-11-${tag}`,
      macVersion: MacVersion.LORAWAN_1_1_0,
    }),
  );
  await user.createDevice(
    Device.create({
      devEui,
      name: `m7-device-11-${tag}`,
      applicationId: tenantA.app.id,
      deviceProfileId: id,
      isDisabled: true,
    }),
  );
  const appSKey = randomBytes(16).toString("hex");
  const nwkSEncKey = randomBytes(16).toString("hex");
  const sNwkSIntKey = randomBytes(16).toString("hex");
  const fNwkSIntKey = randomBytes(16).toString("hex");
  appendFileSync(
    `${fixtureDirectory}/device-secrets`,
    [appSKey, nwkSEncKey, sNwkSIntKey, fNwkSIntKey].join("\n") + "\n",
    { mode: 0o600 },
  );
  const { devAddr } = await user.randomDeviceAddress(devEui);
  await user.activateDevice({
    devEui,
    devAddr,
    appSKey,
    nwkSEncKey,
    sNwkSIntKey,
    fNwkSIntKey,
    fCntUp: 3,
    nFCntDown: 4,
    aFCntDown: 5,
  });
  const { deviceActivation } = await user.getDeviceActivation(devEui);
  expect(deviceActivation?.appSKey === appSKey).toBe(true);
  expect(deviceActivation?.nwkSEncKey === nwkSEncKey).toBe(true);
  expect(deviceActivation?.sNwkSIntKey === sNwkSIntKey).toBe(true);
  expect(deviceActivation?.fNwkSIntKey === fNwkSIntKey).toBe(true);
  expect(deviceActivation?.nFCntDown).toBe(4);
  expect(deviceActivation?.aFCntDown).toBe(5);
  expect((await user.nextDeviceDownlinkCounter(devEui)).fCntDown).toBe(5);
  await user.deactivateDevice(devEui);
  await user.deleteDevice(devEui);
  await user.deleteDeviceProfile(id);
});

test("DeviceService reads, writes and queue permissions follow each JWT concurrently", async () => {
  const eui = tenantA.device.devEui;
  const foreign = tenantB.device.devEui;
  const run = async (read: boolean, operation: Promise<unknown>) => {
    if (read) await expect(operation).resolves.toBeDefined();
    else await expect(operation).rejects.toMatchObject(denied);
  };
  await Promise.all(
    roles.map(async (role) => {
      const user = actors.get(role.name)!.user;
      await Promise.all([
        run(role.appRead, user.getDevice(eui)),
        run(role.appRead, user.getDeviceActivation(eui)),
        run(role.appRead, user.listDeviceQueue(eui)),
        run(role.appRead, user.randomDeviceAddress(eui)),
        run(false, user.getDevice(foreign)),
        run(false, user.getDeviceKeys(foreign)),
        run(false, user.getDeviceActivation(foreign)),
        run(false, user.resetDeviceNonces(foreign)),
        run(false, user.listDeviceQueue(foreign)),
        run(false, user.flushDeviceQueue(foreign)),
        run(false, user.deleteDevice(foreign)),
      ]);
      if (!role.appWrite) {
        await Promise.all([
          run(false, user.updateDevice(tenantA.device)),
          run(false, user.deleteDevice(eui)),
          run(false, user.deactivateDevice(eui)),
          run(false, user.deleteDeviceKeys(eui)),
          run(false, user.flushDeviceQueue(eui)),
          run(
            false,
            user.enqueueDeviceDownlink({
              id: "",
              devEui: eui,
              fPort: 1,
              isPending: false,
              confirmed: false,
              isEncrypted: false,
              fCntDown: 0,
              expiresAt: undefined,
              data: Buffer.from([1]),
              object: undefined,
            }),
          ),
        ]);
      }
    }),
  );
  await expect(admin.getDevice(foreign)).resolves.toMatchObject({
    device: { devEui: foreign },
  });
  await expect(otherUser.user.getDevice(eui)).rejects.toMatchObject(denied);
});
