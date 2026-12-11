// LoRaWAN relays of one application and the end devices each relays (F16).
// Relays are devices whose profile has relay mode enabled. Forwarding needs
// real relay hardware and is a named untested exception (ADR 068).
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router";
import { deviceList, relayDeviceList, relayList } from "@bytecraft/shared";
import { Pager } from "@/components/data/Pager";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { confirmed, useDeviceAction } from "@/features/devices/DeviceAction";
import { Field } from "@/features/forms/Field";
import { PageHeader } from "@/features/shell/PageHeader";
import { QueryFailure } from "@/features/status/states";
import { api } from "@/lib/api";
import { formatTimestamp } from "@/lib/utils";
import { listQuery, useAppScope } from "./scope";

export function RelaysPage() {
  const scope = useAppScope();
  const [offset, setOffset] = useState(0);
  const relays = useQuery(listQuery(`${scope.path}/relays`, relayList, offset));
  return (
    <>
      <PageHeader
        title="Relays"
        description="Devices whose profile enables relay mode, and the end devices they forward."
        crumbs={[{ label: "Application", to: scope.href }, { label: "Relays" }]}
      />
      {relays.isError ? (
        <QueryFailure
          error={relays.error}
          onRetry={() => void relays.refetch()}
        />
      ) : !relays.data ? (
        <Skeleton className="h-32" />
      ) : relays.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No device in this application uses a relay-enabled device profile.
        </p>
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border">
            <Table label="Relays">
              <TableHeader>
                <TableRow>
                  <TableHead>DevEUI</TableHead>
                  <TableHead>Name</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {relays.data.items.map((relay) => (
                  <TableRow key={relay.devEui}>
                    <TableCell className="font-mono">
                      <Link
                        className="underline-offset-4 hover:underline"
                        to={`${scope.href}/relays/${relay.devEui}`}
                      >
                        {relay.devEui}
                      </Link>
                    </TableCell>
                    <TableCell>{relay.name}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pager
            offset={offset}
            limit={25}
            shown={relays.data.items.length}
            total={relays.data.totalCount}
            fetching={relays.isFetching}
            onPage={setOffset}
            onRefresh={() => void relays.refetch()}
          />
        </>
      )}
    </>
  );
}

export function RelayPage() {
  const scope = useAppScope();
  const { relayDevEui = "" } = useParams();
  const path = `${scope.path}/relays/${encodeURIComponent(relayDevEui)}/devices`;
  const [offset, setOffset] = useState(0);
  const devices = useQuery(listQuery(path, relayDeviceList, offset));
  const candidates = useQuery({
    ...listQuery(`${scope.path}/devices`, deviceList, 0, { limit: "100" }),
    enabled: scope.canWrite,
  });
  const action = useDeviceAction();
  const fieldId = useId();
  const [draft, setDraft] = useState("");

  function add(event: FormEvent) {
    event.preventDefault();
    const value = draft.trim().toLowerCase();
    if (!/^[a-f0-9]{16}$/.test(value)) return;
    action.ask({
      label: "Add relayed device",
      description: (
        <p>
          Let relay <code>{relayDevEui}</code> forward the traffic of device{" "}
          <code>{value}</code>. ChirpStack accepts only devices of this
          application in the same region that are not relays themselves.
        </p>
      ),
      run: async () => {
        await api(path, {
          method: "POST",
          body: { ...confirmed, devEui: value },
        });
        setDraft("");
        void devices.refetch();
      },
    });
  }

  return (
    <>
      <PageHeader
        title={`Relay ${relayDevEui}`}
        crumbs={[
          { label: "Application", to: scope.href },
          { label: "Relays", to: `${scope.href}/relays` },
          { label: relayDevEui },
        ]}
      />
      <Card>
        <CardHeader>
          <CardTitle>Relayed devices</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {action.feedback}
          {scope.canWrite && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={add}>
              <div className="min-w-64 flex-1">
                <Field id={fieldId} label="DevEUI to relay">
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
                  {candidates.data?.items
                    .filter((device) => device.devEui !== relayDevEui)
                    .map((device) => (
                      <option key={device.devEui} value={device.devEui}>
                        {device.name}
                      </option>
                    ))}
                </datalist>
              </div>
              <Button type="submit" disabled={action.busy}>
                Review addition
              </Button>
            </form>
          )}
          {devices.isError ? (
            <QueryFailure
              error={devices.error}
              onRetry={() => void devices.refetch()}
            />
          ) : !devices.data ? (
            <Skeleton className="h-24" />
          ) : devices.data.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              This relay forwards no devices.
            </p>
          ) : (
            <>
              <div className="overflow-hidden rounded-lg border">
                <Table label="Relayed devices">
                  <TableHeader>
                    <TableRow>
                      <TableHead>DevEUI</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Added</TableHead>
                      {scope.canWrite && <TableHead>Actions</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {devices.data.items.map((device) => (
                      <TableRow key={device.devEui}>
                        <TableCell className="font-mono">
                          {device.devEui}
                        </TableCell>
                        <TableCell>{device.name}</TableCell>
                        <TableCell>
                          {device.createdAt
                            ? formatTimestamp(device.createdAt).label
                            : "—"}
                        </TableCell>
                        {scope.canWrite && (
                          <TableCell>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                action.ask({
                                  label: "Remove relayed device",
                                  description: (
                                    <p>
                                      Stop relaying device{" "}
                                      <code>{device.devEui}</code> (
                                      {device.name}).
                                    </p>
                                  ),
                                  run: async () => {
                                    await api(
                                      `${path}/${encodeURIComponent(device.devEui)}`,
                                      { method: "DELETE", body: confirmed },
                                    );
                                    void devices.refetch();
                                  },
                                })
                              }
                            >
                              Remove
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pager
                offset={offset}
                limit={25}
                shown={devices.data.items.length}
                total={devices.data.totalCount}
                fetching={devices.isFetching}
                onPage={setOffset}
                onRefresh={() => void devices.refetch()}
              />
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
