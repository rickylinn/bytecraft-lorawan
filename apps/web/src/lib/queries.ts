import {
  apiKeyList,
  authSettings,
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
