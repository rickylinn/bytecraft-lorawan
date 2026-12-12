// Server-wide overview for global administrators: ChirpStack's own device
// and gateway counts, its version (both IsAdmin upstream) and the regions it
// runs.
import { useQuery } from "@tanstack/react-query";
import { Globe2, Server } from "lucide-react";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/features/shell/PageHeader";
import { AccessDenied } from "@/features/status/states";
import { regionsQuery, useMe, versionQuery } from "@/lib/queries";
import { NetworkSummary } from "./NetworkSummary";

function ServerCard({ enabled }: { enabled: boolean }) {
  const version = useQuery({ ...versionQuery, enabled });
  const regions = useQuery({ ...regionsQuery, enabled });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Server className="size-4 text-muted-foreground" aria-hidden="true" />
          Network server
        </CardTitle>
        <CardDescription>
          The ChirpStack server ByteCraft manages.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-6 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="space-y-1.5">
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              ChirpStack version
            </dt>
            <dd>
              {version.data ? (
                <span className="font-mono text-base">
                  {version.data.version}
                </span>
              ) : version.isError ? (
                <span className="text-muted-foreground">Unknown</span>
              ) : (
                <Skeleton className="h-6 w-20" />
              )}
            </dd>
          </div>
          <div className="space-y-1.5">
            <dt className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              <Globe2 className="size-3.5" aria-hidden="true" />
              Enabled regions
            </dt>
            <dd>
              {regions.data ? (
                regions.data.items.length ? (
                  <ul className="flex flex-wrap gap-2">
                    {regions.data.items.map((region) => (
                      <li key={region.id}>
                        <Link
                          to={`/regions/${encodeURIComponent(region.id)}`}
                          className="group inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 hover:bg-muted"
                        >
                          <Badge variant="outline" className="font-mono">
                            {region.id}
                          </Badge>
                          <span className="group-hover:underline">
                            {region.description || region.region}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-muted-foreground">None reported</span>
                )
              ) : regions.isError ? (
                <span className="text-muted-foreground">Unknown</span>
              ) : (
                <Skeleton className="h-8 w-48" />
              )}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  const { data: me } = useMe();
  const isAdmin = Boolean(me?.user.isAdmin);
  if (!me) return null;
  if (!isAdmin) return <AccessDenied />;
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Network dashboard" }]}
        title="Network dashboard"
        description="Live status of every tenant on this ChirpStack server."
      />
      <div className="space-y-4">
        <NetworkSummary tenantId={null} />
        <ServerCard enabled={isAdmin} />
      </div>
    </>
  );
}
