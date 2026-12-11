// Region configurations enabled on this ChirpStack server, with their
// defaults and uplink channels (InternalService ListRegions/GetRegion; any
// active user). Read-only: regions are set in ChirpStack's configuration.
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { regionQuery, regionsQuery } from "@/lib/queries";

const megahertz = (hz: number) =>
  `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(hz / 1_000_000)} MHz`;

export function RegionsPage() {
  const regions = useQuery(regionsQuery);
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Regions" }]}
        title="Regions"
        description="Region configurations enabled on this ChirpStack server. They are set in ChirpStack's configuration files, not here."
      />
      {regions.isError ? (
        <QueryFailure
          error={regions.error}
          onRetry={() => void regions.refetch()}
        />
      ) : !regions.data ? (
        <Skeleton className="h-32" />
      ) : (
        <Table label="Enabled regions">
          <TableHeader>
            <TableRow>
              <TableHead>Configuration ID</TableHead>
              <TableHead>Region</TableHead>
              <TableHead>Description</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {regions.data.items.map((region) => (
              <TableRow key={region.id}>
                <TableCell>
                  <Link
                    to={`/regions/${encodeURIComponent(region.id)}`}
                    className="font-mono font-medium underline-offset-4 hover:underline"
                  >
                    {region.id}
                  </Link>
                </TableCell>
                <TableCell>{region.region}</TableCell>
                <TableCell>{region.description || "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}

export function RegionPage() {
  const { regionId = "" } = useParams();
  const region = useQuery(regionQuery(regionId));
  if (region.isPending) return <PageSkeleton />;
  if (region.isError)
    return (
      <QueryFailure
        error={region.error}
        onRetry={() => void region.refetch()}
      />
    );
  const data = region.data;
  const rows: [string, string][] = [
    ["Region", data.region],
    ["RX1 delay", `${data.rx1Delay} s`],
    ["RX1 data-rate offset", String(data.rx1DrOffset)],
    ["RX2 data rate", `DR${data.rx2Dr}`],
    ["RX2 frequency", megahertz(data.rx2Frequency)],
    ["Class B ping-slot data rate", `DR${data.classBPingSlotDr}`],
    [
      "Class B ping-slot frequency",
      data.classBPingSlotFrequency
        ? megahertz(data.classBPingSlotFrequency)
        : "Region default (hopping)",
    ],
  ];
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Regions", to: "/regions" }, { label: data.id }]}
        title={data.description || data.id}
        description={`Configuration ${data.id}, as ChirpStack runs it.`}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Defaults</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              {rows.map(([label, value]) => (
                <div
                  key={label}
                  className="flex justify-between gap-4 py-2 text-sm"
                >
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-right font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Uplink channels</CardTitle>
            <CardDescription>
              Enabled channels and the data rates each accepts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.uplinkChannels.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No extra uplink channels are configured.
              </p>
            ) : (
              <Table label="Uplink channels">
                <TableHeader>
                  <TableRow>
                    <TableHead>Frequency</TableHead>
                    <TableHead>Data rates</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.uplinkChannels.map((channel) => (
                    <TableRow key={channel.frequency}>
                      <TableCell className="tabular-nums">
                        {megahertz(channel.frequency)}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {channel.dataRates.map((dr) => `DR${dr}`).join(", ")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
