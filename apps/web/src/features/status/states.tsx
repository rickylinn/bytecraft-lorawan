import { CloudOff, Lock, SearchX, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";

function StatusPanel({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <div className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5">
        {icon}
      </div>
      <h1 className="text-lg font-semibold">{title}</h1>
      <div className="text-sm text-muted-foreground">{children}</div>
      {action}
    </div>
  );
}

export function AccessDenied() {
  return (
    <StatusPanel
      icon={<Lock />}
      title="Access denied"
      action={
        <Button asChild variant="outline">
          <Link to="/tenants">Back to your tenants</Link>
        </Button>
      }
    >
      ChirpStack did not authorize your account for this resource. It may not
      exist, or it belongs to a tenant you are not a member of.
    </StatusPanel>
  );
}

export function NotFound() {
  return (
    <StatusPanel
      icon={<SearchX />}
      title="Page not found"
      action={
        <Button asChild variant="outline">
          <Link to="/">Go to start</Link>
        </Button>
      }
    >
      This address does not match a ByteCraft page.
    </StatusPanel>
  );
}

export function RequestFailed({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  const offline =
    error instanceof ApiError &&
    ["OFFLINE", "UPSTREAM_UNAVAILABLE", "UPSTREAM_TIMEOUT"].includes(
      error.code,
    );
  return (
    <StatusPanel
      icon={offline ? <CloudOff /> : <TriangleAlert />}
      title={offline ? "Connection problem" : "Something went wrong"}
      action={
        onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    >
      {offline
        ? "ByteCraft or the ChirpStack server is not reachable right now."
        : "The request could not be completed."}
      {error instanceof ApiError && error.requestId && (
        <p className="mt-2 font-mono text-xs">Request {error.requestId}</p>
      )}
    </StatusPanel>
  );
}

/** Chooses the right state for a failed query: denied, missing or failed. */
export function QueryFailure({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  if (error instanceof ApiError && error.status === 403)
    return <AccessDenied />;
  if (error instanceof ApiError && error.status === 404) return <NotFound />;
  return <RequestFailed error={error} onRetry={onRetry} />;
}

export function PageSkeleton() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-busy="true"
      aria-label="Loading"
    >
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-80" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}
