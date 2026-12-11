import { useQuery } from "@tanstack/react-query";
import type { GatewayMetricsRange, Metric } from "@bytecraft/shared";
import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { gatewayDutyCycleQuery, gatewayMetricsQuery } from "@/lib/queries";
import { RequestFailed } from "@/features/status/states";

export const RANGES: { value: GatewayMetricsRange; label: string }[] = [
  { value: "24h", label: "24 hours" },
  { value: "31d", label: "31 days" },
  { value: "1y", label: "12 months" },
];

const PER: Record<string, string> = {
  minute: "per minute",
  hour: "per hour",
  day: "per day",
  month: "per month",
};

export const integer = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 0,
});
export const decimal = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});

function periodLabel(value: string, aggregation: string) {
  const date = new Date(value);
  const options: Intl.DateTimeFormatOptions =
    aggregation === "month"
      ? { year: "numeric", month: "short" }
      : aggregation === "day"
        ? { month: "short", day: "numeric" }
        : { hour: "2-digit", minute: "2-digit" };
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

/**
 * One ChirpStack metric as bars (total or maximum across datasets) with the
 * full per-dataset values in a table. Values are shown exactly as reported;
 * negative values (RSSI, SNR) are drawn below a zero line. ChirpStack reports
 * empty periods as 0, so a metric that is 0 throughout is shown as empty.
 */
export function MetricChart({
  metric,
  title,
  unit,
  aggregation,
  combine = "sum",
  format = integer,
}: {
  metric: Metric;
  title: string;
  unit: string;
  aggregation: string;
  combine?: "sum" | "max";
  format?: Intl.NumberFormat;
}) {
  const values = metric.timestamps.map((_, index) => {
    const points = metric.datasets.map((dataset) => dataset.data[index] ?? 0);
    if (!points.length) return 0;
    return combine === "sum"
      ? points.reduce((total, value) => total + value, 0)
      : Math.max(...points);
  });
  const peak = values.length ? Math.max(...values) : 0;
  const low = values.length ? Math.min(...values) : 0;
  const total = values.reduce((sum, value) => sum + value, 0);
  const empty =
    metric.timestamps.length === 0 || values.every((value) => value === 0);
  const width = 300;
  const height = 64;
  const slot = values.length ? width / values.length : width;
  const top = Math.max(0, peak);
  const span = top - Math.min(0, low) || 1;
  const zero = ((top - 0) / span) * height;
  const summary =
    combine === "sum"
      ? `${format.format(total)} ${unit} in total, at most ${format.format(peak)} ${PER[aggregation]}`
      : low < 0
        ? `Between ${format.format(low)} and ${format.format(peak)} ${unit}`
        : `Highest: ${format.format(peak)} ${unit}`;

  return (
    <figure className="space-y-2 rounded-lg border p-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">
          {unit} {PER[aggregation]}
        </span>
      </figcaption>
      {empty ? (
        <p className="py-4 text-center text-xs text-muted-foreground">
          Nothing reported in this period.
        </p>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            className="h-16 w-full text-primary"
            role="img"
            aria-label={`${title}: ${summary}`}
          >
            {values.map((value, index) => {
              const barHeight = (Math.abs(value) / span) * (height - 2);
              return (
                <rect
                  key={metric.timestamps[index]}
                  x={index * slot + slot * 0.1}
                  y={value >= 0 ? zero - barHeight : zero}
                  width={Math.max(1, slot * 0.8)}
                  height={barHeight}
                  rx={1}
                  fill="currentColor"
                  opacity={0.75}
                >
                  <title>
                    {periodLabel(metric.timestamps[index]!, aggregation)}:{" "}
                    {format.format(value)} {unit}
                  </title>
                </rect>
              );
            })}
          </svg>
          <p className="text-xs text-muted-foreground">{summary}</p>
        </>
      )}
      {metric.timestamps.length > 0 && metric.datasets.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            Show values
          </summary>
          <div className="mt-2 max-h-64 overflow-auto">
            <table className="w-full text-left">
              <caption className="sr-only">
                {title}, {unit} {PER[aggregation]}
              </caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="py-1 pr-3 font-medium">
                    Period
                  </th>
                  {metric.datasets.map((dataset) => (
                    <th
                      key={dataset.label}
                      scope="col"
                      className="py-1 pr-3 font-mono font-medium"
                    >
                      {dataset.label || "Value"}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metric.timestamps.map((timestamp, index) => (
                  <tr key={timestamp} className="border-b last:border-0">
                    <th scope="row" className="py-1 pr-3 font-normal">
                      <time dateTime={timestamp}>
                        {periodLabel(timestamp, aggregation)}
                      </time>
                    </th>
                    {metric.datasets.map((dataset) => (
                      <td
                        key={dataset.label}
                        className="py-1 pr-3 tabular-nums"
                      >
                        {format.format(dataset.data[index] ?? 0)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  );
}

export function MetricsSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2" aria-busy="true">
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-32" />
      ))}
    </div>
  );
}

export function GatewayMetrics({
  tenantId,
  gatewayId,
}: {
  tenantId: string;
  gatewayId: string;
}) {
  const [range, setRange] = useState<GatewayMetricsRange>("24h");
  const metrics = useQuery(gatewayMetricsQuery(tenantId, gatewayId, range));
  const data = metrics.data;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle>Traffic</CardTitle>
          <CardDescription>
            Packet counts recorded by ChirpStack from this gateway's reports.
          </CardDescription>
        </div>
        <div
          role="group"
          aria-label="Metrics period"
          className="flex rounded-md border p-0.5"
        >
          {RANGES.map((option) => (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant={range === option.value ? "secondary" : "ghost"}
              aria-pressed={range === option.value}
              className="h-7"
              onClick={() => setRange(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {metrics.isError && data && (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertTitle>
              Refreshing failed; showing the last loaded metrics.
            </AlertTitle>
          </Alert>
        )}
        {metrics.isError && !data ? (
          <RequestFailed
            error={metrics.error}
            onRetry={() => void metrics.refetch()}
          />
        ) : !data ? (
          <MetricsSkeleton />
        ) : (
          <div
            className="grid gap-3 md:grid-cols-2"
            aria-busy={metrics.isFetching}
          >
            <MetricChart
              metric={data.rxPackets}
              title="Received"
              unit="packets"
              aggregation={data.aggregation}
            />
            <MetricChart
              metric={data.txPackets}
              title="Transmitted"
              unit="packets"
              aggregation={data.aggregation}
            />
            <MetricChart
              metric={data.rxPacketsPerFrequency}
              title="Received by frequency (Hz)"
              unit="packets"
              aggregation={data.aggregation}
            />
            <MetricChart
              metric={data.txPacketsPerFrequency}
              title="Transmitted by frequency (Hz)"
              unit="packets"
              aggregation={data.aggregation}
            />
            <MetricChart
              metric={data.rxPacketsPerDataRate}
              title="Received by data rate"
              unit="packets"
              aggregation={data.aggregation}
            />
            <MetricChart
              metric={data.txPacketsPerDataRate}
              title="Transmitted by data rate"
              unit="packets"
              aggregation={data.aggregation}
            />
            <MetricChart
              metric={data.txPacketsPerStatus}
              title="Transmissions by status"
              unit="packets"
              aggregation={data.aggregation}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function GatewayDutyCycle({
  tenantId,
  gatewayId,
}: {
  tenantId: string;
  gatewayId: string;
}) {
  const duty = useQuery(gatewayDutyCycleQuery(tenantId, gatewayId));
  const data = duty.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Duty cycle</CardTitle>
        <CardDescription>
          Transmit load over the last hour, per minute, where the region
          enforces a duty cycle. Datasets are per sub-band.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {duty.isError ? (
          <RequestFailed
            error={duty.error}
            onRetry={() => void duty.refetch()}
          />
        ) : !data ? (
          <Skeleton className="h-32" aria-busy="true" />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            <MetricChart
              metric={data.maxLoadPercentage}
              title="Share of allowed duty cycle used"
              unit="%"
              aggregation="minute"
              combine="max"
              format={decimal}
            />
            <MetricChart
              metric={data.windowPercentage}
              title="Transmit duty cycle"
              unit="%"
              aggregation="minute"
              combine="max"
              format={decimal}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
