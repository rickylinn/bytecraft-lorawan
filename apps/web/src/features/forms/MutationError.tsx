import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ApiError } from "@/lib/api";

/**
 * Failed write. A timeout or lost connection means the outcome is unknown:
 * ChirpStack may have applied it, and ByteCraft never retries writes.
 */
export function mutationMessage(
  error: unknown,
  uncertain = false,
): {
  title: string;
  detail?: string;
} {
  if (error instanceof ApiError) {
    if (
      uncertain ||
      error.code === "UPSTREAM_TIMEOUT" ||
      error.code === "OFFLINE" ||
      error.status === 504
    ) {
      return {
        title: "The outcome is unknown.",
        detail:
          "ChirpStack may or may not have applied the change. Refresh and check before trying again.",
      };
    }
    if (error.status === 403 && error.code === "ACCESS_DENIED") {
      return {
        title: "ChirpStack did not authorize this change for your account.",
      };
    }
    if (error.status >= 400 && error.status < 500) {
      const fields = error.fieldErrors
        ? Object.values(error.fieldErrors).flat()
        : [];
      return fields.length
        ? { title: error.message, detail: fields.join(" ") }
        : { title: error.message };
    }
    if (error.status === 503 || error.code === "UPSTREAM_UNAVAILABLE") {
      return {
        title:
          "ChirpStack is not reachable. Nothing was changed; try again later.",
      };
    }
  }
  return { title: "The change could not be completed." };
}

export function MutationError({
  error,
  uncertain,
}: {
  error: unknown;
  uncertain?: boolean;
}) {
  if (!error) return null;
  const { title, detail } = mutationMessage(error, uncertain);
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>{title}</AlertTitle>
      {detail && <AlertDescription>{detail}</AlertDescription>}
      {error instanceof ApiError && error.requestId && (
        <AlertDescription className="font-mono text-xs">
          Request {error.requestId}
        </AlertDescription>
      )}
    </Alert>
  );
}
