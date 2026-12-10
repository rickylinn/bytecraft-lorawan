// M4 gateway management against the real, digest-pinned ChirpStack v4.20.2
// lab started by infra/scripts/test-stack.sh. Every call runs as a real user
// through the facade, so the assertions are ChirpStack's own authorization.
import { readFileSync } from "node:fs";
import { X509Certificate, createPrivateKey, randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  Aggregation,
  ChirpStackError,
  GatewayState,
  ListGatewaysRequest_OrderBy,
  createChirpStackClient,
} from "./index.js";
import type { ChirpStackUser, Gateway, Tenant } from "./index.js";

const endpoint = process.env.BYTECRAFT_M1_LAB_GRPC ?? "";
const fixtureDirectory = process.env.BYTECRAFT_M1_LAB_DIR ?? "";
if (!/^127\.0\.0\.1:\d+$/.test(endpoint) || !fixtureDirectory) {
  throw new Error(
    "Gateway integration requires the loopback fixture from infra/scripts/test-stack.sh.",
  );
}

const config = { endpoint, security: { tls: false } as const, timeoutMs: 5000 };
const client = createChirpStackClient(config);
const tag = randomBytes(5).toString("hex");
const operator = {
  email: "admin",
  password: readFileSync(`${fixtureDirectory}/operator`, "utf8").trim(),
};
const denied = { code: "ACCESS_DENIED", statusCode: 403 };
const invalid = { code: "VALIDATION_ERROR", statusCode: 400 };
// v4.20.2 maps the primary-key violation to INTERNAL (ADR 043).
const uniqueViolation = { grpcStatus: 13, statusCode: 502 };

const tenantFields = (name: string, extra: Partial<Tenant> = {}): Tenant => ({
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
  ...extra,
});

const eui = () => randomBytes(8).toString("hex");
const gatewayFields = (
  tenantId: string,
  name: string,
  extra: Partial<Gateway> = {},
): Gateway => ({
  gatewayId: eui(),
  tenantId,
  name,
  description: "",
  location: undefined,
  tags: {},
  metadata: {},
  statsInterval: 30,
  downlinkPriority: 10,
  ...extra,
});
const list = (tenantId: string, extra: { search?: string } = {}) => ({
  tenantId,
  limit: 100,
  offset: 0,
  search: extra.search ?? "",
  multicastGroupId: "",
  orderBy: ListGatewaysRequest_OrderBy.NAME,
  orderByDesc: false,
});

let admin: ChirpStackUser;
let tenantA: string;
let tenantB: string;
const people = new Map<string, ChirpStackUser>();

