import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { api } from "@/lib/api";
import { formatTimestamp } from "@/lib/utils";
import { confirmed, useDeviceAction } from "./DeviceAction";
import { DeviceQueuePanel } from "./DeviceQueuePanel";
import { DeviceActivationPanel, DeviceKeysPanel } from "./DeviceSecurity";
import { deviceQuery, useDeviceScope } from "./deviceQueries";
import { DeviceMetrics } from "@/features/monitoring/DeviceMetrics";
import { LiveLog } from "@/features/monitoring/LiveLog";

export function DevicePage() {
  const scope = useDeviceScope();
  return <DeviceDetails key={scope.path} scope={scope} />;
}

function DeviceDetails({
  scope,
}: {
  scope: ReturnType<typeof useDeviceScope>;
}) {
  const query = useQuery(deviceQuery(scope));
  const action = useDeviceAction();
  const cache = useQueryClient();
  const navigate = useNavigate();
  if (query.isPending) return <PageSkeleton />;
  if (query.isError)
    return (
      <QueryFailure error={query.error} onRetry={() => void query.refetch()} />
    );
  const entry = query.data;
  const state = entry.isDisabled ? "Enable device" : "Disable device";

  return (
    <>
      <PageHeader
        title={entry.name}
        description={entry.description || undefined}
        crumbs={[
          { label: "Application", to: scope.applicationHref },
          { label: "Devices", to: scope.listHref },
          { label: entry.name },
        ]}
        actions={
          scope.canWrite && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link to={`${scope.href}/edit`}>Edit device</Link>
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  action.ask({
                    label: state,
                    description: entry.isDisabled
                      ? "Enable ChirpStack processing for this device."
                      : "Disable ChirpStack processing for this device. Its configuration will be retained.",
                    run: async () => {
                      await api(scope.path, {
                        method: "PATCH",
                        body: { ...confirmed, isDisabled: !entry.isDisabled },
                      });
                      await query.refetch();
                      void cache.invalidateQueries({
                        queryKey: ["devices", scope.listPath],
                      });
                    },
                  })
                }
              >
                {state}
              </Button>
              <Button
                variant="destructive"
                onClick={() =>
                  action.ask({
                    label: "Delete device",
                    description:
                      "Delete this device registration, associated credentials and queued downlinks.",
                    confirmText: entry.devEui,
                    run: async () => {
                      await api(scope.path, {
                        method: "DELETE",
                        body: confirmed,
                      });
                      await navigate(scope.listHref);
                      cache.removeQueries({ queryKey: ["device", scope.path] });
                      void cache.invalidateQueries({
                        queryKey: ["devices", scope.listPath],
                      });
                    },
                  })
                }
              >
                Delete device
              </Button>
            </div>
          )
        }
      />
      {action.feedback}
      <Tabs defaultValue="details" className="mt-4">
        <TabsList aria-label="Device management">
          <TabsTrigger value="details">Details</TabsTrigger>
          {entry.supportsOtaa && (
            <TabsTrigger value="keys">OTAA keys</TabsTrigger>
          )}
          <TabsTrigger value="activation">Activation</TabsTrigger>
          <TabsTrigger value="queue">Downlink queue</TabsTrigger>
          <TabsTrigger value="metrics">Metrics</TabsTrigger>
          <TabsTrigger value="events">Events</TabsTrigger>
          <TabsTrigger value="frames">LoRaWAN frames</TabsTrigger>
        </TabsList>
        <TabsContent value="details">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Configuration</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-3 text-sm">
                  {[
                    ["DevEUI", <code>{entry.devEui}</code>],
                    [
                      "JoinEUI",
                      entry.joinEui === "0000000000000000" ? (
                        "None"
                      ) : (
                        <code>{entry.joinEui}</code>
                      ),
                    ],
                    ["Device profile", entry.deviceProfileName],
                    ["Join type", entry.supportsOtaa ? "OTAA" : "ABP"],
                    [
                      "State",
                      <Badge
                        variant={entry.isDisabled ? "secondary" : "outline"}
                      >
                        {entry.isDisabled ? "Disabled" : "Enabled"}
                      </Badge>,
                    ],
                    [
                      "Frame-counter checks",
                      entry.skipFcntCheck ? "Skipped" : "Enabled",
                    ],
                    [
                      "Last seen",
                      entry.lastSeenAt
                        ? formatTimestamp(entry.lastSeenAt).label
                        : "Never seen",
                    ],
                    ["Registered", formatTimestamp(entry.createdAt).label],
                    ["Updated", formatTimestamp(entry.updatedAt).label],
                  ].map(([label, value]) => (
                    <div key={String(label)}>
                      <dt className="font-medium">{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Tags and variables</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div>
                  <h3 className="font-medium">Tags</h3>
                  {Object.keys(entry.tags).length > 0 ? (
                    <dl className="mt-1 space-y-1">
                      {Object.entries(entry.tags).map(([key, value]) => (
                        <div className="flex gap-2 break-all" key={key}>
                          <dt>{key}</dt>
                          <dd className="text-muted-foreground">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="text-muted-foreground">No tags configured.</p>
                  )}
                </div>
                <div>
                  <h3 className="font-medium">Variables</h3>
                  {entry.variableNames.length > 0 ? (
                    <ul className="mt-1 space-y-1">
                      {entry.variableNames.map((name) => (
                        <li key={name}>
                          <code>{name}</code> · Set
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">
                      No variables configured.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
        {entry.supportsOtaa && (
          <TabsContent value="keys">
            <DeviceKeysPanel scope={scope} entry={entry} />
          </TabsContent>
        )}
        <TabsContent value="activation">
          <DeviceActivationPanel scope={scope} entry={entry} />
        </TabsContent>
        <TabsContent value="queue">
          <DeviceQueuePanel scope={scope} />
        </TabsContent>
        <TabsContent value="metrics">
          <DeviceMetrics path={scope.path} />
        </TabsContent>
        {/* Inactive tabs unmount, so a live view runs only while it is shown. */}
        <TabsContent value="events">
          <LiveLog
            path={`${scope.path}/events/stream`}
            title="Device events"
            description="Uplink, join, acknowledgement, status and log events as ChirpStack emits them, starting with its recent history."
            emptyText="Waiting for events from this device."
          />
        </TabsContent>
        <TabsContent value="frames">
          <LiveLog
            path={`${scope.path}/frames/stream`}
            title="LoRaWAN frames"
            description="Uplink and downlink frames for this device, decoded by ChirpStack. Encrypted payloads stay encrypted."
            emptyText="Waiting for frames from this device."
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
