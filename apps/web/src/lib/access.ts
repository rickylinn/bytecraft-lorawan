import type { MeResponse } from "@bytecraft/shared";

/**
 * Navigation and capability hints derived from the upstream Profile. These
 * only shape the UI; every request is still authorized by ChirpStack with
 * the user's own credential. A hidden link is not a security boundary.
 */
export type TenantAccess = {
  globalAdmin: boolean;
  member: boolean;
  tenantAdmin: boolean;
  gatewayAdmin: boolean;
  deviceAdmin: boolean;
};

export function tenantAccess(me: MeResponse, tenantId: string): TenantAccess {
  const membership = me.tenants.find((tenant) => tenant.tenantId === tenantId);
  const globalAdmin = me.user.isAdmin;
  const tenantAdmin = globalAdmin || Boolean(membership?.isAdmin);
  return {
    globalAdmin,
    member: Boolean(membership),
    tenantAdmin,
    gatewayAdmin: tenantAdmin || Boolean(membership?.isGatewayAdmin),
    deviceAdmin: tenantAdmin || Boolean(membership?.isDeviceAdmin),
  };
}

/** Human-readable role summary from the version-matched upstream flags. */
export function roleLabels(access: TenantAccess): string[] {
  if (access.globalAdmin) return ["Global administrator"];
  if (access.tenantAdmin) return ["Tenant administrator"];
  const labels: string[] = [];
  if (access.gatewayAdmin) labels.push("Gateway administrator");
  if (access.deviceAdmin) labels.push("Device administrator");
  if (access.member && labels.length === 0) labels.push("Tenant user");
  return labels;
}

export type Capability = { label: string; allowed: boolean };

/**
 * What the pinned v4.20.2 validators allow at tenant level. Application and
 * device-profile links can grant more; those are listed separately.
 */
export function tenantCapabilities(access: TenantAccess): Capability[] {
  return [
    {
      label: "View gateways, device profiles and tenant details",
      allowed: access.member || access.globalAdmin,
    },
    { label: "Create and edit gateways", allowed: access.gatewayAdmin },
    {
      label: "Create and edit applications, devices and device profiles",
      allowed: access.deviceAdmin,
    },
    { label: "Manage tenant users and API keys", allowed: access.tenantAdmin },
  ];
}

export type NavSection = "workspace" | "tenant" | "administration";

export type NavItem = {
  id: string;
  label: string;
  section: NavSection;
  /** Milestone that delivers the page; only delivered pages are rendered. */
  milestone: "M2" | "M3" | "M4" | "M5" | "M6" | "M8" | "M9" | "TenantDashboard";
  path: (tenantId: string | undefined) => string | undefined;
  visible: (me: MeResponse, access: TenantAccess | undefined) => boolean;
};

const always = () => true;
const inTenant = (_me: MeResponse, access: TenantAccess | undefined) =>
  Boolean(access && (access.member || access.globalAdmin));

export const navigation: NavItem[] = [
  {
    id: "dashboard",
    label: "Network dashboard",
    section: "workspace",
    milestone: "M8",
    path: () => "/dashboard",
    // Server-wide summaries are IsAdmin upstream.
    visible: (me) => me.user.isAdmin,
  },
  {
    id: "tenants",
    label: "Tenants",
    section: "workspace",
    milestone: "M2",
    path: () => "/tenants",
    visible: always,
  },
  {
    id: "profile-library",
    label: "Profile library",
    section: "workspace",
    milestone: "M5",
    path: () => "/device-profiles/global",
    // Global profiles and the vendor catalog are readable by every user.
    visible: always,
  },
  {
    id: "regions",
    label: "Regions",
    section: "workspace",
    milestone: "M8",
    path: () => "/regions",
    visible: always,
  },

  {
    id: "overview",
    label: "Overview",
    section: "tenant",
    milestone: "M2",
    path: (t) => t && `/tenants/${t}`,
    visible: inTenant,
  },
  {
    id: "tenant-dashboard",
    label: "Dashboard",
    section: "tenant",
    milestone: "TenantDashboard",
    path: (t) => t && `/tenants/${t}/dashboard`,
    visible: inTenant,
  },
  {
    id: "gateways",
    label: "Gateways",
    section: "tenant",
    milestone: "M4",
    path: (t) => t && `/tenants/${t}/gateways`,
    visible: inTenant,
  },
  {
    id: "relay-gateways",
    label: "Relay gateways",
    section: "tenant",
    milestone: "M9",
    path: (t) => t && `/tenants/${t}/relay-gateways`,
    // ChirpStack lists relay gateways to any tenant member.
    visible: inTenant,
  },
  {
    id: "device-profiles",
    label: "Device profiles",
    section: "tenant",
    milestone: "M5",
    path: (t) => t && `/tenants/${t}/device-profiles`,
    visible: inTenant,
  },
  {
    id: "applications",
    label: "Applications",
    section: "tenant",
    milestone: "M6",
    path: (t) => t && `/tenants/${t}/applications`,
    visible: inTenant,
  },
  {
    id: "tenant-users",
    label: "Tenant users",
    section: "tenant",
    milestone: "M3",
    path: (t) => t && `/tenants/${t}/users`,
    visible: (_me, access) => Boolean(access?.tenantAdmin),
  },
  {
    id: "tenant-api-keys",
    label: "Tenant API keys",
    section: "tenant",
    milestone: "M3",
    path: (t) => t && `/tenants/${t}/api-keys`,
    visible: (_me, access) => Boolean(access?.tenantAdmin),
  },
  {
    id: "admin-users",
    label: "Users",
    section: "administration",
    milestone: "M3",
    path: () => "/admin/users",
    visible: (me) => me.user.isAdmin,
  },
  {
    id: "admin-api-keys",
    label: "API keys",
    section: "administration",
    milestone: "M3",
    path: () => "/admin/api-keys",
    visible: (me) => me.user.isAdmin,
  },
];

export const DELIVERED = new Set<NavItem["milestone"]>([
  "M2",
  "M3",
  "M4",
  "M5",
  "M6",
  "M8",
  "M9",
  "TenantDashboard",
]);

/** Items the user may see, limited to pages that exist in this build. */
export function visibleNavigation(
  me: MeResponse,
  tenantId: string | undefined,
  delivered: ReadonlySet<NavItem["milestone"]> = DELIVERED,
) {
  const access = tenantId ? tenantAccess(me, tenantId) : undefined;
  return navigation.flatMap((item) => {
    const path = item.path(tenantId);
    if (!path || !delivered.has(item.milestone) || !item.visible(me, access)) {
      return [];
    }
    return [{ ...item, href: path }];
  });
}
