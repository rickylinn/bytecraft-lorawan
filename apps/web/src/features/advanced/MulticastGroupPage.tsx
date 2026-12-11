// One multicast group: settings, confirmed key reveal, member devices and
// gateways, and the multicast downlink queue (ADR 067).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  deviceList,
  gatewayList,
  memberDeviceList,
  memberGatewayList,
  multicastEnqueue,
  multicastEnqueued,
  multicastGroupDetail,
  multicastKeysReveal,
  multicastQueue,
} from "@bytecraft/shared";
import type { MulticastGroupDetail } from "@bytecraft/shared";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { confirmed, useDeviceAction } from "@/features/devices/DeviceAction";
import { Reveal } from "@/features/devices/DeviceSecurity";
import type { Secret } from "@/features/devices/DeviceSecurity";
import { Field } from "@/features/forms/Field";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { api } from "@/lib/api";
import { formatTimestamp } from "@/lib/utils";
import { GROUP_TYPES } from "./MulticastGroupsPage";
import { detailQuery, listQuery, useAppScope } from "./scope";
import type { AppScope } from "./scope";

export function MulticastGroupPage() {
  const scope = useAppScope();
  const { groupId = "" } = useParams();
  const path = `${scope.path}/multicast-groups/${encodeURIComponent(groupId)}`;
  const group = useQuery(detailQuery(path, multicastGroupDetail));
  if (group.isPending) return <PageSkeleton />;
  if (group.isError)
    return (
      <QueryFailure error={group.error} onRetry={() => void group.refetch()} />
    );
  return <Group scope={scope} path={path} group={group.data} />;
}

