// Device and gateway counts from ChirpStack's own summaries (ADR 063). A
// count that could not be loaded is shown as unknown, never as zero.
import { useQuery } from "@tanstack/react-query";
import type { NetworkSummary as Summary } from "@bytecraft/shared";
import {
  Activity,
  Cpu,
  RadioTower,
  TriangleAlert,
  Wifi,
  type LucideIcon,
} from "lucide-react";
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
import { cn } from "@/lib/utils";

const number = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 0,
});

/** One status slice. `stroke` colors the ring, `dot` the legend marker. */
type Part = { label: string; value: number; stroke: string; dot: string };

const sum = (parts: Part[]) => parts.reduce((total, p) => total + p.value, 0);
/** Share of `part` in `whole`, or null when there is nothing to divide. */
const share = (part: number, whole: number) =>
  whole > 0 ? part / whole : null;

function deviceParts(data: Summary): Part[] {
  return [
    {
      label: "Active",
      value: data.devices.active,
      stroke: "stroke-success",
      dot: "bg-success",
    },
    {
      label: "Inactive",
      value: data.devices.inactive,
      stroke: "stroke-warning",
      dot: "bg-warning",
    },
    {
      label: "Never seen",
      value: data.devices.neverSeen,
      stroke: "stroke-muted-foreground/35",
      dot: "bg-muted-foreground/35",
    },
  ];
}

function gatewayParts(data: Summary): Part[] {
  return [
    {
      label: "Online",
      value: data.gateways.online,
      stroke: "stroke-success",
      dot: "bg-success",
    },
    {
      label: "Offline",
      value: data.gateways.offline,
      stroke: "stroke-destructive",
      dot: "bg-destructive",
    },
    {
      label: "Never seen",
      value: data.gateways.neverSeen,
      stroke: "stroke-muted-foreground/35",
      dot: "bg-muted-foreground/35",
    },
  ];
}

/** A headline figure with its icon and a short supporting line. */
function Kpi({
  icon: Icon,
  label,
  value,
  unit,
  detail,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: string | null;
  unit?: string;
  detail: string | null;
  tone: string;
}) {
  return (
    <div className="flex items-start gap-3 bg-card p-5">
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-lg",
          tone,
        )}
        aria-hidden="true"
      >
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 space-y-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </p>
        {value === null ? (
          <Skeleton className="h-8 w-20" />
        ) : (
          <p className="text-2xl leading-8 font-semibold tracking-tight tabular-nums">
            {value}
            {unit && (
              <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                {unit}
              </span>
            )}
          </p>
        )}
        <p className="truncate text-xs text-muted-foreground">
          {detail ?? " "}
        </p>
      </div>
    </div>
  );
}

/** A status ring with the total in the middle; slices are separated by a gap. */
function Ring({ parts }: { parts: Part[] }) {
  const total = sum(parts);
  const visible = parts.filter((part) => part.value > 0);
  const gap = visible.length > 1 ? 1.2 : 0;
  let offset = 0;
  return (
    <div className="relative size-36 shrink-0">
      <svg
        viewBox="0 0 100 100"
        className="size-full -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth="10"
          className="stroke-muted"
        />
        {visible.map((part) => {
          const length = (part.value / total) * 100;
          const slice = (
            <circle
              key={part.label}
              cx="50"
              cy="50"
              r="42"
              fill="none"
              strokeWidth="10"
              pathLength={100}
              strokeDasharray={`${Math.max(length - gap, 0.4)} ${100}`}
              strokeDashoffset={-offset}
              className={cn(part.stroke, "transition-opacity hover:opacity-80")}
            >
              <title>{`${part.label}: ${number.format(part.value)} (${percent.format(part.value / total)})`}</title>
            </circle>
          );
          offset += length;
          return slice;
        })}
      </svg>
      <p
        className="absolute inset-0 flex flex-col items-center justify-center"
        aria-hidden="true"
      >
        <span className="text-3xl font-semibold tracking-tight tabular-nums">
          {number.format(total)}
        </span>
        <span className="text-xs text-muted-foreground">total</span>
      </p>
    </div>
  );
}

