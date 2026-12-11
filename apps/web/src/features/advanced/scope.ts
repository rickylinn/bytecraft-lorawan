// Shared scope, rights and queries for the M9 pages. Rights only shape the UI
// from the upstream Profile; ChirpStack still decides every request.
import { queryOptions } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { z } from "zod";
import { applicationRights } from "@/features/applications/rights";
import { tenantAccess } from "@/lib/access";
import { api } from "@/lib/api";
import { applicationPath, useMe } from "@/lib/queries";

export function useAppScope() {
  const { tenantId = "", applicationId = "" } = useParams();
  const { data: me } = useMe();
  const rights = applicationRights(me, tenantId, applicationId);
  const access = me ? tenantAccess(me, tenantId) : undefined;
  const href = `/tenants/${tenantId}/applications/${applicationId}`;
  return {
    tenantId,
    applicationId,
    href,
    path: applicationPath(tenantId, applicationId),
    /** Create, edit and member changes: device administration or a write link. */
    canWrite: rights.edit,
    /**
     * Multicast enqueue and flush: pinned ChirpStack allows only global,
     * tenant and device administrators, not application write links.
     */
    canQueue: Boolean(access?.deviceAdmin),
  };
}

export type AppScope = ReturnType<typeof useAppScope>;

export const tenantGatewayHref = (tenantId: string) =>
  `/tenants/${tenantId}/relay-gateways`;
export const relayGatewayPath = (tenantId: string, relayId?: string) =>
  `/api/v1/tenants/${encodeURIComponent(tenantId)}/relay-gateways${relayId ? `/${encodeURIComponent(relayId)}` : ""}`;

/** One page of an M9 list, keyed under the resource path. */
export function listQuery<T extends z.ZodType>(
  path: string,
  schema: T,
  offset: number,
  extra: Record<string, string> = {},
) {
  const params = new URLSearchParams({
    limit: "25",
    offset: String(offset),
    ...extra,
  });
  return queryOptions({
    queryKey: [path, "list", params.toString()],
    queryFn: ({ signal }) =>
      api(`${path}?${params}`, { schema, signal }) as Promise<z.infer<T>>,
    placeholderData: (previous) => previous,
  });
}

export function detailQuery<T extends z.ZodType>(path: string, schema: T) {
  return queryOptions({
    queryKey: [path],
    queryFn: ({ signal }) =>
      api(path, { schema, signal }) as Promise<z.infer<T>>,
  });
}

/** Splits pasted identifiers on whitespace or commas. */
export const identifiers = (value: string) =>
  [
    ...new Set(value.split(/[\s,]+/).map((item) => item.trim().toLowerCase())),
  ].filter(Boolean);
