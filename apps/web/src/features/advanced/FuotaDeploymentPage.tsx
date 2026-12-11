// One FUOTA deployment: settings, image digest, member devices and gateways,
// the job timeline and the confirmed start (ADR 069, ADR 070).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  FUOTA_MEMBER_BATCH,
  fuotaDetail,
  fuotaDeviceList,
  fuotaGatewayList,
  fuotaJobs,
} from "@bytecraft/shared";
import type { FuotaDetail } from "@bytecraft/shared";
import { Pager } from "@/components/data/Pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Field } from "@/features/forms/Field";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { api } from "@/lib/api";
import { formatTimestamp } from "@/lib/utils";
import { deploymentStatus } from "./FuotaDeploymentsPage";
import { STATUS_REQUESTS, formatBytes } from "./FuotaFormPage";
import { GROUP_TYPES } from "./MulticastGroupsPage";
import { detailQuery, identifiers, listQuery, useAppScope } from "./scope";
import type { AppScope } from "./scope";

const when = (value: string | null) =>
  value ? formatTimestamp(value).label : "—";

export function FuotaDeploymentPage() {
  const scope = useAppScope();
  const { deploymentId = "" } = useParams();
  const path = `${scope.path}/fuota-deployments/${encodeURIComponent(deploymentId)}`;
  const entry = useQuery(detailQuery(path, fuotaDetail));
  if (entry.isPending) return <PageSkeleton />;
  if (entry.isError)
    return (
      <QueryFailure error={entry.error} onRetry={() => void entry.refetch()} />
    );
  return <Deployment scope={scope} path={path} entry={entry.data} />;
}