function Group({
  scope,
  path,
  group,
}: {
  scope: AppScope;
  path: string;
  group: MulticastGroupDetail;
}) {
  const base = `${scope.href}/multicast-groups`;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const action = useDeviceAction();
  const [secrets, setSecrets] = useState<Secret[]>();
  const rows: [string, string][] = [
    ["Group type", GROUP_TYPES[group.groupType] ?? group.groupType],
    ["Region", group.region],
    ["Multicast address", group.mcAddr],
    ["Frame counter", String(group.fCnt)],
    ["Data rate", `DR${group.dr}`],
    ["Frequency", `${group.frequency} Hz`],
    group.groupType === "CLASS_B"
      ? ["Ping-slot periodicity", String(group.classBPingSlotPeriodicity)]
      : [
          "Class C scheduling",
          group.classCSchedulingType === "GPS_TIME"
            ? "GPS time synchronized"
            : "Delay between gateways",
        ],
  ];
  return (
    <>
      <PageHeader
        title={group.name}
        crumbs={[
          { label: "Application", to: scope.href },
          { label: "Multicast groups", to: base },
          { label: group.name },
        ]}
        actions={
          scope.canWrite && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link to={`${base}/${group.id}/edit`}>Edit group</Link>
              </Button>
              <Button
                variant="destructive"
                onClick={() =>
                  action.ask({
                    label: "Delete multicast group",
                    description: (
                      <p>
                        Delete <strong>{group.name}</strong>, its memberships
                        and its queue. Devices keep their own configuration.
                      </p>
                    ),
                    confirmText: group.name,
                    run: async () => {
                      await api(path, { method: "DELETE", body: confirmed });
                      queryClient.removeQueries({ queryKey: [path] });
                      await navigate(base);
                    },
                  })
                }
              >
                Delete group
              </Button>
            </div>
          )
        }
      />
      {action.feedback}
      <Tabs defaultValue="details" className="mt-4">
        <TabsList aria-label="Multicast group">
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="devices">Devices</TabsTrigger>
          <TabsTrigger value="gateways">Gateways</TabsTrigger>
          <TabsTrigger value="queue">Queue</TabsTrigger>
        </TabsList>
        <TabsContent value="details">
          <Card>
            <CardContent className="space-y-4 pt-6">
              <dl className="divide-y">
                {rows.map(([label, value]) => (
                  <div
                    key={label}
                    className="flex justify-between gap-4 py-2 text-sm"
                  >
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm text-muted-foreground">
                The session keys are set and hidden. Anyone holding them can
                create traffic for every member.
              </p>
              <Button
                variant="outline"
                onClick={() =>
                  action.ask({
                    label: "Reveal session keys",
                    description:
                      "Show this group's multicast session keys for 30 seconds. The reveal is logged.",
                    run: async () => {
                      const keys = await api(`${path}/keys/reveal`, {
                        method: "POST",
                        body: confirmed,
                        schema: multicastKeysReveal,
                      });
                      setSecrets([
                        {
                          label: "Multicast network session key (McNwkSKey)",
                          value: keys.mcNwkSKey,
                        },
                        {
                          label:
                            "Multicast application session key (McAppSKey)",
                          value: keys.mcAppSKey,
                        },
                      ]);
                    },
                  })
                }
              >
                Reveal session keys
              </Button>
            </CardContent>
          </Card>
          <Reveal
            title="Multicast session keys"
            secrets={secrets}
            onClose={() => setSecrets(undefined)}
          />
        </TabsContent>
        <TabsContent value="devices">
          <Members scope={scope} path={path} kind="devices" />
        </TabsContent>
        <TabsContent value="gateways">
          <Members scope={scope} path={path} kind="gateways" />
        </TabsContent>
        <TabsContent value="queue">
          <Queue scope={scope} path={path} group={group} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Members({
  scope,
  path,
  kind,
}: {
  scope: AppScope;
  path: string;
  kind: "devices" | "gateways";
}) {
  const devices = kind === "devices";
  const [offset, setOffset] = useState(0);
  const members = useQuery(
    listQuery(
      `${path}/${kind}`,
      devices ? memberDeviceList : memberGatewayList,
      offset,
    ),
  );
  // Candidates for the picker: this application's devices or the tenant's
  // gateways, as the user may see them.
  const candidates = useQuery({
    ...listQuery(
      devices
        ? `${scope.path}/devices`
        : `/api/v1/tenants/${encodeURIComponent(scope.tenantId)}/gateways`,
      devices ? deviceList : gatewayList,
      0,
      { limit: "100" },
    ),
    enabled: scope.canWrite,
  });
  const action = useDeviceAction();
  const fieldId = useId();
  const [draft, setDraft] = useState("");
  const noun = devices ? "device" : "gateway";
  const label = devices ? "DevEUI" : "Gateway ID";
  const items = members.data?.items ?? [];
  const options = (candidates.data?.items ?? []) as {
    devEui?: string;
    gatewayId?: string;
    name: string;
  }[];

  function add(event: FormEvent) {
    event.preventDefault();
    const value = draft.trim().toLowerCase();
    if (!/^[a-f0-9]{16}$/.test(value)) return;
    const name = options.find(
      (option) => (option.devEui ?? option.gatewayId) === value,
    )?.name;
    action.ask({
      label: `Add ${noun}`,
      description: (
        <p>
          Add {noun} <code>{value}</code>
          {name && <> ({name})</>} to this multicast group. Queued multicast
          downlinks will also reach it.
        </p>
      ),
      run: async () => {
        await api(`${path}/${kind}`, {
          method: "POST",
          body: { ...confirmed, [devices ? "devEui" : "gatewayId"]: value },
        });
        setDraft("");
        void members.refetch();
      },
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{devices ? "Member devices" : "Gateways"}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!devices && (
          <p className="text-sm text-muted-foreground">
            With no gateways listed, ChirpStack picks the smallest set of
            gateways that recently heard the member devices.
          </p>
        )}
        {action.feedback}
        {scope.canWrite && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={add}>
            <div className="min-w-64 flex-1">
              <Field id={fieldId} label={`${label} to add`}>
                <Input
                  id={fieldId}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  list={`${fieldId}-options`}
                  pattern="[a-fA-F0-9]{16}"
                  maxLength={16}
                  className="font-mono"
                  required
                />
              </Field>
              <datalist id={`${fieldId}-options`}>
                {options.map((option) => (
                  <option
                    key={option.devEui ?? option.gatewayId}
                    value={option.devEui ?? option.gatewayId}
                  >
                    {option.name}
                  </option>
                ))}
              </datalist>
            </div>
            <Button type="submit" disabled={action.busy}>
              Review addition
            </Button>
          </form>
        )}
        {members.isError ? (
          <QueryFailure
            error={members.error}
            onRetry={() => void members.refetch()}
          />
        ) : !members.data ? (
          <Skeleton className="h-24" />
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No {noun}s are in this group.
          </p>
        ) : (
          <>
            <div className="overflow-hidden rounded-lg border">
              <Table label={devices ? "Member devices" : "Member gateways"}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{label}</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>{devices ? "Last seen" : "State"}</TableHead>
                    {scope.canWrite && <TableHead>Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const memberId =
                      "devEui" in item ? item.devEui : item.gatewayId;
                    return (
                      <TableRow key={memberId}>
                        <TableCell className="font-mono">{memberId}</TableCell>
                        <TableCell>{item.name}</TableCell>
                        <TableCell>
                          {"devEui" in item
                            ? item.lastSeenAt
                              ? formatTimestamp(item.lastSeenAt).label
                              : "Never"
                            : item.state === "neverSeen"
                              ? "Never seen"
                              : item.state === "online"
                                ? "Online"
                                : "Offline"}
                        </TableCell>
                        {scope.canWrite && (
                          <TableCell>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                action.ask({
                                  label: `Remove ${noun}`,
                                  description: (
                                    <p>
                                      Remove {noun} <code>{memberId}</code> (
                                      {item.name}) from this group.
                                    </p>
                                  ),
                                  run: async () => {
                                    await api(
                                      `${path}/${kind}/${encodeURIComponent(memberId)}`,
                                      { method: "DELETE", body: confirmed },
                                    );
                                    void members.refetch();
                                  },
                                })
                              }
                            >
                              Remove
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <Pager
              offset={offset}
              limit={25}
              shown={items.length}
              total={members.data.totalCount}
              fetching={members.isFetching}
              onPage={setOffset}
              onRefresh={() => void members.refetch()}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Queue({
  scope,
  path,
  group,
}: {
  scope: AppScope;
  path: string;
  group: MulticastGroupDetail;
}) {
  const queuePath = `${path}/queue`;
  const queue = useQuery(detailQuery(queuePath, multicastQueue));
  const action = useDeviceAction();
  const ids = useId();
  const [format, setFormat] = useState("hex");
  const [error, setError] = useState("");
  const [queued, setQueued] = useState<number>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = String(form.get("payload") ?? "");
    const expiry = String(form.get("expiresAt") ?? "");
    const parsed = multicastEnqueue.safeParse({
      ...confirmed,
      fPort: Number(form.get("fPort")),
      expiresAt: expiry ? new Date(expiry).toISOString() : null,
      payload: { format, value },
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((issue) => issue.message).join(" "));
      return;
    }
    setError("");
    action.ask({
      label: "Enqueue multicast downlink",
      description: (
        <>
          <p>
            <strong>{group.name}</strong>, FPort {parsed.data.fPort}.
          </p>
          <p className="max-h-24 overflow-auto break-all font-mono">{value}</p>
          <p>
            ChirpStack schedules this for every gateway serving the group. On a
            connected network it is transmitted to every member device and
            cannot be recalled after transmission.
          </p>
        </>
      ),
      confirmText: group.name,
      run: async () => {
        const result = await api(queuePath, {
          method: "POST",
          body: parsed.data,
          schema: multicastEnqueued,
        });
        setQueued(result.fCnt);
        void queue.refetch();
      },
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Multicast queue</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Items wait here until ChirpStack schedules them for the group’s
          gateways. Queue changes need tenant or device administration.
        </p>
        {action.feedback}
        {queued !== undefined && (
          <p role="status" className="text-sm">
            Multicast downlink queued with frame counter {queued}.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => void queue.refetch()}
            disabled={queue.isFetching}
          >
            Refresh queue
          </Button>
          {scope.canQueue && Boolean(queue.data?.items.length) && (
            <Button
              variant="outline"
              onClick={() =>
                action.ask({
                  label: "Flush multicast queue",
                  description:
                    "Remove every item still waiting in this group's queue.",
                  confirmText: group.name,
                  run: async () => {
                    await api(queuePath, {
                      method: "DELETE",
                      body: confirmed,
                    });
                    setQueued(undefined);
                    void queue.refetch();
                  },
                })
              }
            >
              Flush queue
            </Button>
          )}
        </div>
        {scope.canQueue && (
          <form
            className="max-w-lg space-y-3 rounded-lg border p-4"
            onSubmit={submit}
            autoComplete="off"
          >
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Field id={`${ids}-port`} label="FPort" required>
              <Input
                id={`${ids}-port`}
                name="fPort"
                type="number"
                min={1}
                max={255}
                defaultValue={1}
                required
              />
            </Field>
            <Field id={`${ids}-format`} label="Payload format">
              <NativeSelect
                id={`${ids}-format`}
                value={format}
                onChange={(event) => setFormat(event.target.value)}
              >
                <option value="hex">Hex</option>
                <option value="base64">Base64</option>
              </NativeSelect>
            </Field>
            <Field id={`${ids}-payload`} label="Payload" required>
              <Textarea
                id={`${ids}-payload`}
                name="payload"
                className="font-mono"
                spellCheck={false}
                maxLength={format === "hex" ? 510 : 340}
                required
              />
            </Field>
            <Field id={`${ids}-expiry`} label="Expires at (local time)">
              <Input
                id={`${ids}-expiry`}
                name="expiresAt"
                type="datetime-local"
              />
            </Field>
            <Button type="submit" disabled={action.busy}>
              Review multicast downlink
            </Button>
          </form>
        )}
        {queue.isPending ? (
          <Skeleton className="h-24" />
        ) : queue.isError ? (
          <QueryFailure
            error={queue.error}
            onRetry={() => void queue.refetch()}
          />
        ) : queue.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            The multicast queue is empty.
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border">
            <Table label="Multicast queue">
              <TableHeader>
                <TableRow>
                  <TableHead>Frame counter</TableHead>
                  <TableHead>FPort</TableHead>
                  <TableHead>Payload (Base64)</TableHead>
                  <TableHead>Expires</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {queue.data.items.map((item, index) => (
                  <TableRow key={`${item.fCnt}-${index}`}>
                    <TableCell>{item.fCnt}</TableCell>
                    <TableCell>{item.fPort}</TableCell>
                    <TableCell className="break-all font-mono">
                      {item.data}
                    </TableCell>
                    <TableCell>
                      {item.expiresAt
                        ? formatTimestamp(item.expiresAt).label
                        : "No expiration"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
