import {
  deviceLinkMetrics,
  deviceMetrics,
  networkSummary,
  searchResponse,
  serverVersion,
  adrAlgorithms,
  applicationDetail,
  applicationList,
  applicationUsage,
  integrationDetail,
  integrationList,
  apiKeyList,
  authSettings,
  deviceProfileDetail,
  deviceProfileList,
  profileDeviceDetail,
  profileDeviceList,
  profileVendor,
  profileVendorList,
  regionDetail,
  regionOptions,
  gatewayDetail,
  gatewayDutyCycle,
  gatewayList,
  gatewayMetrics,
  meResponse,
  resourceOptionList,
  tenantDetail,
  tenantList,
  tenantUserDetail,
  tenantUserList,
  userDetail,
  userList,
} from "@bytecraft/shared";
import type { IntegrationKind } from "@bytecraft/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { api, setCsrfToken } from "./api";

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async ({ signal }) => {
    const me = await api("/api/v1/auth/me", { schema: meResponse, signal });
    setCsrfToken(me.session.csrfToken);
    return me;
  },
  staleTime: 30_000,
});

export function useMe() {
  return useQuery(meQuery);
}

export const authSettingsQuery = queryOptions({
  queryKey: ["auth-settings"],
  queryFn: ({ signal }) =>
    api("/api/v1/auth/settings", { schema: authSettings, signal }),
  staleTime: 5 * 60_000,
});

export function tenantsQuery(search: string, offset: number, limit = 25) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (search) params.set("search", search);
  return queryOptions({
    queryKey: ["tenants", { search, offset, limit }],
    queryFn: ({ signal }) =>
      api(`/api/v1/tenants?${params}`, { schema: tenantList, signal }),
    placeholderData: (previous) => previous,
  });
}

export function tenantQuery(tenantId: string) {
  return queryOptions({
    queryKey: ["tenant", tenantId],
    queryFn: ({ signal }) =>
      api(`/api/v1/tenants/${encodeURIComponent(tenantId)}`, {
        schema: tenantDetail,
        signal,
      }),
  });
}

const PAGE = 25;
const enc = encodeURIComponent;
const paged = (offset: number, extra: Record<string, string> = {}) =>
  new URLSearchParams({
    limit: String(PAGE),
    offset: String(offset),
    ...extra,
  });

/** Query keys grouped so a mutation can invalidate a whole family. */
export const keys = {
  tenants: ["tenants"] as const,
  tenant: (id: string) => ["tenant", id] as const,
  tenantUsers: (tenantId: string) => ["tenant-users", tenantId] as const,
  users: ["users"] as const,
  user: (id: string) => ["user", id] as const,
  apiKeys: (scope: string) => ["api-keys", scope] as const,
  gateways: (tenantId: string) => ["gateways", tenantId] as const,
  /** Tenant profiles by tenant ID; global profiles under null. */
  profiles: (owner: string | null) =>
    ["device-profiles", owner ?? "global"] as const,
  catalog: ["profile-catalog"] as const,
  applications: (tenantId: string) => ["applications", tenantId] as const,
  /** Integration settings never hold credentials (ADR 055). */
  integrations: (tenantId: string, applicationId: string) =>
    ["integrations", tenantId, applicationId] as const,
};

export function tenantUsersQuery(tenantId: string, offset: number) {
  return queryOptions({
    queryKey: [...keys.tenantUsers(tenantId), "list", offset],
    queryFn: ({ signal }) =>
      api(`/api/v1/tenants/${enc(tenantId)}/users?${paged(offset)}`, {
        schema: tenantUserList,
        signal,
      }),
    placeholderData: (previous) => previous,
  });
}

export function tenantUserQuery(tenantId: string, userId: string) {
  return queryOptions({
    queryKey: [...keys.tenantUsers(tenantId), "detail", userId],
    queryFn: ({ signal }) =>
      api(`/api/v1/tenants/${enc(tenantId)}/users/${enc(userId)}`, {
        schema: tenantUserDetail,
        signal,
      }),
  });
}

