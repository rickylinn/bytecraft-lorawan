import { queryOptions } from "@tanstack/react-query";
import { useParams } from "react-router";
import { deviceDetail, deviceList } from "@bytecraft/shared";
import { api } from "@/lib/api";
import { applicationPath, useMe } from "@/lib/queries";
import { applicationRights } from "@/features/applications/rights";

export function useDeviceScope() {
  const { tenantId = "", applicationId = "", devEui: eui } = useParams();
  const { data: me, isPending } = useMe();
  const applicationHref = `/tenants/${tenantId}/applications/${applicationId}`;
  const listHref = `${applicationHref}/devices`;
  const listPath = `${applicationPath(tenantId, applicationId)}/devices`;
  return {
    tenantId,
    applicationId,
    eui,
    applicationHref,
    listHref,
    listPath,
    href: `${listHref}/${eui ?? ""}`,
    path: `${listPath}/${encodeURIComponent(eui ?? "")}`,
    canWrite: applicationRights(me, tenantId, applicationId).edit,
    roleLoading: isPending,
  };
}

export type DeviceScope = ReturnType<typeof useDeviceScope>;

export function deviceListQuery(path: string, query: URLSearchParams) {
  return queryOptions({
    queryKey: ["devices", path, query.toString()],
    queryFn: ({ signal }) =>
      api(`${path}?${query}`, { schema: deviceList, signal }),
  });
}

export function deviceQuery(scope: DeviceScope) {
  return queryOptions({
    queryKey: ["device", scope.path],
    queryFn: ({ signal }) => api(scope.path, { schema: deviceDetail, signal }),
    enabled: Boolean(scope.eui),
  });
}
