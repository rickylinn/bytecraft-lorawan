// M6 applications and integrations against the real, digest-pinned
// ChirpStack v4.20.2 lab started by infra/scripts/test-stack.sh. Every call
// runs as a real user, so the assertions are ChirpStack's own authorization,
// including read-only and read-write application links. Integration
// endpoints use reserved `.invalid` hosts and no device ever sends an event,
// so ChirpStack never contacts them.
import { X509Certificate, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  DeviceProfile,
  Encoding,
  InfluxDbPrecision,
  InfluxDbVersion,
  IntegrationKind,
  createChirpStackClient,
} from "./index.js";
import type {
  ChirpStackUser,
  IntegrationMessages,
  IntegrationName,
  Tenant,
} from "./index.js";
import { Transport } from "./transport.js";
import { InternalService } from "./internal/service.js";
import { Device, DeviceServiceClient } from "./generated/api/device.js";

const endpoint = process.env.BYTECRAFT_M1_LAB_GRPC ?? "";
const fixtureDirectory = process.env.BYTECRAFT_M1_LAB_DIR ?? "";
if (!/^127\.0\.0\.1:\d+$/.test(endpoint) || !fixtureDirectory) {
  throw new Error(
    "Application integration requires the loopback fixture from infra/scripts/test-stack.sh.",
  );
}

const config = { endpoint, security: { tls: false } as const, timeoutMs: 5000 };
const client = createChirpStackClient(config);
const lab = new Transport(config);
const devices = lab.client(DeviceServiceClient);
const tag = randomBytes(5).toString("hex");
const operator = {
  email: "admin",
  password: readFileSync(`${fixtureDirectory}/operator`, "utf8").trim(),
};
const denied = { code: "ACCESS_DENIED", statusCode: 403 };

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
let adminToken: string;
let tenantA: string;
let tenantB: string;
let appA: string;
let appB: string;
const people = new Map<string, ChirpStackUser>();
const as = (name: string) => people.get(name)!;
const page = { limit: 100, offset: 0, search: "" };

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
  const email = `m6-${name}-${tag}@example.invalid`;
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

const application = (tenantId: string, name: string) => ({
  id: "",
  tenantId,
  name,
  description: `${name} description`,
  tags: { site: "dock-4", owner: "ops" },
});
const create = async (user: ChirpStackUser, tenantId: string, name: string) =>
  (await user.createApplication(application(tenantId, name))).id;

/** One integration of every kind, with a value in every field. */
const integrations = (
  applicationId: string,
): { [K in IntegrationName]: IntegrationMessages[K] } => ({
  http: {
    applicationId,
    encoding: Encoding.PROTOBUF,
    eventEndpointUrl: "https://hooks.example.invalid/events",
    headers: { Authorization: "Bearer lab-only", "X-Site": "dock-4" },
  },
  influxdb: {
    applicationId,
    endpoint: "https://influx.example.invalid/write",
    db: "lora",
    username: "writer",
    password: "lab-only",
    retentionPolicyName: "autogen",
    precision: InfluxDbPrecision.MS,
    version: InfluxDbVersion.INFLUXDB_1,
    token: "",
    organization: "",
    bucket: "",
  },
  thingsboard: { applicationId, server: "https://tb.example.invalid" },
  mydevices: {
    applicationId,
    endpoint: "https://mydevices.example.invalid/uplink",
  },
  "gcp-pub-sub": {
    applicationId,
    encoding: Encoding.JSON,
    credentialsFile: JSON.stringify({ type: "service_account", lab: true }),
    projectId: "lab-project",
    topicName: "lora-events",
  },
  "aws-sns": {
    applicationId,
    encoding: Encoding.JSON,
    region: "eu-west-1",
    accessKeyId: "AKIALABONLY",
    secretAccessKey: "lab-only",
    topicArn: "arn:aws:sns:eu-west-1:000000000000:lora",
  },
  "azure-service-bus": {
    applicationId,
    encoding: Encoding.PROTOBUF,
    connectionString:
      "Endpoint=sb://lab.example.invalid/;SharedAccessKeyName=lab;SharedAccessKey=lab-only",
    publishName: "lora-events",
  },
  "pilot-things": {
    applicationId,
    server: "https://pilot.example.invalid",
    token: "lab-only",
  },
  ifttt: {
    applicationId,
    key: "lab-only",
    uplinkValues: ["temperature", "humidity"],
    arbitraryJson: false,
    eventPrefix: "reefer",
  },
  blynk: { applicationId, token: "lab-only" },
});
const names = Object.keys(integrations("x")) as IntegrationName[];