export function usersQuery(offset: number) {
  return queryOptions({
    queryKey: [...keys.users, "list", offset],
    queryFn: ({ signal }) =>
      api(`/api/v1/users?${paged(offset)}`, { schema: userList, signal }),
    placeholderData: (previous) => previous,
  });
}

export function userQuery(userId: string) {
  return queryOptions({
    queryKey: keys.user(userId),
    queryFn: ({ signal }) =>
      api(`/api/v1/users/${enc(userId)}`, { schema: userDetail, signal }),
  });
}

/** "admin" for global keys, otherwise a tenant ID. */
export function apiKeysPath(scope: string) {
  return scope === "admin"
    ? "/api/v1/api-keys"
    : `/api/v1/tenants/${enc(scope)}/api-keys`;
}

export function apiKeysQuery(scope: string, offset: number) {
  return queryOptions({
    queryKey: [...keys.apiKeys(scope), offset],
    queryFn: ({ signal }) =>
      api(`${apiKeysPath(scope)}?${paged(offset)}`, {
        schema: apiKeyList,
        signal,
      }),
    placeholderData: (previous) => previous,
  });
}

/** Names for membership link pickers (first 100 matches). */
export function optionsQuery(
  tenantId: string,
  kind: "applications" | "device-profiles",
  search: string,
) {
  return queryOptions({
    queryKey: ["options", tenantId, kind, search],
    queryFn: ({ signal }) =>
      api(
        `/api/v1/tenants/${enc(tenantId)}/${kind}?${new URLSearchParams({ limit: "100", offset: "0", search })}`,
        { schema: resourceOptionList, signal },
      ),
    placeholderData: (previous) => previous,
    staleTime: 30_000,
  });
}

export type GatewayOrder = "name" | "gatewayId" | "lastSeenAt";

export function gatewaysQuery(
  tenantId: string,
  list: {
    search: string;
    offset: number;
    orderBy: GatewayOrder;
    desc: boolean;
  },
) {
  const params = paged(list.offset, {
    orderBy: list.orderBy,
    desc: String(list.desc),
  });
  if (list.search) params.set("search", list.search);
  return queryOptions({
    queryKey: [...keys.gateways(tenantId), "list", list],
    queryFn: ({ signal }) =>
      api(`/api/v1/tenants/${enc(tenantId)}/gateways?${params}`, {
        schema: gatewayList,
        signal,
      }),
    placeholderData: (previous) => previous,
    // State and last-seen change on their own; keep them reasonably fresh.
    refetchInterval: 60_000,
  });
}

export const gatewayPath = (tenantId: string, gatewayId: string) =>
  `/api/v1/tenants/${enc(tenantId)}/gateways/${enc(gatewayId)}`;

export function gatewayQuery(tenantId: string, gatewayId: string) {
  return queryOptions({
    queryKey: [...keys.gateways(tenantId), "detail", gatewayId],
    queryFn: ({ signal }) =>
      api(gatewayPath(tenantId, gatewayId), { schema: gatewayDetail, signal }),
    refetchInterval: 60_000,
  });
}

