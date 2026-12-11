// Relay (mesh) gateways of a tenant (F21). ChirpStack creates them when a
// border gateway reports a relay; ByteCraft can list, rename, retune and
// delete them. Without mesh hardware the list stays empty (ADR 068).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  relayGatewayDetail,
  relayGatewayList,
  relayGatewayPatch,
} from "@bytecraft/shared";
import type { RelayGatewayDetail } from "@bytecraft/shared";
import { Pager } from "@/components/data/Pager";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { confirmed, useDeviceAction } from "@/features/devices/DeviceAction";
import { Field } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { tenantAccess } from "@/lib/access";
import { api } from "@/lib/api";
import { regionsQuery, useMe } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import {
  detailQuery,
  listQuery,
  relayGatewayPath,
  tenantGatewayHref,
} from "./scope";

const STATE: Record<string, string> = {
  online: "Online",
  offline: "Offline",
  neverSeen: "Never seen",
};

/** Update and delete need tenant or gateway administration upstream. */
function useCanManage(tenantId: string) {
  const { data: me } = useMe();
  return Boolean(me && tenantAccess(me, tenantId).gatewayAdmin);
}

export function RelayGatewaysPage() {
  const { tenantId = "" } = useParams();
  const [offset, setOffset] = useState(0);
  const list = useQuery(
    listQuery(relayGatewayPath(tenantId), relayGatewayList, offset),
  );
  const base = tenantGatewayHref(tenantId);
  return (
    <>
      <PageHeader
        title="Relay gateways"
        description="Mesh relay gateways that ChirpStack learned from border gateways of this tenant."
        crumbs={[
          { label: "Tenant", to: `/tenants/${tenantId}` },
          { label: "Relay gateways" },
        ]}
      />
      {list.isError ? (
        <QueryFailure error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <Skeleton className="h-32" />
      ) : list.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No relay gateways have reported through this tenant’s border gateways.
        </p>
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border">
            <Table label="Relay gateways">
              <TableHeader>
                <TableRow>
                  <TableHead>Relay ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Region</TableHead>
                  <TableHead>Last seen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((item) => (
                  <TableRow key={item.relayId}>
                    <TableCell className="font-mono">
                      <Link
                        className="underline-offset-4 hover:underline"
                        to={`${base}/${item.relayId}`}
                      >
                        {item.relayId}
                      </Link>
                    </TableCell>
                    <TableCell>{item.name}</TableCell>
                    <TableCell>{STATE[item.state] ?? item.state}</TableCell>
                    <TableCell>{item.regionConfigId}</TableCell>
                    <TableCell>
                      {item.lastSeenAt
                        ? formatTimestamp(item.lastSeenAt).label
                        : "Never"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pager
            offset={offset}
            limit={25}
            shown={list.data.items.length}
            total={list.data.totalCount}
            fetching={list.isFetching}
            onPage={setOffset}
            onRefresh={() => void list.refetch()}
          />
        </>
      )}
    </>
  );
}

export function RelayGatewayPage() {
  const { tenantId = "", relayId = "" } = useParams();
  const path = relayGatewayPath(tenantId, relayId);
  const entry = useQuery(detailQuery(path, relayGatewayDetail));
  if (entry.isPending) return <PageSkeleton />;
  if (entry.isError)
    return (
      <QueryFailure error={entry.error} onRetry={() => void entry.refetch()} />
    );
  return <RelayGateway path={path} tenantId={tenantId} entry={entry.data} />;
}

function RelayGateway({
  path,
  tenantId,
  entry,
}: {
  path: string;
  tenantId: string;
  entry: RelayGatewayDetail;
}) {
  const canManage = useCanManage(tenantId);
  const base = tenantGatewayHref(tenantId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const regions = useQuery({ ...regionsQuery, enabled: canManage });
  const action = useDeviceAction();
  const ids = useId();
  const [errors, setErrors] = useState<string[]>([]);
  const save = useMutation({
    mutationFn: (body: object) => api(path, { method: "PATCH", body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [path] }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = relayGatewayPatch.safeParse({
      name: String(form.get("name") ?? "").trim(),
      description: String(form.get("description") ?? ""),
      statsInterval: Number(form.get("statsInterval")),
      regionConfigId: String(form.get("regionConfigId") ?? ""),
    });
    if (!parsed.success) {
      setErrors(parsed.error.issues.map((issue) => issue.message));
      return;
    }
    setErrors([]);
    save.mutate(parsed.data);
  }

  return (
    <>
      <PageHeader
        title={entry.name || entry.relayId}
        description={entry.description || undefined}
        crumbs={[
          { label: "Relay gateways", to: base },
          { label: entry.relayId },
        ]}
        actions={
          canManage && (
            <Button
              variant="destructive"
              onClick={() =>
                action.ask({
                  label: "Delete relay gateway",
                  description: (
                    <p>
                      Delete relay gateway <code>{entry.relayId}</code>.
                      ChirpStack adds it again if a border gateway reports it.
                    </p>
                  ),
                  confirmText: entry.relayId,
                  run: async () => {
                    await api(path, { method: "DELETE", body: confirmed });
                    queryClient.removeQueries({ queryKey: [path] });
                    await navigate(base);
                  },
                })
              }
            >
              Delete relay gateway
            </Button>
          )
        }
      />
      {action.feedback}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Status</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-2 text-sm">
              <div>
                <dt className="font-medium">State</dt>
                <dd>
                  {entry.state ? STATE[entry.state] : "Could not be read"}
                </dd>
              </div>
              <div>
                <dt className="font-medium">Last seen</dt>
                <dd>
                  {entry.lastSeenAt
                    ? formatTimestamp(entry.lastSeenAt).label
                    : "Never"}
                </dd>
              </div>
              <div>
                <dt className="font-medium">Created</dt>
                <dd>
                  {entry.createdAt
                    ? formatTimestamp(entry.createdAt).label
                    : "—"}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Settings</CardTitle>
          </CardHeader>
          <CardContent>
            {canManage ? (
              <form className="space-y-3" onSubmit={submit} autoComplete="off">
                {errors.length > 0 && (
                  <ul role="alert" className="text-sm text-destructive">
                    {errors.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                )}
                <MutationError error={save.error} />
                {save.isSuccess && (
                  <p role="status" className="text-sm">
                    Saved.
                  </p>
                )}
                <Field id={`${ids}-name`} label="Name" required>
                  <Input
                    id={`${ids}-name`}
                    name="name"
                    maxLength={100}
                    required
                    defaultValue={entry.name}
                  />
                </Field>
                <Field id={`${ids}-description`} label="Description">
                  <Textarea
                    id={`${ids}-description`}
                    name="description"
                    maxLength={2000}
                    defaultValue={entry.description}
                  />
                </Field>
                <Field
                  id={`${ids}-stats`}
                  label="Expected stats interval (seconds)"
                  required
                >
                  <Input
                    id={`${ids}-stats`}
                    name="statsInterval"
                    type="number"
                    min={1}
                    max={86400}
                    required
                    defaultValue={entry.statsInterval}
                  />
                </Field>
                <Field id={`${ids}-region`} label="Region configuration">
                  <NativeSelect
                    id={`${ids}-region`}
                    name="regionConfigId"
                    defaultValue={entry.regionConfigId}
                  >
                    {!regions.data?.items.some(
                      (region) => region.id === entry.regionConfigId,
                    ) && <option>{entry.regionConfigId}</option>}
                    {regions.data?.items.map((region) => (
                      <option key={region.id} value={region.id}>
                        {region.description || region.id}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Button type="submit" disabled={save.isPending}>
                  Save settings
                </Button>
              </form>
            ) : (
              <dl className="grid gap-2 text-sm">
                <div>
                  <dt className="font-medium">Stats interval</dt>
                  <dd>{entry.statsInterval} s</dd>
                </div>
                <div>
                  <dt className="font-medium">Region configuration</dt>
                  <dd>{entry.regionConfigId}</dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