beforeAll(async () => {
  admin = await client.login(operator);
  adminToken = await new InternalService(lab).login(operator, {});
  tenantA = (await admin.createTenant(tenantFields(`m6-${tag}-a`))).id;
  tenantB = (await admin.createTenant(tenantFields(`m6-${tag}-b`))).id;
  appA = await create(admin, tenantA, `m6-a-${tag}`);
  appB = await create(admin, tenantA, `m6-b-${tag}`);
  await person("tenant-admin", { tenantId: tenantA, isAdmin: true });
  await person("device-admin", { tenantId: tenantA, isDeviceAdmin: true });
  await person("gateway-admin", { tenantId: tenantA, isGatewayAdmin: true });
  await person("regular", { tenantId: tenantA });
  await person("app-writer", {
    tenantId: tenantA,
    applications: [{ applicationId: appA, isReadOnly: false }],
  });
  await person("app-reader", {
    tenantId: tenantA,
    applications: [{ applicationId: appA, isReadOnly: true }],
  });
  await person("outsider", { tenantId: tenantB, isAdmin: true });
  await person("no-tenant");
});

afterAll(() => {
  client.close();
  lab.channel.close();
});

test("application CRUD by role follows Application(s)Access", async () => {
  for (const name of ["tenant-admin", "device-admin"]) {
    const id = await create(as(name), tenantA, `m6-${name}-${tag}`);
    const read = await as(name).getApplication(id);
    expect(read.application).toEqual({
      ...application(tenantA, `m6-${name}-${tag}`),
      id,
    });
    // Update replaces every field: the stored message with one change keeps
    // the rest.
    await as(name).updateApplication({
      ...read.application!,
      description: "changed",
    });
    expect((await as(name).getApplication(id)).application).toMatchObject({
      description: "changed",
      tags: { site: "dock-4", owner: "ops" },
    });
    await as(name).deleteApplication(id);
    await expect(admin.getApplication(id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  }
  for (const name of ["gateway-admin", "regular", "app-writer", "app-reader"]) {
    await expect(
      create(as(name), tenantA, `m6-denied-${tag}`),
      name,
    ).rejects.toMatchObject(denied);
  }
  // Upstream requires a name.
  await expect(create(admin, tenantA, "")).rejects.toMatchObject({
    statusCode: 400,
  });
});

test("lists show only the applications a user may read", async () => {
  const ids = async (user: ChirpStackUser, search = "") =>
    (await user.listApplications(tenantA, { ...page, search })).result
      .map((item) => item.id)
      .sort();
  expect(await ids(admin)).toEqual([appA, appB].sort());
  expect(await ids(as("tenant-admin"))).toEqual([appA, appB].sort());
  expect(await ids(as("device-admin"))).toEqual([appA, appB].sort());
  // Members without a link see none; linked members only theirs.
  expect(await ids(as("regular"))).toEqual([]);
  expect(await ids(as("gateway-admin"))).toEqual([]);
  expect(await ids(as("app-writer"))).toEqual([appA]);
  expect(await ids(as("app-reader"))).toEqual([appA]);
  expect(await ids(admin, `m6-b-${tag}`)).toEqual([appB]);
  const counted = await admin.listApplications(tenantA, {
    limit: 1,
    offset: 1,
    search: "",
  });
  expect(counted.result).toHaveLength(1);
  expect(counted.totalCount).toBe(2);
});

test("application links: read-write updates its own application only", async () => {
  const writer = as("app-writer");
  const stored = (await writer.getApplication(appA)).application!;
  await writer.updateApplication({ ...stored, description: "by link" });
  expect((await admin.getApplication(appA)).application?.description).toBe(
    "by link",
  );
  await expect(writer.deleteApplication(appA)).rejects.toMatchObject(denied);
  await expect(writer.getApplication(appB)).rejects.toMatchObject(denied);
  await expect(
    writer.updateApplication({ ...stored, id: appB }),
  ).rejects.toMatchObject(denied);

  const reader = as("app-reader");
  expect((await reader.getApplication(appA)).application?.id).toBe(appA);
  await expect(
    reader.updateApplication({ ...stored, description: "x" }),
  ).rejects.toMatchObject(denied);
  await expect(reader.deleteApplication(appA)).rejects.toMatchObject(denied);
  await expect(reader.getApplication(appB)).rejects.toMatchObject(denied);
  for (const name of ["regular", "gateway-admin"]) {
    await expect(as(name).getApplication(appA), name).rejects.toMatchObject(
      denied,
    );
  }
});

test("other tenants and users without a tenant cannot reach applications", async () => {
  const stored = (await admin.getApplication(appA)).application!;
  for (const name of ["outsider", "no-tenant"]) {
    const user = as(name);
    await expect(user.listApplications(tenantA, page)).rejects.toMatchObject(
      denied,
    );
    await expect(user.getApplication(appA)).rejects.toMatchObject(denied);
    await expect(
      user.updateApplication({ ...stored, description: "unauthorized" }),
    ).rejects.toMatchObject(denied);
    await expect(user.deleteApplication(appA)).rejects.toMatchObject(denied);
    await expect(create(user, tenantA, "x")).rejects.toMatchObject(denied);
    await expect(user.listIntegrations(appA)).rejects.toMatchObject(denied);
    await expect(user.getIntegration("http", appA)).rejects.toMatchObject(
      denied,
    );
  }
  expect((await admin.getApplication(appA)).application).toEqual(stored);
  // A tenant administrator of A cannot create in another tenant.
  await expect(create(as("tenant-admin"), tenantB, "x")).rejects.toMatchObject(
    denied,
  );
});

test("every integration kind round-trips; ChirpStack returns credentials in full", async () => {
  const id = await create(admin, tenantA, `m6-integrations-${tag}`);
  try {
    const listed = await admin.listIntegrations(id);
    // MQTT (server-wide) is always listed.
    expect(listed.result.map((item) => item.kind)).toEqual([
      IntegrationKind.MQTT_GLOBAL,
    ]);
    for (const kind of names) {
      await expect(admin.getIntegration(kind, id), kind).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      const config = integrations(id);
      const sent = config[kind];
      if (kind === "http") {
        const attempts = await Promise.allSettled([
          admin.createIntegration(kind, config[kind]),
          admin.createIntegration(kind, config[kind]),
        ]);
        expect(
          attempts.filter((attempt) => attempt.status === "fulfilled"),
        ).toHaveLength(1);
        const loser = attempts.find((attempt) => attempt.status === "rejected");
        expect(loser?.reason).toMatchObject({
          code: "CONFLICT",
          statusCode: 409,
        });
        await expect(
          as("outsider").createIntegration(kind, config[kind]),
        ).rejects.toMatchObject(denied);
      } else {
        await admin.createIntegration(kind, config[kind]);
      }
      // Upstream returns every credential to anyone who may read the
      // application: Bytecraft must never pass these through (ADR 055).
      expect(await admin.getIntegration(kind, id), kind).toEqual(sent);
      await expect(
        admin.createIntegration(kind, config[kind]),
        `${kind} duplicate`,
      ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 });
    }
    expect((await admin.listIntegrations(id)).result).toHaveLength(
      names.length + 1,
    );
    // Update replaces every field.
    const http = (await admin.getIntegration("http", id))!;
    await admin.updateIntegration("http", { ...http, headers: {} });
    expect((await admin.getIntegration("http", id))?.headers).toEqual({});
    for (const kind of names) {
      await admin.deleteIntegration(kind, id);
      await expect(admin.getIntegration(kind, id), kind).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    }
  } finally {
    await admin.deleteApplication(id);
  }
});

test("integrations follow application access, including links", async () => {
  const sent = integrations(appA).thingsboard;
  for (const name of ["regular", "gateway-admin", "app-reader"]) {
    await expect(
      as(name).createIntegration("thingsboard", sent),
      name,
    ).rejects.toMatchObject(denied);
  }
  const writer = as("app-writer");
  await writer.createIntegration("thingsboard", sent);
  try {
    await writer.updateIntegration("thingsboard", {
      ...sent,
      server: "https://tb2.example.invalid",
    });
    // A read-only link can read the configuration (and upstream would show
    // credentials) but not change it.
    expect(
      (await as("app-reader").getIntegration("thingsboard", appA))?.server,
    ).toBe("https://tb2.example.invalid");
    await expect(
      as("app-reader").deleteIntegration("thingsboard", appA),
    ).rejects.toMatchObject(denied);
    await expect(
      writer.createIntegration("thingsboard", { ...sent, applicationId: appB }),
    ).rejects.toMatchObject(denied);
  } finally {
    await writer.deleteIntegration("thingsboard", appA);
  }
});

test("MQTT client certificates are issued for the application by the lab CA", async () => {
  const ca = new X509Certificate(
    readFileSync(`${fixtureDirectory}/gateway-ca/ca.pem`, "utf8"),
  );
  for (const name of ["tenant-admin", "app-writer"]) {
    const issued =
      await as(name).generateMqttIntegrationClientCertificate(appA);
    const certificate = new X509Certificate(issued.tlsCert);
    expect(certificate.subject).toContain(`CN=${appA}`);
    expect(certificate.verify(ca.publicKey)).toBe(true);
    expect(issued.tlsKey).toContain("PRIVATE KEY");
    expect(issued.expiresAt!.getTime()).toBeGreaterThan(Date.now());
  }
  for (const name of ["app-reader", "regular", "outsider"]) {
    await expect(
      as(name).generateMqttIntegrationClientCertificate(appA),
      name,
    ).rejects.toMatchObject(denied);
  }
});

test("usage lists the device profiles and tags of the application's devices", async () => {
  const id = await create(admin, tenantA, `m6-usage-${tag}`);
  const profile = (
    await admin.createDeviceProfile(
      DeviceProfile.fromPartial({
        tenantId: tenantA,
        name: `m6-usage-${tag}`,
        adrAlgorithmId: "default",
      }),
    )
  ).id;
  const devEui = randomBytes(8).toString("hex");
  try {
    await lab.unary(
      devices.create.bind(devices),
      {
        device: Device.create({
          devEui,
          name: `m6-usage-${tag}`,
          applicationId: id,
          deviceProfileId: profile,
          isDisabled: true,
          tags: { floor: "2" },
        }),
      },
      "write",
      {},
      adminToken,
    );
    expect(
      (await admin.listApplicationDeviceProfiles(id)).result.map(
        (item) => item.id,
      ),
    ).toEqual([profile]);
    expect((await admin.listApplicationDeviceTags(id)).result).toEqual([
      { key: "floor", values: ["2"] },
    ]);
    await expect(
      as("regular").listApplicationDeviceProfiles(id),
    ).rejects.toMatchObject(denied);

    // Deleting the application deletes its devices and integrations.
    await admin.createIntegration("blynk", integrations(id).blynk);
    await admin.deleteApplication(id);
    await expect(
      lab.unary(devices.get.bind(devices), { devEui }, "read", {}, adminToken),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(admin.getApplication(id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  } finally {
    await admin.deleteDeviceProfile(profile);
  }
});
