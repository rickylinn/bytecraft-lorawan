import { applicationPath } from "@/lib/queries";
import type { DashboardSource } from "./layout";

export function dashboardDevicePath(
  tenantId: string,
  source: Pick<DashboardSource, "applicationId" | "devEui">,
) {
  return `${applicationPath(tenantId, source.applicationId)}/devices/${encodeURIComponent(source.devEui)}`;
}
