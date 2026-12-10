import type { MeResponse } from "@bytecraft/shared";
import { tenantAccess } from "@/lib/access";

export function applicationRights(
  me: MeResponse | undefined,
  tenantId: string,
  id?: string,
) {
  const admin = Boolean(me && tenantAccess(me, tenantId).deviceAdmin);
  const linkedWriter = me?.applications.some(
    (link) => link.applicationId === id && !link.isReadOnly,
  );
  return { create: admin, edit: admin || Boolean(linkedWriter), delete: admin };
}
