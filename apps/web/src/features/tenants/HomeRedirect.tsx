import { Navigate } from "react-router";
import { useMe } from "@/lib/queries";

/** Single-tenant users go straight to their tenant; others choose one. */
export function HomeRedirect() {
  const { data: me } = useMe();
  const only =
    me && !me.user.isAdmin && me.tenants.length === 1
      ? me.tenants[0]
      : undefined;
  return (
    <Navigate
      to={
        me?.user.isAdmin
          ? "/dashboard"
          : only
            ? `/tenants/${only.tenantId}`
            : "/tenants"
      }
      replace
    />
  );
}
