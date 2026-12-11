import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { GatewayDetail } from "@bytecraft/shared";
import { Check, Copy, Info, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LiveLog } from "@/features/monitoring/LiveLog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { tenantAccess } from "@/lib/access";
import { api } from "@/lib/api";
import {
  gatewayPath,
  gatewayQuery,
  keys,
  tenantQuery,
  useMe,
} from "@/lib/queries";
import { MutationError } from "@/features/forms/MutationError";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { GatewayCertificateDialog } from "./GatewayCertificate";
import { GatewayDutyCycle, GatewayMetrics } from "./GatewayMetrics";
import { GatewayStateBadge, Timestamp, formatLocation } from "./shared";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(8rem,40%)_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function CopyId({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 gap-1.5 px-2 font-mono text-xs text-muted-foreground"
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {value}
      {copied ? <Check /> : <Copy />}
      <span className="sr-only">{copied ? "Copied" : "Copy gateway ID"}</span>
    </Button>
  );
}

function KeyValues({
  values,
  empty,
}: {
  values: Record<string, string>;
  empty: string;
}) {
  const entries = Object.entries(values).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <dl className="divide-y">
      {entries.map(([key, value]) => (
        <Row key={key} label={key}>
          <span className="font-mono text-xs">{value || "—"}</span>
        </Row>
      ))}
    </dl>
  );
}

function DeleteGateway({
  tenantId,
  gateway,
}: {
  tenantId: string;
  gateway: GatewayDetail;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () =>
      api(gatewayPath(tenantId, gateway.gatewayId), { method: "DELETE" }),
    onSuccess: () => {
      setOpen(false);
      queryClient.removeQueries({
        queryKey: gatewayQuery(tenantId, gateway.gatewayId).queryKey,
      });
      void queryClient.invalidateQueries({ queryKey: keys.gateways(tenantId) });
      void navigate(`/tenants/${tenantId}/gateways`, { replace: true });
    },
  });
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-destructive"
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        <Trash2 /> Delete
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this gateway?"
        description={
          <>
            <p>
              ChirpStack deletes the registration of{" "}
              <strong className="text-foreground">{gateway.name}</strong>. The
              physical gateway is not contacted or changed.
            </p>
            <p>This cannot be undone.</p>
          </>
        }
        confirmText={gateway.gatewayId}
        confirmLabel="Delete gateway"
        pending={remove.isPending}
        error={<MutationError error={remove.error} />}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

export function GatewayPage() {
  const { tenantId = "", gatewayId = "" } = useParams();
  const { data: me } = useMe();
  const tenant = useQuery(tenantQuery(tenantId));
  const gateway = useQuery(gatewayQuery(tenantId, gatewayId));

  if (!me) return null;
  if (gateway.isPending) return <PageSkeleton />;
  if (gateway.isError) {
    return (
      <QueryFailure
        error={gateway.error}
        onRetry={() => void gateway.refetch()}
      />
    );
  }
  const data = gateway.data;
  const access = tenantAccess(me, tenantId);
  const list = `/tenants/${tenantId}/gateways`;

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Tenants", to: "/tenants" },
          { label: tenant.data?.name ?? "Tenant", to: `/tenants/${tenantId}` },
          { label: "Gateways", to: list },
          { label: data.name },
        ]}
        title={data.name}
        description={<CopyId value={data.gatewayId} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <GatewayStateBadge state={data.state} />
            {access.gatewayAdmin && (
              <>
                <Button asChild variant="outline" size="sm">
                  <Link to={`${list}/${data.gatewayId}/edit`}>
                    <Pencil /> Edit
                  </Link>
                </Button>
                {data.certificates && (
                  <GatewayCertificateDialog
                    tenantId={tenantId}
                    gatewayId={data.gatewayId}
                  />
                )}
                <DeleteGateway tenantId={tenantId} gateway={data} />
              </>
            )}
          </div>
        }
      />
      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Gateway</CardTitle>
              <CardDescription>As reported by ChirpStack.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="divide-y">
                <Row label="Status">
                  <GatewayStateBadge state={data.state} />
                </Row>
                <Row label="Last seen">
                  <Timestamp value={data.lastSeenAt} />
                </Row>
                <Row label="Description">{data.description || "—"}</Row>
                <Row label="Location">{formatLocation(data.location)}</Row>
                <Row label="Stats interval">{data.statsInterval} s</Row>
                <Row label="Downlink priority">{data.downlinkPriority}</Row>
                <Row label="Created">
                  <Timestamp value={data.createdAt} />
                </Row>
                <Row label="Updated">
                  <Timestamp value={data.updatedAt} />
                </Row>
              </dl>
            </CardContent>
          </Card>
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Tags</CardTitle>
              </CardHeader>
              <CardContent>
                <KeyValues values={data.tags} empty="No tags." />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Metadata</CardTitle>
                <CardDescription>
                  Reported by the gateway bridge; read-only.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <KeyValues
                  values={data.metadata}
                  empty="The gateway has not reported any metadata."
                />
              </CardContent>
            </Card>
          </div>
        </div>
        {data.state === "neverSeen" && (
          <Alert>
            <Info />
            <AlertTitle>ChirpStack has not heard from this gateway.</AlertTitle>
            <AlertDescription>
              <p>
                Point the gateway's packet forwarder at a ChirpStack Gateway
                Bridge with gateway ID{" "}
                <span className="font-mono">{data.gatewayId}</span>. With the
                bundled deployment, the Semtech UDP packet forwarder uses UDP
                port 1700 on this host when the gateway-udp profile is running.
                The status changes once the first statistics report arrives,
                within the stats interval.
              </p>
            </AlertDescription>
          </Alert>
        )}
        <Tabs defaultValue="metrics">
          <TabsList aria-label="Gateway diagnostics">
            <TabsTrigger value="metrics">Metrics</TabsTrigger>
            <TabsTrigger value="frames">LoRaWAN frames</TabsTrigger>
          </TabsList>
          <TabsContent value="metrics" className="space-y-4">
            <GatewayMetrics tenantId={tenantId} gatewayId={data.gatewayId} />
            <GatewayDutyCycle tenantId={tenantId} gatewayId={data.gatewayId} />
          </TabsContent>
          {/* Inactive tabs unmount, so the live view runs only while shown. */}
          <TabsContent value="frames">
            <LiveLog
              path={`${gatewayPath(tenantId, data.gatewayId)}/frames/stream`}
              title="LoRaWAN frames"
              description="Frames this gateway received or sent, as ChirpStack logs them, starting with its recent history. They can include devices of other tenants that are in radio range."
              emptyText="Waiting for frames from this gateway."
            />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
