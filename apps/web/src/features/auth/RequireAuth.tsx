import { Navigate, Outlet, useLocation } from "react-router";
import { isApiError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { PageSkeleton, RequestFailed } from "@/features/status/states";

/** Renders protected routes only for a live Bytecraft session. */
export function RequireAuth() {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) {
    return (
      <div className="p-8">
        <PageSkeleton />
      </div>
    );
  }
  if (me.isError) {
    if (isApiError(me.error, 401)) {
      const next = `${location.pathname}${location.search}`;
      return (
        <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
      );
    }
    return (
      <div className="p-8">
        <RequestFailed error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  }
  return <Outlet />;
}
