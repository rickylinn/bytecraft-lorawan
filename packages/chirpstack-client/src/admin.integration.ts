// M3 administration against the real, digest-pinned ChirpStack v4.20.2 lab
// started by infra/scripts/test-stack.sh. Every call goes through the facade
// as a real user, so these assertions are ChirpStack's own authorization.
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createChirpStackClient } from "./index.js";
import type { ChirpStackUser, Tenant } from "./index.js";
import { Transport } from "./transport.js";
import { InternalService } from "./internal/service.js";
import { ApplicationServiceClient } from "./generated/api/application.js";
import { TenantServiceClient } from "./generated/api/tenant.js";

const endpoint = process.env.BYTECRAFT_M1_LAB_GRPC ?? "";
const fixtureDirectory = process.env.BYTECRAFT_M1_LAB_DIR ?? "";
if (!/^127\.0\.0\.1:\d+$/.test(endpoint) || !fixtureDirectory) {
  throw new Error(
    "Administration integration requires the loopback fixture from infra/scripts/test-stack.sh.",
  );
}

const config = { endpoint, security: { tls: false } as const, timeoutMs: 5000 };
const client = createChirpStackClient(config);
const lab = new Transport(config);
const applications = lab.client(ApplicationServiceClient);
const rawTenants = lab.client(TenantServiceClient);
const tag = randomBytes(5).toString("hex");
const operator = {
  email: "admin",
  password: readFileSync(`${fixtureDirectory}/operator`, "utf8").trim(),
};

const denied = { code: "ACCESS_DENIED", statusCode: 403 };
const missing = { code: "NOT_FOUND", statusCode: 404 };
const page = { limit: 100, offset: 0 };
// v4.20.2 maps unique-key violations to INTERNAL, not ALREADY_EXISTS (ADR 037).
const uniqueViolation = { grpcStatus: 13, statusCode: 502 };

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
const people = new Map<
  string,
  { id: string; email: string; password: string; user: ChirpStackUser }
>();

async function person(
  name: string,
  membership?: { tenantId: string; isAdmin?: boolean },
) {
  const email = `m3-${name}-${tag}@example.invalid`;
  const password = randomBytes(18).toString("hex");
  const { id } = await admin.createUser(
    { id: "", email, isAdmin: false, isActive: true, note: "" },
    password,
  );
  if (membership) {
    await admin.addTenantUser({
      tenantId: membership.tenantId,
      userId: "",
      email,
      isAdmin: membership.isAdmin ?? false,
      isDeviceAdmin: false,
      isGatewayAdmin: false,
      applications: [],
      deviceProfiles: [],
    });
  }
  const entry = {
    id,
    email,
    password,
    user: await client.login({ email, password }),
  };
  people.set(name, entry);
  return entry;
}
const as = (name: string) => people.get(name)!.user;

beforeAll(async () => {
  admin = await client.login(operator);
  adminToken = await new InternalService(lab).login(operator, {});
  tenantA = (await admin.createTenant(tenantFields(`m3-${tag}-a`))).id;
  tenantB = (await admin.createTenant(tenantFields(`m3-${tag}-b`))).id;
  const application = async (tenantId: string) =>
    (
      await lab.unary(
        applications.create.bind(applications),
        {
          application: {
            id: "",
            tenantId,
            name: `m3-${tag}`,
            description: "",
            tags: {},
          },
        },
        "write",
        {},
        adminToken,
      )
    ).id;
  appA = await application(tenantA);
  appB = await application(tenantB);
  await person("tenant-admin", { tenantId: tenantA, isAdmin: true });
  await person("member", { tenantId: tenantA });
  await person("other-admin", { tenantId: tenantB, isAdmin: true });
  await person("outsider");
});

afterAll(async () => {
  for (const id of [tenantA, tenantB])
    await admin.deleteTenant(id).catch(() => undefined);
  for (const entry of people.values())
    await admin.deleteUser(entry.id).catch(() => undefined);
  client.close();
  lab.channel.close();
});