/** Ring plus a legend table that carries the exact numbers. */
function StatusBreakdown({ parts, label }: { parts: Part[]; label: string }) {
  const total = sum(parts);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col">
      <Ring parts={parts} />
      <table className="w-full text-sm">
        <caption className="sr-only">{`${label} by status`}</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Status</th>
            <th scope="col">Count</th>
            <th scope="col">Share</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {parts.map((part) => (
            <tr key={part.label}>
              <th
                scope="row"
                className="py-2 text-left font-normal whitespace-nowrap text-muted-foreground"
              >
                <span className="flex items-center gap-2">
                  <span
                    className={cn("size-2.5 rounded-sm", part.dot)}
                    aria-hidden="true"
                  />
                  {part.label}
                </span>
              </th>
              <td className="py-2 pl-4 text-right font-medium tabular-nums">
                {number.format(part.value)}
              </td>
              <td className="w-14 py-2 pl-3 text-right text-xs text-muted-foreground tabular-nums">
                {total > 0 ? percent.format(part.value / total) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
  const total = rates.reduce((all, rate) => all + rate.count, 0);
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
          <tr
            key={rate.dataRate}
            title={`DR${rate.dataRate}: ${number.format(rate.count)} devices (${percent.format(rate.count / total)})`}
          >
            <th
              scope="row"
              className="w-12 py-1.5 text-left font-mono text-xs font-normal text-muted-foreground"
            >
              DR{rate.dataRate}
            </th>
            <td className="py-1.5">
              <div className="flex items-center gap-3">
                <div className="h-2 flex-1 rounded-full bg-muted">
                  <div
                    className="h-2 rounded-full bg-primary"
                    style={{ width: `${(rate.count / peak) * 100}%` }}
                    aria-hidden="true"
                  />
                </div>
                <span className="w-10 text-right font-medium tabular-nums">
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
  const devices = data ? deviceParts(data) : null;
  const gateways = data ? gatewayParts(data) : null;
  const deviceTotal = devices ? sum(devices) : null;
  const gatewayTotal = gateways ? sum(gateways) : null;
  const activity = data
    ? share(data.devices.active, data.devices.active + data.devices.inactive)
    : null;
  const availability = data
    ? share(data.gateways.online, data.gateways.online + data.gateways.offline)
    : null;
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
      <div aria-busy={summary.isFetching} className="space-y-4">
        <Card className="gap-0 overflow-hidden py-0">
          <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              icon={Cpu}
              label="Devices"
              value={deviceTotal === null ? null : number.format(deviceTotal)}
              unit="devices"
              detail={
                data
                  ? `${number.format(data.devices.neverSeen)} never seen`
                  : null
              }
              tone="bg-primary/10 text-primary-text"
            />
            <Kpi
              icon={Activity}
              label="Device activity"
              value={
                data
                  ? activity === null
                    ? "—"
                    : percent.format(activity)
                  : null
              }
              detail={
                data
                  ? `${number.format(data.devices.active)} of ${number.format(data.devices.active + data.devices.inactive)} seen devices active`
                  : null
              }
              tone="bg-success/12 text-success-text"
            />
            <Kpi
              icon={RadioTower}
              label="Gateways"
              value={gatewayTotal === null ? null : number.format(gatewayTotal)}
              unit="gateways"
              detail={
                data
                  ? `${number.format(data.gateways.neverSeen)} never seen`
                  : null
              }
              tone="bg-primary/10 text-primary-text"
            />
            <Kpi
              icon={Wifi}
              label="Gateway availability"
              value={
                data
                  ? availability === null
                    ? "—"
                    : percent.format(availability)
                  : null
              }
              detail={
                data
                  ? `${number.format(data.gateways.online)} online, ${number.format(data.gateways.offline)} offline`
                  : null
              }
              tone={
                data && data.gateways.offline > 0
                  ? "bg-destructive/10 text-destructive"
                  : "bg-success/12 text-success-text"
              }
            />
          </div>
        </Card>
        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Device status</CardTitle>
              <CardDescription>
                Active devices sent an uplink within 1.5 times their profile's
                uplink interval.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {devices ? (
                <StatusBreakdown parts={devices} label="Devices" />
              ) : (
                <Skeleton className="h-36" />
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Gateway status</CardTitle>
              <CardDescription>
                Online gateways reported statistics within twice their stats
                interval.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {gateways ? (
                <StatusBreakdown parts={gateways} label="Gateways" />
              ) : (
                <Skeleton className="h-36" />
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
                <Skeleton className="h-36" />
              )}
            </CardContent>
          </Card>
        </div>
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
