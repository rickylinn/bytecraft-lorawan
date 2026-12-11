// Device link quality and profile measurements, read from ChirpStack only
// (DeviceService GetLinkMetrics / GetMetrics). No values are stored.
import { useQuery } from "@tanstack/react-query";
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
import {
  MetricChart,
  MetricsSkeleton,
  RANGES,
  decimal,
} from "@/features/gateways/GatewayMetrics";
import { RequestFailed } from "@/features/status/states";
import { deviceLinkMetricsQuery, deviceMetricsQuery } from "@/lib/queries";
import type { MetricsRange } from "@/lib/queries";

export function RangePicker({
  range,
  onChange,
}: {
  range: MetricsRange;
  onChange: (range: MetricsRange) => void;
}) {
  return (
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
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}

function Stale({ show }: { show: boolean }) {
  return show ? (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>
        Refreshing failed; showing the last loaded metrics.
      </AlertTitle>
    </Alert>
  ) : null;
}

export function DeviceMetrics({ path }: { path: string }) {
  const [range, setRange] = useState<MetricsRange>("24h");
  const link = useQuery(deviceLinkMetricsQuery(path, range));
  const measured = useQuery(deviceMetricsQuery(path, range));
  const linkData = link.data;
  const data = measured.data;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>Link quality</CardTitle>
            <CardDescription>
              Uplinks received by ChirpStack and their signal at the best
              gateway.
            </CardDescription>
          </div>
          <RangePicker range={range} onChange={setRange} />
        </CardHeader>
        <CardContent className="space-y-3">
          <Stale show={link.isError && Boolean(linkData)} />
          {link.isError && !linkData ? (
            <RequestFailed
              error={link.error}
              onRetry={() => void link.refetch()}
            />
          ) : !linkData ? (
            <MetricsSkeleton />
          ) : (
            <div
              className="grid gap-3 md:grid-cols-2"
              aria-busy={link.isFetching}
            >
              <MetricChart
                metric={linkData.rxPackets}
                title="Received"
                unit="uplinks"
                aggregation={linkData.aggregation}
              />
              <MetricChart
                metric={linkData.errors}
                title="Errors"
                unit="errors"
                aggregation={linkData.aggregation}
              />
              <MetricChart
                metric={linkData.gwRssi}
                title="RSSI"
                unit="dBm"
                combine="max"
                format={decimal}
                aggregation={linkData.aggregation}
              />
              <MetricChart
                metric={linkData.gwSnr}
                title="SNR"
                unit="dB"
                combine="max"
                format={decimal}
                aggregation={linkData.aggregation}
              />
              <MetricChart
                metric={linkData.rxPacketsPerFrequency}
                title="Received by frequency (Hz)"
                unit="uplinks"
                aggregation={linkData.aggregation}
              />
              <MetricChart
                metric={linkData.rxPacketsPerDataRate}
                title="Received by data rate"
                unit="uplinks"
                aggregation={linkData.aggregation}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Measurements</CardTitle>
          <CardDescription>
            Values decoded by the device profile codec, for the measurements the
            profile declares.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Stale show={measured.isError && Boolean(data)} />
          {measured.isError && !data ? (
            <RequestFailed
              error={measured.error}
              onRetry={() => void measured.refetch()}
            />
          ) : !data ? (
            <MetricsSkeleton />
          ) : data.measurements.length === 0 && data.states.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              The device profile declares no measurements. Add them on the
              profile's Measurements tab to chart decoded values here.
            </p>
          ) : (
            <>
              {data.states.length > 0 && (
                <dl className="grid gap-2 sm:grid-cols-2">
                  {data.states.map((state) => (
                    <div key={state.key} className="rounded-lg border p-3">
                      <dt className="text-xs text-muted-foreground">
                        {state.name || state.key}
                      </dt>
                      <dd className="font-medium">
                        {state.value || "Not reported yet"}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              <div
                className="grid gap-3 md:grid-cols-2"
                aria-busy={measured.isFetching}
              >
                {data.measurements.map((measurement) => (
                  <MetricChart
                    key={measurement.key}
                    metric={measurement}
                    title={measurement.name}
                    unit={measurement.kind === "counter" ? "count" : "value"}
                    combine={measurement.kind === "gauge" ? "max" : "sum"}
                    format={decimal}
                    aggregation={data.aggregation}
                  />
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