test("tenant create, update and delete are reserved for global administrators", async () => {
  await expect(
    as("tenant-admin").createTenant(tenantFields(`m3-${tag}-x`)),
  ).rejects.toMatchObject(denied);
  const current = await as("tenant-admin").getTenant(tenantA);
  await expect(
    as("tenant-admin").updateTenant({
      ...current.tenant!,
      description: "nope",
    }),
  ).rejects.toMatchObject(denied);
  await expect(as("tenant-admin").deleteTenant(tenantA)).rejects.toMatchObject(
    denied,
  );

  // Update replaces the whole record, so the caller merges first.
  await admin.updateTenant({
    ...current.tenant!,
    description: "edited",
    maxDeviceCount: 7,
    devAddrPrefixes: ["01000000/8"],
    tags: { site: "lab" },
  });
  const updated = (await admin.getTenant(tenantA)).tenant!;
  expect(updated).toMatchObject({
    name: `m3-${tag}-a`,
    description: "edited",
    maxDeviceCount: 7,
    canHaveGateways: true,
    devAddrPrefixes: ["01000000/8"],
    tags: { site: "lab" },
  });

  const temporary = (await admin.createTenant(tenantFields(`m3-${tag}-temp`)))
    .id;
  await admin.deleteTenant(temporary);
  await expect(admin.getTenant(temporary)).rejects.toMatchObject(missing);
});

test("tenant admins manage their own tenant's members only", async () => {
  const outsider = people.get("outsider")!;
  const member = people.get("member")!;
  const listing = await as("member").listTenantUsers(tenantA, page);
  expect(listing.result.map((item) => item.email)).toEqual(
    expect.arrayContaining([member.email, people.get("tenant-admin")!.email]),
  );
  const add = (tenantId: string, email: string) => ({
    tenantId,
    userId: "",
    email,
    isAdmin: false,
    isDeviceAdmin: false,
    isGatewayAdmin: true,
    applications: [],
    deviceProfiles: [],
  });
  await expect(
    as("member").addTenantUser(add(tenantA, outsider.email)),
  ).rejects.toMatchObject(denied);
  await expect(
    as("tenant-admin").addTenantUser(add(tenantB, outsider.email)),
  ).rejects.toMatchObject(denied);
  await expect(
    as("tenant-admin").listTenantUsers(tenantB, page),
  ).rejects.toMatchObject(denied);

  await as("tenant-admin").addTenantUser(add(tenantA, outsider.email));
  const added = await as("tenant-admin").getTenantUser(tenantA, outsider.id);
  expect(added.tenantUser).toMatchObject({
    isGatewayAdmin: true,
    isAdmin: false,
  });
  await expect(
    as("tenant-admin").addTenantUser(add(tenantA, outsider.email)),
  ).rejects.toMatchObject(uniqueViolation);

  await expect(
    as("member").updateTenantUser({ ...added.tenantUser!, isAdmin: true }),
  ).rejects.toMatchObject(denied);
  await as("tenant-admin").updateTenantUser({
    ...added.tenantUser!,
    isGatewayAdmin: false,
    isDeviceAdmin: true,
  });
  expect(
    (await as("tenant-admin").getTenantUser(tenantA, outsider.id)).tenantUser,
  ).toMatchObject({
    isGatewayAdmin: false,
    isDeviceAdmin: true,
  });
  // The member now sees tenant A through its own Profile.
  expect(
    (await as("outsider").profile()).tenants.map((t) => t.tenantId),
  ).toContain(tenantA);

  await expect(
    as("member").deleteTenantUser(tenantA, outsider.id),
  ).rejects.toMatchObject(denied);
  await as("tenant-admin").deleteTenantUser(tenantA, outsider.id);
  await expect(
    as("tenant-admin").getTenantUser(tenantA, outsider.id),
  ).rejects.toMatchObject(missing);
});

