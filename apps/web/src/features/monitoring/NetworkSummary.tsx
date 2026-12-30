// Device and gateway counts from ChirpStack's own summaries (ADR 063). A
// count that could not be loaded is shown as unknown, never as zero.
import { useQuery } from "@tanstack/react-query";
import type { NetworkSummary as Summary } from "@bytecraft/shared";
import { TriangleAlert } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RequestFailed } from "@/features/status/states";
import { summaryQuery } from "@/lib/queries";

const number = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 0,
});

type Part = { label: string; value: number; tone: string };

/** A stacked bar with a legend and the exact numbers. */
function Breakdown({ label, parts }: { label: string; parts: Part[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div className="space-y-3">
      <p className="text-3xl font-semibold tabular-nums">
        {number.format(total)}
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          {label}
        </span>
      </p>
      {total > 0 && (
        <div
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
          aria-hidden="true"
        >
          {parts.map((part) =>
            part.value ? (
              <div
                key={part.label}
                className={part.tone}
                style={{ width: `${(part.value / total) * 100}%` }}
              />
            ) : null,
          )}
        </div>
      )}
      <dl className="grid grid-cols-3 gap-2 text-sm">
        {parts.map((part) => (
          <div key={part.label}>
            <dt className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className={`size-2 rounded-full ${part.tone}`}
                aria-hidden="true"
              />
              {part.label}
            </dt>
            <dd className="font-medium tabular-nums">
              {number.format(part.value)}
              {total > 0 && (
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  {percent.format(part.value / total)}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function DataRates({ rates }: { rates: Summary["devices"]["dataRates"] }) {
  if (!rates.length) {
    return (
      <p className="text-sm text-muted-foreground">
        No device has been seen yet, so there is no data-rate distribution.
      </p>
    );
  }
  const peak = Math.max(...rates.map((rate) => rate.count));
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Seen devices by last data rate</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Data rate</th>
          <th scope="col">Devices</th>
        </tr>
      </thead>
      <tbody>
        {rates.map((rate) => (
          <tr key={rate.dataRate}>
            <th
              scope="row"
              className="w-14 py-1 text-left font-mono font-normal"
            >
              DR{rate.dataRate}
            </th>
            <td className="py-1">
              <div className="flex items-center gap-2">
                <div
                  className="h-2 rounded-full bg-(--blue)"
                  style={{ width: `${(rate.count / peak) * 100}%` }}
                  aria-hidden="true"
                />
                <span className="tabular-nums">
                  {number.format(rate.count)}
                </span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function NetworkSummary({ tenantId }: { tenantId: string | null }) {
  const summary = useQuery(summaryQuery(tenantId));
  const data = summary.data;
  if (summary.isError && !data) {
    return (
      <RequestFailed
        error={summary.error}
        onRetry={() => void summary.refetch()}
      />
    );
  }
  return (
    <section aria-label="Network summary" className="space-y-4">
      {summary.isError && data && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>
            Refreshing failed; showing the last loaded counts.
          </AlertTitle>
        </Alert>
      )}
      <div
        className="grid gap-(--gap) xl:grid-cols-3"
        aria-busy={summary.isFetching}
      >
        <Card>
          <CardHeader>
            <CardTitle>Devices</CardTitle>
            <CardDescription>
              Active devices sent an uplink within 1.5 times their profile's
              uplink interval.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data ? (
              <Breakdown
                label="devices"
                parts={[
                  {
                    label: "Active",
                    value: data.devices.active,
                    tone: "bg-success",
                  },
                  {
                    label: "Inactive",
                    value: data.devices.inactive,
                    tone: "bg-warning",
                  },
                  {
                    label: "Never seen",
                    value: data.devices.neverSeen,
                    tone: "bg-muted-foreground/40",
                  },
                ]}
              />
            ) : (
              <Skeleton className="h-24" />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Gateways</CardTitle>
            <CardDescription>
              Online gateways reported statistics within twice their stats
              interval.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data ? (
              <Breakdown
                label="gateways"
                parts={[
                  {
                    label: "Online",
                    value: data.gateways.online,
                    tone: "bg-success",
                  },
                  {
                    label: "Offline",
                    value: data.gateways.offline,
                    tone: "bg-destructive",
                  },
                  {
                    label: "Never seen",
                    value: data.gateways.neverSeen,
                    tone: "bg-muted-foreground/40",
                  },
                ]}
              />
            ) : (
              <Skeleton className="h-24" />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Device data rates</CardTitle>
            <CardDescription>
              Last uplink data rate of each device that has been seen.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data ? (
              <DataRates rates={data.devices.dataRates} />
            ) : (
              <Skeleton className="h-24" />
            )}
          </CardContent>
        </Card>
      </div>
      {tenantId && (
        <p className="text-xs text-muted-foreground">
          Counts cover every application in this tenant, including ones you may
          not be able to open.
        </p>
      )}
    </section>
  );
}
