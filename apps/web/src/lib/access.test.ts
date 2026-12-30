import type { MeResponse } from "@bytecraft/shared";
import { expect, test } from "vitest";
import {
  roleLabels,
  tenantAccess,
  tenantCapabilities,
  visibleNavigation,
} from "./access";
import { safeNext } from "./utils";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function me(
  isAdmin: boolean,
  tenants: Partial<MeResponse["tenants"][number]>[] = [],
): MeResponse {
  return {
    user: { id: "33333333-3333-4333-8333-333333333333", email: "u", isAdmin },
    tenants: tenants.map((tenant) => ({
      tenantId: A,
      isAdmin: false,
      isDeviceAdmin: false,
      isGatewayAdmin: false,
      ...tenant,
    })),
    applications: [],
    deviceProfiles: [],
    session: {
      csrfToken: "x",
      idleExpiresAt: "2026-01-01T00:00:00Z",
      absoluteExpiresAt: "2026-01-01T00:00:00Z",
    },
  };
}

const ids = (items: { id: string }[]) => items.map((item) => item.id);
const ALL = new Set(["M2", "M3", "M4", "M5", "M6"] as const);
// ALL is the pre-M8 set; the delivery test below covers the M8 items.

test.each([
  [
    "global admin",
    me(true),
    A,
    ["Global administrator"],
    [true, true, true, true],
  ],
  [
    "tenant admin",
    me(false, [{ isAdmin: true }]),
    A,
    ["Tenant administrator"],
    [true, true, true, true],
  ],
  [
    "gateway admin",
    me(false, [{ isGatewayAdmin: true }]),
    A,
    ["Gateway administrator"],
    [true, true, false, false],
  ],
  [
    "device admin",
    me(false, [{ isDeviceAdmin: true }]),
    A,
    ["Device administrator"],
    [true, false, true, false],
  ],
  [
    "regular user",
    me(false, [{}]),
    A,
    ["Tenant user"],
    [true, false, false, false],
  ],
  [
    "foreign tenant",
    me(false, [{ isAdmin: true }]),
    B,
    [],
    [false, false, false, false],
  ],
] as const)("%s capabilities", (_name, profile, tenant, labels, allowed) => {
  const access = tenantAccess(profile, tenant);
  expect(roleLabels(access)).toEqual(labels);
  expect(tenantCapabilities(access).map((c) => c.allowed)).toEqual(allowed);
});

test("navigation follows roles and delivery gates", () => {
  expect(
    ids(
      visibleNavigation(me(false, [{}]), A, new Set(["M2", "M3", "M4", "M5"])),
    ),
  ).toEqual([
    "tenants",
    "profile-library",
    "overview",
    "gateways",
    "device-profiles",
  ]);
  expect(ids(visibleNavigation(me(false, [{}]), undefined))).toEqual([
    "tenants",
    "profile-library",
    "regions",
  ]);
  // A tenant admin of A gets nothing tenant-scoped for B.
  expect(
    ids(visibleNavigation(me(false, [{ isAdmin: true }]), B, ALL)),
  ).toEqual(["tenants", "profile-library"]);
  expect(
    ids(visibleNavigation(me(false, [{ isAdmin: true }]), A, ALL)),
  ).toEqual([
    "tenants",
    "profile-library",
    "overview",
    "gateways",
    "device-profiles",
    "applications",
    "tenant-users",
    "tenant-api-keys",
  ]);
  expect(ids(visibleNavigation(me(false, [{}]), A, ALL))).toEqual([
    "tenants",
    "profile-library",
    "overview",
    "gateways",
    "device-profiles",
    "applications",
  ]);
  expect(ids(visibleNavigation(me(true), B, ALL))).toEqual([
    "tenants",
    "profile-library",
    "overview",
    "gateways",
    "device-profiles",
    "applications",
    "tenant-users",
    "tenant-api-keys",
    "admin-users",
    "admin-api-keys",
  ]);
});

test.each([
  [null, "/"],
  ["/tenants/x", "/tenants/x"],
  ["//evil.example", "/"],
  ["https://evil.example", "/"],
  ["/\\evil.example", "/"],
  ["/login?next=/x", "/"],
])("post-login destination %s resolves to %s", (value, expected) => {
  expect(safeNext(value)).toBe(expected);
});

test("this build delivers M9 relay gateways with the earlier pages", () => {
  expect(ids(visibleNavigation(me(true), A))).toEqual([
    "dashboard",
    "tenants",
    "profile-library",
    "regions",
    "overview",
    "tenant-dashboard",
    "gateways",
    "relay-gateways",
    "device-profiles",
    "applications",
    "tenant-users",
    "tenant-api-keys",
    "admin-users",
    "admin-api-keys",
  ]);
  expect(ids(visibleNavigation(me(false, [{ isAdmin: true }]), A))).toEqual([
    "tenants",
    "profile-library",
    "regions",
    "overview",
    "tenant-dashboard",
    "gateways",
    "relay-gateways",
    "device-profiles",
    "applications",
    "tenant-users",
    "tenant-api-keys",
  ]);
  expect(
    ids(visibleNavigation(me(false, [{ isGatewayAdmin: true }]), A)),
  ).toEqual([
    "tenants",
    "profile-library",
    "regions",
    "overview",
    "tenant-dashboard",
    "gateways",
    "relay-gateways",
    "device-profiles",
    "applications",
  ]);
  // Every member may read gateways and device profiles; ChirpStack still
  // decides each request.
  expect(ids(visibleNavigation(me(false, [{}]), A))).toEqual([
    "tenants",
    "profile-library",
    "regions",
    "overview",
    "tenant-dashboard",
    "gateways",
    "relay-gateways",
    "device-profiles",
    "applications",
  ]);
  // Not a member of this tenant: only the library every user may read.
  expect(ids(visibleNavigation(me(false, []), A))).toEqual([
    "tenants",
    "profile-library",
    "regions",
  ]);
});