test("v4.20.2 behaviours Bytecraft compensates for (ADR 036)", async () => {
  // 1. AddUser resolves the email before authorizing: a plain member learns
  //    whether an account exists (404) versus a denial (403).
  const probe = (email: string) =>
    as("member").addTenantUser({
      tenantId: tenantA,
      userId: "",
      email,
      isAdmin: false,
      isDeviceAdmin: false,
      isGatewayAdmin: false,
      applications: [],
      deviceProfiles: [],
    });
  await expect(probe(`nobody-${tag}@example.invalid`)).rejects.toMatchObject(
    missing,
  );
  await expect(probe(people.get("outsider")!.email)).rejects.toMatchObject(
    denied,
  );

  // 2. A link to another tenant's application is refused with NOT_FOUND and
  //    the write is rolled back. For AddUser that is indistinguishable from
  //    an unknown email, so the BFF checks links first.
  const member = people.get("member")!;
  const current = (await as("tenant-admin").getTenantUser(tenantA, member.id))
    .tenantUser!;
  const foreign = [{ applicationId: appB, isReadOnly: true }];
  await expect(
    as("tenant-admin").updateTenantUser({ ...current, applications: foreign }),
  ).rejects.toMatchObject(missing);
  expect(
    (await as("tenant-admin").getTenantUser(tenantA, member.id)).tenantUser,
  ).toEqual(current);
  const outsider = people.get("outsider")!;
  await expect(
    as("tenant-admin").addTenantUser({
      tenantId: tenantA,
      userId: "",
      email: outsider.email,
      isAdmin: false,
      isDeviceAdmin: false,
      isGatewayAdmin: false,
      applications: foreign,
      deviceProfiles: [],
    }),
  ).rejects.toMatchObject(missing);
  await expect(
    as("tenant-admin").getTenantUser(tenantA, outsider.id),
  ).rejects.toMatchObject(missing);

  // 3. GetTenantUser returns every member's application links (no user_id
  //    filter, and the response carries no owner), so a member's own links
  //    cannot be read; Bytecraft never writes them back (ADR 042).
  await as("tenant-admin").updateTenantUser({
    ...current,
    applications: [{ applicationId: appA, isReadOnly: true }],
  });
  const admins = (
    await as("tenant-admin").getTenantUser(
      tenantA,
      people.get("tenant-admin")!.id,
    )
  ).tenantUser!;
  expect(admins.applications).toEqual([
    { applicationId: appA, isReadOnly: true },
  ]);
  // The device profile list is filtered correctly.
  expect(admins.deviceProfiles).toEqual([]);
  await as("tenant-admin").updateTenantUser({ ...current, applications: [] });
  expect(
    (await as("tenant-admin").getTenantUser(tenantA, member.id)).tenantUser
      ?.applications,
  ).toEqual([]);

  // 4. TenantService.List ignores user_id for interactive users.
  const filtered = await lab.unary(
    rawTenants.list.bind(rawTenants),
    { limit: 100, offset: 0, search: `m3-${tag}`, userId: member.id },
    "read",
    {},
    adminToken,
  );
  expect(filtered.result.map((t) => t.id)).toEqual(
    expect.arrayContaining([tenantA, tenantB]),
  );
});

test("API keys: tenant admins create and revoke in their tenant; tokens are returned once", async () => {
  const created = await as("tenant-admin").createApiKey(
    { tenantId: tenantA },
    { name: `m3-${tag}`, isReadOnly: true },
  );
  expect(created.token.length).toBeGreaterThan(20);
  const listed = await as("member").listApiKeys({ tenantId: tenantA }, page);
  const item = listed.result.find((key) => key.id === created.id);
  expect(item).toMatchObject({
    name: `m3-${tag}`,
    isReadOnly: true,
    tenantId: tenantA,
    isAdmin: false,
  });
  expect(JSON.stringify(listed)).not.toContain(created.token);

  // The token authenticates as a tenant key: it can read its tenant only.
  const asKey = (id: string) =>
    lab.unary(
      rawTenants.get.bind(rawTenants),
      { id },
      "read",
      {},
      created.token,
    );
  expect((await asKey(tenantA)).tenant?.id).toBe(tenantA);
  await expect(asKey(tenantB)).rejects.toMatchObject(denied);

  await expect(
    as("member").createApiKey(
      { tenantId: tenantA },
      { name: "x", isReadOnly: false },
    ),
  ).rejects.toMatchObject(denied);
  await expect(
    as("tenant-admin").createApiKey(
      { tenantId: tenantB },
      { name: "x", isReadOnly: false },
    ),
  ).rejects.toMatchObject(denied);
  await expect(
    as("tenant-admin").listApiKeys({ admin: true }, page),
  ).rejects.toMatchObject(denied);
  await expect(
    as("tenant-admin").createApiKey(
      { admin: true },
      { name: "x", isReadOnly: false },
    ),
  ).rejects.toMatchObject(denied);
  await expect(
    as("other-admin").deleteApiKey(created.id),
  ).rejects.toMatchObject(denied);

  await as("tenant-admin").deleteApiKey(created.id);
  expect(
    (
      await as("tenant-admin").listApiKeys({ tenantId: tenantA }, page)
    ).result.map((key) => key.id),
  ).not.toContain(created.id);
  // A revoked key is refused as a denial (403), not as an expired sign-in.
  await expect(asKey(tenantA)).rejects.toMatchObject(denied);

  const global = await admin.createApiKey(
    { admin: true },
    { name: `m3-${tag}-global`, isReadOnly: false },
  );
  expect(
    (await admin.listApiKeys({ admin: true }, page)).result.map(
      (key) => key.id,
    ),
  ).toContain(global.id);
  await admin.deleteApiKey(global.id);
});

