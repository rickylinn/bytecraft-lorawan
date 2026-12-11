// Server-wide overview for global administrators: ChirpStack's own device
// and gateway counts and its version (both IsAdmin upstream).
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/features/shell/PageHeader";
import { AccessDenied } from "@/features/status/states";
import { useMe, versionQuery } from "@/lib/queries";
import { NetworkSummary } from "./NetworkSummary";

export function DashboardPage() {
  const { data: me } = useMe();
  const isAdmin = Boolean(me?.user.isAdmin);
  const version = useQuery({ ...versionQuery, enabled: isAdmin });
  if (!me) return null;
  if (!isAdmin) return <AccessDenied />;
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Network dashboard" }]}
        title="Network dashboard"
        description={
          <>
            Every tenant on this ChirpStack server
            {version.data && (
              <>
                {" "}
                · ChirpStack{" "}
                <span className="font-mono">{version.data.version}</span>
              </>
            )}
            {version.isError && " · ChirpStack version unknown"}
          </>
        }
      />
      <NetworkSummary tenantId={null} />
    </>
  );
}