export function gatewayMetricsQuery(
  tenantId: string,
  gatewayId: string,
  range: "24h" | "31d" | "1y",
) {
  return queryOptions({
    queryKey: [...keys.gateways(tenantId), "metrics", gatewayId, range],
    queryFn: ({ signal }) =>
      api(`${gatewayPath(tenantId, gatewayId)}/metrics?range=${range}`, {
        schema: gatewayMetrics,
        signal,
      }),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
}

export function gatewayDutyCycleQuery(tenantId: string, gatewayId: string) {
  return queryOptions({
    queryKey: [...keys.gateways(tenantId), "duty-cycle", gatewayId],
    queryFn: ({ signal }) =>
      api(`${gatewayPath(tenantId, gatewayId)}/duty-cycle-metrics`, {
        schema: gatewayDutyCycle,
        signal,
      }),
    staleTime: 60_000,
  });
}

// --- Device profiles (M5) ---------------------------------------------------

/** API path of a tenant profile, or of a global one when owner is null. */
export const profilePath = (owner: string | null, id?: string) =>
  `${owner === null ? "/api/v1/global-device-profiles" : `/api/v1/tenants/${enc(owner)}/device-profiles`}${id ? `/${enc(id)}` : ""}`;

/** UI route of the same profile. */
export const profileRoute = (owner: string | null, id?: string) =>
  `${owner === null ? "/device-profiles/global" : `/tenants/${owner}/device-profiles`}${id ? `/${id}` : ""}`;

export function profilesQuery(
  owner: string | null,
  list: { search: string; offset: number; deviceId?: string | undefined },
) {
  const extra: Record<string, string> = {};
  if (list.search) extra.search = list.search;
  if (list.deviceId) extra.deviceId = list.deviceId;
  return queryOptions({
    queryKey: [...keys.profiles(owner), "list", list],
    queryFn: ({ signal }) =>
      api(`${profilePath(owner)}?${paged(list.offset, extra)}`, {
        schema: deviceProfileList,
        signal,
      }),
    placeholderData: (previous) => previous,
  });
}

export function profileQuery(owner: string | null, id: string) {
  return queryOptions({
    queryKey: [...keys.profiles(owner), "detail", id],
    queryFn: ({ signal }) =>
      api(profilePath(owner, id), { schema: deviceProfileDetail, signal }),
  });
}

export function vendorsQuery(offset: number) {
  return queryOptions({
    queryKey: [...keys.catalog, "vendors", offset],
    queryFn: ({ signal }) =>
      api(`/api/v1/profile-vendors?${paged(offset)}`, {
        schema: profileVendorList,
        signal,
      }),
    placeholderData: (previous) => previous,
  });
}

export function vendorQuery(vendorId: string) {
  return queryOptions({
    queryKey: [...keys.catalog, "vendor", vendorId],
    queryFn: ({ signal }) =>
      api(`/api/v1/profile-vendors/${enc(vendorId)}`, {
        schema: profileVendor,
        signal,
      }),
  });
}

export function catalogDevicesQuery(vendorId: string, offset: number) {
  return queryOptions({
    queryKey: [...keys.catalog, "devices", vendorId, offset],
    queryFn: ({ signal }) =>
      api(`/api/v1/profile-vendors/${enc(vendorId)}/devices?${paged(offset)}`, {
        schema: profileDeviceList,
        signal,
      }),
    placeholderData: (previous) => previous,
  });
}

export function catalogDeviceQuery(vendorId: string, deviceId: string) {
  return queryOptions({
    queryKey: [...keys.catalog, "device", vendorId, deviceId],
    queryFn: ({ signal }) =>
      api(`/api/v1/profile-vendors/${enc(vendorId)}/devices/${enc(deviceId)}`, {
        schema: profileDeviceDetail,
        signal,
      }),
  });
}

export const adrAlgorithmsQuery = queryOptions({
  queryKey: ["metadata", "adr-algorithms"],
  queryFn: ({ signal }) =>
    api("/api/v1/metadata/adr-algorithms", { schema: adrAlgorithms, signal }),
  staleTime: 10 * 60_000,
});

export const regionsQuery = queryOptions({
  queryKey: ["metadata", "regions"],
  queryFn: ({ signal }) =>
    api("/api/v1/metadata/regions", { schema: regionOptions, signal }),
  staleTime: 10 * 60_000,
});

export function regionQuery(id: string) {
  return queryOptions({
    queryKey: ["metadata", "region", id],
    queryFn: ({ signal }) =>
      api(`/api/v1/metadata/regions/${enc(id)}`, {
        schema: regionDetail,
        signal,
      }),
    staleTime: 10 * 60_000,
  });
}

// --- Applications and integrations (M6) -------------------------------------

export const applicationPath = (tenantId: string, id?: string) =>
  `/api/v1/tenants/${enc(tenantId)}/applications${id ? `/${enc(id)}` : ""}`;

export function applicationsQuery(
  tenantId: string,
  list: { search: string; offset: number },
) {
  const extra: Record<string, string> = {};
  if (list.search) extra.search = list.search;
  return queryOptions({
    queryKey: [...keys.applications(tenantId), "list", list],
    queryFn: ({ signal }) =>
      api(`${applicationPath(tenantId)}?${paged(list.offset, extra)}`, {
        schema: applicationList,
        signal,
      }),
    placeholderData: (previous) => previous,
  });
}

export function applicationQuery(tenantId: string, id: string) {
  return queryOptions({
    queryKey: [...keys.applications(tenantId), "detail", id],
    queryFn: ({ signal }) =>
      api(applicationPath(tenantId, id), { schema: applicationDetail, signal }),
  });
}

export function applicationUsageQuery(tenantId: string, id: string) {
  return queryOptions({
    queryKey: [...keys.applications(tenantId), "usage", id],
    queryFn: ({ signal }) =>
      api(`${applicationPath(tenantId, id)}/usage`, {
        schema: applicationUsage,
        signal,
      }),
  });
}

export function integrationsQuery(tenantId: string, id: string) {
  return queryOptions({
    queryKey: [...keys.integrations(tenantId, id), "list"],
    queryFn: ({ signal }) =>
      api(`${applicationPath(tenantId, id)}/integrations`, {
        schema: integrationList,
        signal,
      }),
  });
}

export function integrationQuery(
  tenantId: string,
  id: string,
  kind: IntegrationKind,
) {
  return queryOptions({
    queryKey: [...keys.integrations(tenantId, id), kind],
    queryFn: ({ signal }) =>
      api(`${applicationPath(tenantId, id)}/integrations/${enc(kind)}`, {
        schema: integrationDetail,
        signal,
      }),
  });
}

// --- Monitoring and search (M8) ----------------------------------------------

export type MetricsRange = "24h" | "31d" | "1y";

/** Server-wide (global administrators) or one tenant's counts (ADR 063). */
export function summaryQuery(tenantId: string | null) {
  return queryOptions({
    queryKey: ["summary", tenantId ?? "server"],
    queryFn: ({ signal }) =>
      api(
        tenantId
          ? `/api/v1/tenants/${enc(tenantId)}/dashboard/summary`
          : "/api/v1/dashboard/summary",
        { schema: networkSummary, signal },
      ),
    // Counts change on their own; keep them reasonably fresh.
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

export const versionQuery = queryOptions({
  queryKey: ["server-version"],
  queryFn: ({ signal }) =>
    api("/api/v1/metadata/version", { schema: serverVersion, signal }),
  staleTime: 5 * 60_000,
});

export function searchQuery(q: string) {
  return queryOptions({
    queryKey: ["search", q],
    queryFn: ({ signal }) =>
      api(`/api/v1/search?${new URLSearchParams({ q, limit: "10" })}`, {
        schema: searchResponse,
        signal,
      }),
    enabled: q.trim().length > 0,
    staleTime: 15_000,
    placeholderData: (previous) => previous,
  });
}

export function deviceMetricsQuery(path: string, range: MetricsRange) {
  return queryOptions({
    queryKey: ["device-metrics", path, range],
    queryFn: ({ signal }) =>
      api(`${path}/metrics?range=${range}`, { schema: deviceMetrics, signal }),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
}

export function deviceLinkMetricsQuery(path: string, range: MetricsRange) {
  return queryOptions({
    queryKey: ["device-link-metrics", path, range],
    queryFn: ({ signal }) =>
      api(`${path}/link-metrics?range=${range}`, {
        schema: deviceLinkMetrics,
        signal,
      }),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
}
