// Live frames or events from ChirpStack, newest first. Shows connection state
// and why a view ended; items are kept in memory only (ADR 064).
import { STREAM_LIMITS } from "@bytecraft/shared";
import type { LogItem, StreamEndReason } from "@bytecraft/shared";
import {
  Eraser,
  LoaderCircle,
  Play,
  Radio,
  Square,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useLiveLog } from "@/lib/liveLog";
import type { LiveState } from "@/lib/liveLog";
import { formatTimestamp } from "@/lib/utils";

const ENDED: Record<StreamEndReason, string> = {
  expired: "Live views close after 10 minutes; items already shown are kept.",
  "permission-lost":
    "Your access to this resource changed, so the live view was closed.",
  "signed-out": "Your session ended. Sign in again to continue.",
  "upstream-closed": "ChirpStack closed the live view.",
  "upstream-unavailable": "ChirpStack could not be reached.",
  "server-shutdown": "Bytecraft is restarting.",
};

function StatusBadge({ state }: { state: LiveState }) {
  switch (state.status) {
    case "connecting":
      return (
        <Badge variant="outline">
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Connecting
        </Badge>
      );
    case "live":
      return (
        <Badge variant="success">
          <Radio aria-hidden="true" /> Live
        </Badge>
      );
    case "stopped":
      return <Badge variant="muted">Stopped</Badge>;
    default:
      return <Badge variant="outline">Closed</Badge>;
  }
}

/** "Reconnecting in N s" while a reconnect is scheduled. */
function Retry({ at }: { at: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [at]);
  if (at === null) return <>Use Start to try again.</>;
  return <>Reconnecting in {Math.max(0, Math.ceil((at - now) / 1000))} s.</>;
}

function Row({ item }: { item: LogItem }) {
  const time = formatTimestamp(item.time);
  const properties = Object.entries(item.properties).filter(([, value]) =>
    Boolean(value),
  );
  return (
    <li className="border-b last:border-0">
      <details className="group py-2">
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-sm text-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <time
            dateTime={item.time ?? undefined}
            title={time.title}
            className="w-36 shrink-0 font-mono text-xs text-muted-foreground"
          >
            {time.label}
          </time>
          <span className="font-medium">{item.description}</span>
          {properties.map(([key, value]) => (
            <span key={key} className="font-mono text-xs text-muted-foreground">
              {key} {value}
            </span>
          ))}
        </summary>
        {item.truncated ? (
          <p className="mt-2 text-xs text-muted-foreground">
            This item is larger than {STREAM_LIMITS.maxItemBytes / 1024} KiB, so
            Bytecraft did not forward its content.
          </p>
        ) : (
          <pre className="mt-2 max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs">
            {typeof item.body === "string"
              ? item.body
              : JSON.stringify(item.body, null, 2)}
          </pre>
        )}
      </details>
    </li>
  );
}

export function LiveLog({
  path,
  title,
  description,
  emptyText,
}: {
  path: string;
  title: string;
  description: string;
  emptyText: string;
}) {
  const { items, dropped, state, retryAt, start, stop, clear } =
    useLiveLog(path);
  const active = state.status === "live" || state.status === "connecting";
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            {title} <StatusBadge state={state} />
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <div className="flex gap-2">
          {active ? (
            <Button type="button" variant="outline" size="sm" onClick={stop}>
              <Square /> Stop
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={start}>
              <Play /> Start
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clear}
            disabled={!items.length}
          >
            <Eraser /> Clear
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div aria-live="polite" className="space-y-3">
          {state.status === "ended" && (
            <Alert
              variant={
                state.reason === "expired" || state.reason === "upstream-closed"
                  ? "default"
                  : "destructive"
              }
            >
              <TriangleAlert />
              <AlertTitle>{ENDED[state.reason]}</AlertTitle>
              <AlertDescription>
                <Retry at={retryAt} />
              </AlertDescription>
            </Alert>
          )}
          {state.status === "failed" && (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertTitle>The live view could not be opened.</AlertTitle>
              <AlertDescription>
                {state.error.message} <Retry at={retryAt} />
              </AlertDescription>
            </Alert>
          )}
        </div>
        {items.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {active ? emptyText : "Nothing received."}
          </p>
        ) : (
          <>
            <ol aria-label={title}>
              {items.map((item) => (
                <Row key={item.id} item={item} />
              ))}
            </ol>
            <p className="text-xs text-muted-foreground">
              Showing the latest {items.length} of at most{" "}
              {STREAM_LIMITS.clientBuffer}.
              {dropped > 0 &&
                ` ${dropped} older ${dropped === 1 ? "item was" : "items were"} removed from view, so there is a gap before the oldest one shown.`}{" "}
              Nothing is stored after you leave this page.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