test("global users are administrator-only, except a user reading themself", async () => {
  const member = people.get("member")!;
  await expect(as("tenant-admin").listUsers(page)).rejects.toMatchObject(
    denied,
  );
  await expect(
    as("tenant-admin").createUser(
      {
        id: "",
        email: `x-${tag}@example.invalid`,
        isAdmin: false,
        isActive: true,
        note: "",
      },
      "pw",
    ),
  ).rejects.toMatchObject(denied);
  expect((await as("member").getUser(member.id)).user?.email).toBe(
    member.email,
  );
  await expect(
    as("member").getUser(people.get("tenant-admin")!.id),
  ).rejects.toMatchObject(denied);
  await expect(
    as("tenant-admin").updatePassword(member.id, "nope"),
  ).rejects.toMatchObject(denied);
  await expect(as("tenant-admin").deleteUser(member.id)).rejects.toMatchObject(
    denied,
  );

  const temp = await person("temporary");
  expect(
    (await admin.listUsers({ limit: 100, offset: 0 })).totalCount,
  ).toBeGreaterThan(4);
  const current = (await admin.getUser(temp.id)).user!;
  await admin.updateUser({ ...current, note: "edited" });
  expect((await admin.getUser(temp.id)).user).toMatchObject({
    note: "edited",
    email: temp.email,
    isActive: true,
  });
  // Passwords must be 8 to 128 bytes; the check runs before the insert.
  await expect(
    admin.createUser(
      { ...current, id: "", email: `p-${tag}@example.invalid` },
      "seven77",
    ),
  ).rejects.toMatchObject({ statusCode: 400 });
  await expect(
    admin.createUser({ ...current, id: "" }, randomBytes(12).toString("hex")),
  ).rejects.toMatchObject(uniqueViolation);

  const next = randomBytes(18).toString("hex");
  await admin.updatePassword(temp.id, next);
  await expect(
    client.login({ email: temp.email, password: temp.password }),
  ).rejects.toMatchObject({ statusCode: 401 });
  const relogged = await client.login({ email: temp.email, password: next });

  await admin.updateUser({ ...current, note: "edited", isActive: false });
  await expect(relogged.profile()).rejects.toMatchObject({ statusCode: 401 });

  await admin.deleteUser(temp.id);
  people.delete("temporary");
  await expect(admin.getUser(temp.id)).rejects.toMatchObject(missing);
});

// Regression for ADR 042 with an existing scoped user: the member's real
// assignments are visible only to the member (Profile, caller-only), every
// UpdateTenantUser replaces them, so an update that does not restate them
// revokes access. Bytecraft therefore refuses unconfirmed updates.
test("existing scoped users: assignments are caller-only and every update replaces them", async () => {
  const scoped = await person("scoped", { tenantId: tenantA });
  const membership = (
    await as("tenant-admin").getTenantUser(tenantA, scoped.id)
  ).tenantUser!;
  await as("tenant-admin").updateTenantUser({
    ...membership,
    applications: [{ applicationId: appA, isReadOnly: true }],
  });
  const own = async () =>
    (await as("scoped").profile()).applications.map((link) => ({
      applicationId: link.applicationId,
      isReadOnly: link.isReadOnly,
    }));
  expect(await own()).toEqual([{ applicationId: appA, isReadOnly: true }]);
  expect((await as("scoped").getApplication(appA)).application?.id).toBe(appA);

  // The administrator's view cannot attribute links: an unscoped member
  // appears to hold the scoped member's assignment.
  const member = people.get("member")!;
  expect(
    (await as("tenant-admin").getTenantUser(tenantA, member.id)).tenantUser
      ?.applications,
  ).toEqual([{ applicationId: appA, isReadOnly: true }]);

  // A flag-only change that does not restate assignments revokes access.
  await as("tenant-admin").updateTenantUser({
    ...membership,
    isGatewayAdmin: true,
    applications: [],
  });
  expect(await own()).toEqual([]);
  await expect(as("scoped").getApplication(appA)).rejects.toMatchObject(denied);

  // Restating the full list restores exactly that assignment.
  await as("tenant-admin").updateTenantUser({
    ...membership,
    isGatewayAdmin: true,
    applications: [{ applicationId: appA, isReadOnly: true }],
  });
  expect(await own()).toEqual([{ applicationId: appA, isReadOnly: true }]);
  expect((await as("scoped").getApplication(appA)).application?.id).toBe(appA);
  expect(
    (await as("tenant-admin").getTenantUser(tenantA, scoped.id)).tenantUser,
  ).toMatchObject({ isGatewayAdmin: true });
});