function Deployment({
  scope,
  path,
  entry,
}: {
  scope: AppScope;
  path: string;
  entry: FuotaDetail;
}) {
  const base = `${scope.href}/fuota`;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const action = useDeviceAction();
  const draft = !entry.startedAt;
  const rows: [string, string][] = [
    ["Status", deploymentStatus(entry)],
    ["Image", `${formatBytes(entry.payloadBytes)}`],
    [
      "Group type",
      GROUP_TYPES[entry.multicastGroupType] ?? entry.multicastGroupType,
    ],
    ["Data rate", `DR${entry.multicastDr}`],
    ["Frequency", `${entry.multicastFrequency} Hz`],
    [
      "Multicast timeout",
      entry.calculateMulticastTimeout
        ? "Calculated"
        : String(entry.multicastTimeout),
    ],
    [
      "Fragment size",
      entry.calculateFragmentationFragmentSize
        ? "Calculated"
        : `${entry.fragmentationFragmentSize} B`,
    ],
    ["Redundancy", `${entry.fragmentationRedundancyPercentage}%`],
    ["Unicast retries", String(entry.unicastMaxRetryCount)],
    [
      "Status request",
      STATUS_REQUESTS[entry.requestFragmentationSessionStatus] ??
        entry.requestFragmentationSessionStatus,
    ],
    ["Created", when(entry.createdAt)],
    ["Started", when(entry.startedAt)],
    ["Completed", when(entry.completedAt)],
  ];
  return (
    <>
      <PageHeader
        title={entry.name}
        crumbs={[
          { label: "Application", to: scope.href },
          { label: "Firmware updates", to: base },
          { label: entry.name },
        ]}
        actions={
          scope.canWrite && (
            <div className="flex flex-wrap gap-2">
              {draft && (
                <>
                  <Button asChild variant="outline">
                    <Link to={`${base}/${entry.id}/edit`}>Edit deployment</Link>
                  </Button>
                  <Button
                    onClick={() =>
                      action.ask({
                        label: "Start deployment",
                        description: (
                          <>
                            <p>
                              Start <strong>{entry.name}</strong>. ChirpStack
                              sets up the multicast session on every member
                              device and then sends the{" "}
                              {formatBytes(entry.payloadBytes)} image in
                              fragments.
                            </p>
                            <p>
                              On a connected network this sends real downlinks
                              and changes device firmware. A started deployment
                              cannot be edited or restarted.
                            </p>
                          </>
                        ),
                        confirmText: entry.name,
                        run: async () => {
                          await api(`${path}/start`, {
                            method: "POST",
                            body: confirmed,
                          });
                          await queryClient.invalidateQueries({
                            queryKey: [path],
                          });
                        },
                      })
                    }
                  >
                    Start deployment
                  </Button>
                </>
              )}
              <Button
                variant="destructive"
                onClick={() =>
                  action.ask({
                    label: "Delete deployment",
                    description: (
                      <p>
                        Delete <strong>{entry.name}</strong>, its image, member
                        lists and job history. Devices that already received
                        firmware keep it.
                      </p>
                    ),
                    confirmText: entry.name,
                    run: async () => {
                      await api(path, { method: "DELETE", body: confirmed });
                      queryClient.removeQueries({ queryKey: [path] });
                      await navigate(base);
                    },
                  })
                }
              >
                Delete deployment
              </Button>
            </div>
          )
        }
      />
      {action.feedback}
      <Tabs defaultValue="details" className="mt-4">
        <TabsList aria-label="FUOTA deployment">
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="devices">Devices</TabsTrigger>
          <TabsTrigger value="gateways">Gateways</TabsTrigger>
          <TabsTrigger value="jobs">Jobs</TabsTrigger>
        </TabsList>
        <TabsContent value="details">
          <Card>
            <CardContent className="pt-6">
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
                <div className="flex flex-wrap justify-between gap-4 py-2 text-sm">
                  <dt className="text-muted-foreground">Image SHA-256</dt>
                  <dd className="break-all font-mono">{entry.payloadSha256}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="devices">
          <Members scope={scope} path={path} kind="devices" draft={draft} />
        </TabsContent>
        <TabsContent value="gateways">
          <Members scope={scope} path={path} kind="gateways" draft={draft} />
        </TabsContent>
        <TabsContent value="jobs">
          <Jobs path={path} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Members({
  scope,
  path,
  kind,
  draft,
}: {
  scope: AppScope;
  path: string;
  kind: "devices" | "gateways";
  draft: boolean;
}) {
  const devices = kind === "devices";
  const [offset, setOffset] = useState(0);
  const members = useQuery(
    listQuery(
      `${path}/${kind}`,
      devices ? fuotaDeviceList : fuotaGatewayList,
      offset,
    ),
  );
  const action = useDeviceAction();
  const fieldId = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const noun = devices ? "device" : "gateway";
  const field = devices ? "devEuis" : "gatewayIds";
  const editable = scope.canWrite && draft;

  function add(event: FormEvent) {
    event.preventDefault();
    const values = identifiers(text);
    if (
      values.length === 0 ||
      values.length > FUOTA_MEMBER_BATCH ||
      values.some((value) => !/^[a-f0-9]{16}$/.test(value))
    ) {
      setError(
        `Enter 1 to ${FUOTA_MEMBER_BATCH} identifiers of 16 hexadecimal digits.`,
      );
      return;
    }
    setError("");
    action.ask({
      label: `Add ${values.length} ${noun}${values.length === 1 ? "" : "s"}`,
      description: (
        <>
          <p>
            {devices
              ? "These devices must use the deployment's device profile."
              : "These gateways must belong to this tenant."}
          </p>
          <p className="max-h-32 overflow-auto break-all font-mono">
            {values.join(", ")}
          </p>
        </>
      ),
      run: async () => {
        await api(`${path}/${kind}`, {
          method: "POST",
          body: { ...confirmed, [field]: values },
        });
        setText("");
        void members.refetch();
      },
    });
  }

  const items = members.data?.items ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{devices ? "Devices" : "Gateways"}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!devices && (
          <p className="text-sm text-muted-foreground">
            With no gateways listed, ChirpStack uses the gateways that recently
            heard the member devices.
          </p>
        )}
        {action.feedback}
        {editable && (
          <form className="max-w-lg space-y-2" onSubmit={add}>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Field
              id={fieldId}
              label={devices ? "DevEUIs to add" : "Gateway IDs to add"}
              help="Separate identifiers with spaces, commas or new lines."
            >
              <Textarea
                id={fieldId}
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="font-mono"
                spellCheck={false}
              />
            </Field>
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
            No {noun}s are in this deployment.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border">
              <Table
                label={devices ? "Deployment devices" : "Deployment gateways"}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>{devices ? "DevEUI" : "Gateway ID"}</TableHead>
                    {devices && (
                      <>
                        <TableHead>Multicast setup</TableHead>
                        <TableHead>Fragment session</TableHead>
                        <TableHead>Session started</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Completed</TableHead>
                        <TableHead>Error</TableHead>
                      </>
                    )}
                    {!devices && <TableHead>Added</TableHead>}
                    {editable && <TableHead>Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const memberId =
                      "devEui" in item ? item.devEui : item.gatewayId;
                    return (
                      <TableRow key={memberId}>
                        <TableCell className="font-mono">{memberId}</TableCell>
                        {"devEui" in item ? (
                          <>
                            <TableCell>
                              {when(item.mcGroupSetupCompletedAt)}
                            </TableCell>
                            <TableCell>
                              {when(item.fragSessionSetupCompletedAt)}
                            </TableCell>
                            <TableCell>
                              {when(item.mcSessionCompletedAt)}
                            </TableCell>
                            <TableCell>
                              {when(item.fragStatusCompletedAt)}
                            </TableCell>
                            <TableCell>{when(item.completedAt)}</TableCell>
                            <TableCell className="text-destructive">
                              {item.errorMessage || "—"}
                            </TableCell>
                          </>
                        ) : (
                          <TableCell>{when(item.createdAt)}</TableCell>
                        )}
                        {editable && (
                          <TableCell>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                action.ask({
                                  label: `Remove ${noun}`,
                                  description: (
                                    <p>
                                      Remove {noun} <code>{memberId}</code> from
                                      this deployment.
                                    </p>
                                  ),
                                  run: async () => {
                                    await api(`${path}/${kind}`, {
                                      method: "DELETE",
                                      body: {
                                        ...confirmed,
                                        [field]: [memberId],
                                      },
                                    });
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

const JOB_NAMES: Record<string, string> = {
  CREATE_MC_GROUP: "Create multicast group",
  ADD_DEVS_TO_MC_GROUP: "Add devices to multicast group",
  ADD_GWS_TO_MC_GROUP: "Add gateways to multicast group",
  MC_GROUP_SETUP: "Multicast group setup",
  FRAG_SESSION_SETUP: "Fragmentation session setup",
  MC_SESSION: "Multicast session setup",
  ENQUEUE: "Enqueue fragments",
  FRAG_STATUS: "Fragmentation status",
  COMPLETE: "Complete",
  DELETE_MC_GROUP: "Delete multicast group",
};

function Jobs({ path }: { path: string }) {
  const jobs = useQuery({
    ...detailQuery(`${path}/jobs`, fuotaJobs),
    refetchInterval: 15_000,
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Jobs</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void jobs.refetch()}
          disabled={jobs.isFetching}
        >
          Refresh jobs
        </Button>
        {jobs.isPending ? (
          <Skeleton className="h-24" />
        ) : jobs.isError ? (
          <QueryFailure
            error={jobs.error}
            onRetry={() => void jobs.refetch()}
          />
        ) : jobs.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Jobs appear after the deployment starts.
          </p>
        ) : (
          <ol className="space-y-2">
            {jobs.data.items.map((job, index) => (
              <li
                key={`${job.job}-${index}`}
                className="rounded-lg border p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {JOB_NAMES[job.job] ?? job.job}
                  </span>
                  <Badge
                    variant={
                      job.errorMessage
                        ? "outline"
                        : job.completedAt
                          ? "success"
                          : "muted"
                    }
                  >
                    {job.errorMessage
                      ? "Failed"
                      : job.completedAt
                        ? "Done"
                        : "Waiting"}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  Attempt {job.attemptCount} of {job.maxRetryCount + 1}
                  {!job.completedAt &&
                    job.schedulerRunAfter &&
                    `, next run ${when(job.schedulerRunAfter)}`}
                  {job.completedAt && `, finished ${when(job.completedAt)}`}
                </p>
                {job.warningMessage && (
                  <p className="text-muted-foreground">{job.warningMessage}</p>
                )}
                {job.errorMessage && (
                  <p className="text-destructive">{job.errorMessage}</p>
                )}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
