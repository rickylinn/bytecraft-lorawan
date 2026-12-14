import { deviceDetail } from "@bytecraft/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { decimal } from "@/features/gateways/GatewayMetrics";
import { ApiError, api } from "@/lib/api";
import { deviceLinkMetricsQuery, deviceMetricsQuery } from "@/lib/queries";
import type { MetricsRange } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { linkFields } from "./layout";
import type { DashboardSource, DashboardWidget } from "./layout";
import { bucketLabel, reportedBuckets } from "./metrics";
import { dashboardDevicePath } from "./dashboardQueries";

function useReading(
  tenantId: string,
  source: DashboardSource,
  range: MetricsRange,
) {
  const path = dashboardDevicePath(tenantId, source);
  const { field } = source;
  const measured = useQuery({
    ...deviceMetricsQuery(path, range),
    enabled: field.kind !== "link",
    placeholderData: () => undefined,
    refetchInterval: 60_000,
  });
  const links = useQuery({
    ...deviceLinkMetricsQuery(path, range),
    enabled: field.kind === "link",
    placeholderData: () => undefined,
    refetchInterval: 60_000,
  });
  const result = field.kind === "link" ? links : measured;
  const details = useQuery({
    queryKey: ["device", path],
    enabled: result.isSuccess,
    queryFn: ({ signal }) => api(path, { schema: deviceDetail, signal }),
    staleTime: 60_000,
  });
  const detailsDenied =
    details.error instanceof ApiError &&
    [403, 404].includes(details.error.status);
  const error = result.error ?? (detailsDenied ? details.error : null);
  const metric =
    field.kind === "link"
      ? links.data?.[field.key]
      : measured.data?.measurements.find(({ key }) => key === field.key);
  const state =
    field.kind === "state"
      ? measured.data?.states.find(({ key }) => key === field.key)
      : undefined;
  return {
    pending: result.isPending,
    error,
    retry: () => {
      void result.refetch();
      if (detailsDenied) void details.refetch();
    },
    device: details.data?.name ?? source.devEui,
    href: path.slice("/api/v1".length),
    fieldName:
      field.kind === "link"
        ? linkFields[field.key]
        : state?.name || metric?.name || field.key,
    bucket: metric
      ? bucketLabel(metric.kind, result.data?.aggregation ?? "")
      : undefined,
    points: metric ? reportedBuckets(metric) : [],
    state: state?.value || undefined,
  };
}

type Reading = ReturnType<typeof useReading>;

const timeLabel = (timestamp: string) => formatTimestamp(timestamp).label;