async function person(
  name: string,
  membership?: {
    tenantId: string;
    isAdmin?: boolean;
    isGatewayAdmin?: boolean;
    isDeviceAdmin?: boolean;
  },
) {
  const email = `m4-${name}-${tag}@example.invalid`;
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
const as = (name: string) => people.get(name)!;

beforeAll(async () => {
  admin = await client.login(operator);
  tenantA = (await admin.createTenant(tenantFields(`m4-${tag}-a`))).id;
  tenantB = (await admin.createTenant(tenantFields(`m4-${tag}-b`))).id;
  await person("tenant-admin", { tenantId: tenantA, isAdmin: true });
  await person("gateway-admin", { tenantId: tenantA, isGatewayAdmin: true });
  await person("device-admin", { tenantId: tenantA, isDeviceAdmin: true });
  await person("regular", { tenantId: tenantA });
  await person("outsider", { tenantId: tenantB });
  await person("no-tenant");
});

afterAll(() => client.close());

test("gateway CRUD by role follows ChirpStack's GatewayAccess rules", async () => {
  const writers = ["tenant-admin", "gateway-admin"];
  for (const name of writers) {
    const gateway = gatewayFields(tenantA, `m4-${name}-${tag}`, {
      description: "created",
      location: {
        latitude: 1.2903,
        longitude: 103.852,
        altitude: 15,
        source: 0,
        accuracy: 0,
      },
      tags: { site: "north" },
    });
    await as(name).createGateway(gateway);
    const read = await as(name).getGateway(gateway.gatewayId);
    expect(read.gateway).toMatchObject({
      gatewayId: gateway.gatewayId,
      tenantId: tenantA,
      description: "created",
      tags: { site: "north" },
      statsInterval: 30,
      downlinkPriority: 10,
    });
    expect(read.gateway?.location?.latitude).toBeCloseTo(1.2903, 4);
    // Update replaces editable fields; reported metadata is not writable.
    await as(name).updateGateway({
      ...read.gateway!,
      name: `m4-${name}-${tag}-renamed`,
      metadata: { forged: "yes" },
    });
    const updated = await as(name).getGateway(gateway.gatewayId);
    expect(updated.gateway?.name).toBe(`m4-${name}-${tag}-renamed`);
    expect(updated.gateway?.metadata).toEqual({});
    await as(name).deleteGateway(gateway.gatewayId);
    await expect(admin.getGateway(gateway.gatewayId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  }

  // Global administrator, in any tenant.
  const global = gatewayFields(tenantB, `m4-global-${tag}`);
  await admin.createGateway(global);
  await admin.deleteGateway(global.gatewayId);

  // Members without gateway rights read but cannot write.
  const seeded = gatewayFields(tenantA, `m4-seeded-${tag}`);
  await admin.createGateway(seeded);
  for (const name of ["regular", "device-admin"]) {
    const user = as(name);
    expect((await user.getGateway(seeded.gatewayId)).gateway?.name).toBe(
      seeded.name,
    );
    await expect(
      user.createGateway(gatewayFields(tenantA, `m4-${name}`)),
    ).rejects.toMatchObject(denied);
    await expect(
      user.updateGateway({ ...seeded, name: "hijacked" }),
    ).rejects.toMatchObject(denied);
    await expect(user.deleteGateway(seeded.gatewayId)).rejects.toMatchObject(
      denied,
    );
    await expect(
      user.generateGatewayClientCertificate(seeded.gatewayId),
    ).rejects.toMatchObject(denied);
  }
  expect((await admin.getGateway(seeded.gatewayId)).gateway?.name).toBe(
    seeded.name,
  );
  await admin.deleteGateway(seeded.gatewayId);
});

test("tenant isolation: other tenants' gateways are neither listed nor reachable", async () => {
  const own = gatewayFields(tenantA, `m4-own-${tag}`);
  const foreign = gatewayFields(tenantB, `m4-foreign-${tag}`);
  await admin.createGateway(own);
  await admin.createGateway(foreign);
  try {
    for (const name of ["tenant-admin", "gateway-admin", "regular"]) {
      const user = as(name);
      const listed = await user.listGateways(list(tenantA));
      expect(listed.result.map((item) => item.gatewayId)).toContain(
        own.gatewayId,
      );
      expect(listed.result.map((item) => item.gatewayId)).not.toContain(
        foreign.gatewayId,
      );
      await expect(user.listGateways(list(tenantB))).rejects.toMatchObject(
        denied,
      );
      // Missing and foreign gateways are indistinguishable (ADR 029).
      await expect(user.getGateway(foreign.gatewayId)).rejects.toMatchObject(
        denied,
      );
      await expect(user.getGateway(eui())).rejects.toMatchObject(denied);
      await expect(
        user.updateGateway({ ...foreign, name: "hijacked" }),
      ).rejects.toMatchObject(denied);
      await expect(user.deleteGateway(foreign.gatewayId)).rejects.toMatchObject(
        denied,
      );
      await expect(
        user.getGatewayMetrics({
          gatewayId: foreign.gatewayId,
          start: new Date(Date.now() - 3_600_000),
          end: new Date(),
          aggregation: Aggregation.HOUR,
        }),
      ).rejects.toMatchObject(denied);
      await expect(
        user.createGateway(gatewayFields(tenantB, "intruder")),
      ).rejects.toMatchObject(denied);
    }
    // A user in no tenant sees nothing; an empty tenant filter is admin-only.
    await expect(
      as("no-tenant").listGateways(list(tenantA)),
    ).rejects.toMatchObject(denied);
    await expect(as("regular").listGateways(list(""))).rejects.toMatchObject(
      denied,
    );
    // A global administrator can read any gateway by ID, which is why the
    // BFF checks the gateway's tenant against the path (ADR 043).
    expect((await admin.getGateway(foreign.gatewayId)).gateway?.tenantId).toBe(
      tenantB,
    );
    expect(
      (await as("outsider").getGateway(foreign.gatewayId)).gateway,
    ).toBeDefined();
  } finally {
    await admin.deleteGateway(own.gatewayId);
    await admin.deleteGateway(foreign.gatewayId);
  }
});

test("duplicate and invalid gateway IDs and tenant limits as v4.20.2 reports them", async () => {
  const first = gatewayFields(tenantA, `m4-dup-${tag}`);
  await as("gateway-admin").createGateway(first);
  try {
    // Same tenant and another tenant: both INTERNAL, not ALREADY_EXISTS.
    await expect(
      as("gateway-admin").createGateway({ ...first, name: "again" }),
    ).rejects.toMatchObject(uniqueViolation);
    await expect(
      admin.createGateway({ ...first, tenantId: tenantB }),
    ).rejects.toMatchObject(uniqueViolation);
    expect((await admin.getGateway(first.gatewayId)).gateway?.tenantId).toBe(
      tenantA,
    );
    // A tenant member cannot probe for a duplicate in another tenant.
    await expect(
      as("outsider").getGateway(first.gatewayId),
    ).rejects.toMatchObject(denied);
  } finally {
    await admin.deleteGateway(first.gatewayId);
  }

  // Malformed IDs are refused upstream...
  for (const gatewayId of ["0016c001f150081", "zz16c001f1500812"]) {
    await expect(
      admin.createGateway(gatewayFields(tenantA, "bad", { gatewayId })),
    ).rejects.toBeInstanceOf(ChirpStackError);
  }
  // ...but v4.20.2 parses an empty ID as the all-zero EUI and registers it
  // (lrwn EUI64::from_str). The BFF refuses empty IDs first (ADR 043).
  await admin.createGateway(
    gatewayFields(tenantA, "bad-empty", { gatewayId: "" }),
  );
  expect((await admin.getGateway("0000000000000000")).gateway?.name).toBe(
    "bad-empty",
  );
  await admin.deleteGateway("0000000000000000");
  expect(
    (await admin.listGateways(list(tenantA, { search: "bad" }))).totalCount,
  ).toBe(0);
  // Upper case is accepted and stored in lower case.
  const upper = eui().toUpperCase();
  await admin.createGateway(
    gatewayFields(tenantA, "upper", { gatewayId: upper }),
  );
  expect((await admin.getGateway(upper.toLowerCase())).gateway?.gatewayId).toBe(
    upper.toLowerCase(),
  );
  await admin.deleteGateway(upper.toLowerCase());

  // Missing name and a tenant without gateways are INVALID_ARGUMENT.
  await expect(
    admin.createGateway(gatewayFields(tenantA, "")),
  ).rejects.toMatchObject(invalid);
  const closed = (
    await admin.createTenant(
      tenantFields(`m4-${tag}-closed`, { canHaveGateways: false }),
    )
  ).id;
  const limited = (
    await admin.createTenant(
      tenantFields(`m4-${tag}-limited`, { maxGatewayCount: 1 }),
    )
  ).id;
  try {
    await expect(
      admin.createGateway(gatewayFields(closed, "closed")),
    ).rejects.toMatchObject(invalid);
    const only = gatewayFields(limited, "only");
    await admin.createGateway(only);
    await expect(
      admin.createGateway(gatewayFields(limited, "second")),
    ).rejects.toMatchObject(invalid);
    await admin.deleteGateway(only.gatewayId);
  } finally {
    await admin.deleteTenant(closed);
    await admin.deleteTenant(limited);
  }
});

test("search, ordering and pagination of the gateway list", async () => {
  const names = ["alpha", "bravo", "charlie"].map(
    (word) => `m4-page-${tag}-${word}`,
  );
  const created = names.map((name) => gatewayFields(tenantA, name));
  for (const gateway of created) await admin.createGateway(gateway);
  try {
    const search = `m4-page-${tag}`;
    const first = await as("regular").listGateways({
      ...list(tenantA, { search }),
      limit: 2,
    });
    expect(first.totalCount).toBe(3);
    expect(first.result.map((item) => item.name)).toEqual(names.slice(0, 2));
    const second = await as("regular").listGateways({
      ...list(tenantA, { search }),
      limit: 2,
      offset: 2,
    });
    expect(second.result.map((item) => item.name)).toEqual([names[2]]);
    const descending = await as("regular").listGateways({
      ...list(tenantA, { search }),
      orderByDesc: true,
    });
    expect(descending.result.map((item) => item.name)).toEqual(
      [...names].reverse(),
    );
    // Search matches the name, case-insensitively, not the ID.
    const upper = await as("regular").listGateways(
      list(tenantA, { search: search.toUpperCase() }),
    );
    expect(upper.totalCount).toBe(3);
    const byId = await as("regular").listGateways(
      list(tenantA, { search: created[0]!.gatewayId }),
    );
    expect(byId.totalCount).toBe(0);
    const byGatewayId = await as("regular").listGateways({
      ...list(tenantA, { search }),
      orderBy: ListGatewaysRequest_OrderBy.GATEWAY_ID,
    });
    expect(byGatewayId.result.map((item) => item.gatewayId)).toEqual(
      created.map((gateway) => gateway.gatewayId).sort(),
    );
  } finally {
    for (const gateway of created) await admin.deleteGateway(gateway.gatewayId);
  }
});

test("status, last seen and metrics come from ChirpStack, never invented", async () => {
  const gateway = gatewayFields(tenantA, `m4-status-${tag}`);
  await admin.createGateway(gateway);
  try {
    const listed = await as("regular").listGateways(
      list(tenantA, { search: gateway.name }),
    );
    expect(listed.result).toHaveLength(1);
    expect(listed.result[0]).toMatchObject({
      state: GatewayState.NEVER_SEEN,
      lastSeenAt: undefined,
    });
    // GetGateway has no state field; only the list computes it.
    const read = await as("regular").getGateway(gateway.gatewayId);
    expect(read.lastSeenAt).toBeUndefined();
    expect(read).not.toHaveProperty("state");
    // No location was given: ChirpStack stores 0, 0, 0.
    expect(read.gateway?.location).toMatchObject({
      latitude: 0,
      longitude: 0,
      altitude: 0,
    });

    const end = new Date();
    const metrics = await as("regular").getGatewayMetrics({
      gatewayId: gateway.gatewayId,
      start: new Date(end.getTime() - 86_400_000),
      end,
      aggregation: Aggregation.HOUR,
    });
    for (const metric of [
      metrics.rxPackets,
      metrics.txPackets,
      metrics.rxPacketsPerFreq,
      metrics.txPacketsPerFreq,
      metrics.rxPacketsPerDr,
      metrics.txPacketsPerDr,
      metrics.txPacketsPerStatus,
    ]) {
      expect(metric).toBeDefined();
      // A gateway that never reported has nothing but zeros.
      for (const dataset of metric!.datasets) {
        expect(dataset.data.every((value) => value === 0)).toBe(true);
      }
    }
    const duty = await as("regular").getGatewayDutyCycleMetrics({
      gatewayId: gateway.gatewayId,
      start: new Date(end.getTime() - 3_600_000),
      end,
    });
    expect(duty.maxLoadPercentage?.datasets).toEqual([]);
    expect(duty.windowPercentage?.datasets).toEqual([]);
  } finally {
    await admin.deleteGateway(gateway.gatewayId);
  }
});

test("client certificates are issued once, signed by the configured gateway CA", async () => {
  const gateway = gatewayFields(tenantA, `m4-cert-${tag}`);
  await admin.createGateway(gateway);
  try {
    const issued = await as("gateway-admin").generateGatewayClientCertificate(
      gateway.gatewayId,
    );
    const certificate = new X509Certificate(issued.tlsCert);
    const ca = new X509Certificate(
      readFileSync(`${fixtureDirectory}/gateway-ca/ca.pem`, "utf8"),
    );
    expect(certificate.subject).toContain(`CN=${gateway.gatewayId}`);
    expect(certificate.verify(ca.publicKey)).toBe(true);
    expect(new X509Certificate(issued.caCert).fingerprint256).toBe(
      ca.fingerprint256,
    );
    expect(certificate.checkPrivateKey(createPrivateKey(issued.tlsKey))).toBe(
      true,
    );
    expect(issued.expiresAt!.getTime()).toBeGreaterThan(Date.now());
    // The key is never readable afterwards: Get returns no certificate data.
    const read = await as("gateway-admin").getGateway(gateway.gatewayId);
    expect(JSON.stringify(read)).not.toContain("PRIVATE KEY");
    expect(JSON.stringify(read)).not.toContain("BEGIN CERTIFICATE");
    // A second request issues a different key.
    const again = await as("tenant-admin").generateGatewayClientCertificate(
      gateway.gatewayId,
    );
    expect(again.tlsKey).not.toBe(issued.tlsKey);
    await expect(
      as("regular").generateGatewayClientCertificate(gateway.gatewayId),
    ).rejects.toMatchObject(denied);
  } finally {
    await admin.deleteGateway(gateway.gatewayId);
  }
});
