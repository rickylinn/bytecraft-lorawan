import {
  authSettings,
  meResponse,
  tenantDetail,
  tenantList,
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