function ReadingError({ error, retry }: { error: unknown; retry: () => void }) {
  if (error instanceof ApiError && [403, 404].includes(error.status)) {
    return (
      <p className="text-sm text-muted-foreground">
        Device unavailable or access denied.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>
        {error instanceof ApiError && error.code === "OFFLINE"
          ? "Disconnected"
          : "Could not load data."}
      </span>
      <Button size="sm" variant="outline" onClick={retry}>
        Retry
      </Button>
    </div>
  );
}

function ReadingValue({ reading }: { reading: Reading }) {
  const latest = reading.points.filter(({ value }) => value !== null).at(-1);
  return (
    <>
      <span className="font-semibold break-words tabular-nums">
        {reading.state ??
          (latest?.value != null ? decimal.format(latest.value) : "No data")}
      </span>
      {latest && (
        <p className="text-xs text-muted-foreground">
          {reading.bucket} · {timeLabel(latest.timestamp)}
        </p>
      )}
      {reading.state && (
        <p className="text-xs text-muted-foreground">Last reported state</p>
      )}
    </>
  );
}

function Trend({ reading }: { reading: Reading }) {
  const known = reading.points.flatMap(({ value }) =>
    value === null ? [] : [value],
  );
  if (!known.length)
    return <p className="text-sm text-muted-foreground">No data</p>;
  const extent = { min: Math.min(...known), max: Math.max(...known) };
  const width = 320;
  const height = 96;
  const inset = 5;
  const x = (index: number) =>
    inset +
    (index / Math.max(reading.points.length - 1, 1)) * (width - 2 * inset);
  const y = (value: number) =>
    extent.max === extent.min
      ? height / 2
      : inset +
        ((extent.max - value) / (extent.max - extent.min)) *
          (height - 2 * inset);

  let connected = false;
  const line = reading.points
    .map(({ value }, index) => {
      const command = connected ? "L" : "M";
      connected = value !== null;
      return value === null ? "" : `${command} ${x(index)} ${y(value)}`;
    })
    .join(" ");
  return (
    <figure className="space-y-2">
      <figcaption className="flex justify-between gap-2 text-xs text-muted-foreground">
        <span>{reading.bucket}</span>
        <span>
          {decimal.format(extent.min)} to {decimal.format(extent.max)}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-28 w-full rounded-md bg-muted/45 text-primary"
        role="img"
        aria-label={`${reading.fieldName} trend`}
      >
        <path d={line} fill="none" stroke="currentColor" strokeWidth="2" />
        {reading.points.map(
          ({ timestamp, value }, index) =>
            value !== null && (
              <circle
                key={timestamp}
                cx={x(index)}
                cy={y(value)}
                r={2}
                fill="currentColor"
              >
                <title>{`${timeLabel(timestamp)} · ${decimal.format(value)}`}</title>
              </circle>
            ),
        )}
      </svg>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">
          Show reported values
        </summary>
        <dl className="mt-2 max-h-40 space-y-1 overflow-auto">
          {reading.points.map(
            ({ timestamp, value }) =>
              value !== null && (
                <div key={timestamp} className="flex justify-between gap-2">
                  <dt>
                    <time dateTime={timestamp}>{timeLabel(timestamp)}</time>
                  </dt>
                  <dd className="tabular-nums">{decimal.format(value)}</dd>
                </div>
              ),
          )}
        </dl>
      </details>
    </figure>
  );
}

function TableReading({
  tenantId,
  source,
  range,
}: {
  tenantId: string;
  source: DashboardSource;
  range: MetricsRange;
}) {
  const reading = useReading(tenantId, source, range);
  if (reading.pending || reading.error) {
    return (
      <TableRow>
        <TableCell colSpan={3}>
          {reading.error ? (
            <ReadingError error={reading.error} retry={reading.retry} />
          ) : (
            "Loading device data…"
          )}
        </TableCell>
      </TableRow>
    );
  }
  return (
    <TableRow>
      <TableCell>
        <Link className="text-primary hover:underline" to={reading.href}>
          {reading.device}
        </Link>
      </TableCell>
      <TableCell>{reading.fieldName}</TableCell>
      <TableCell>
        <ReadingValue reading={reading} />
      </TableCell>
    </TableRow>
  );
}

function SingleReading({
  tenantId,
  source,
  widget,
}: {
  tenantId: string;
  source: DashboardSource;
  widget: DashboardWidget;
}) {
  const reading = useReading(tenantId, source, widget.range);
  if (reading.error)
    return <ReadingError error={reading.error} retry={reading.retry} />;
  if (reading.pending)
    return (
      <p className="text-sm text-muted-foreground">Loading device data…</p>
    );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
        <Link className="text-primary hover:underline" to={reading.href}>
          {reading.device}
        </Link>
        <span aria-hidden="true">·</span>
        <span>{reading.fieldName}</span>
      </div>
      {widget.kind === "line" ? (
        <Trend reading={reading} />
      ) : (
        <div className="text-2xl text-foreground">
          <ReadingValue reading={reading} />
        </div>
      )}
    </div>
  );
}

export function WidgetContent({
  tenantId,
  widget,
}: {
  tenantId: string;
  widget: DashboardWidget;
}) {
  if (widget.kind !== "table") {
    const source = widget.sources[0];
    return (
      source && (
        <SingleReading tenantId={tenantId} source={source} widget={widget} />
      )
    );
  }
  return (
    <Table label={widget.title}>
      <TableHeader>
        <TableRow>
          <TableHead>Device</TableHead>
          <TableHead>Measurement</TableHead>
          <TableHead>Value</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {widget.sources.map((source) => (
          <TableReading
            key={JSON.stringify(source)}
            tenantId={tenantId}
            range={widget.range}
            source={source}
          />
        ))}
      </TableBody>
    </Table>
  );
}
