import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import {
  deviceEnqueue,
  deviceEnqueued,
  deviceNextDownlinkCounter,
  deviceQueue,
} from "@bytecraft/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/features/forms/Field";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { api } from "@/lib/api";
import { formatTimestamp } from "@/lib/utils";
import { confirmed, useDeviceAction } from "./DeviceAction";
import type { DeviceScope } from "./deviceQueries";

export function DeviceQueuePanel({ scope }: { scope: DeviceScope }) {
  const path = `${scope.path}/queue`;
  const queue = useQuery({
    queryKey: ["device", scope.path, "queue"],
    queryFn: ({ signal }) => api(path, { schema: deviceQueue, signal }),
  });
  const action = useDeviceAction();
  const [enqueued, setEnqueued] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [format, setFormat] = useState("hex");
  const [counter, setCounter] = useState<number>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = String(form.get("payload") ?? "");
    const expiry = String(form.get("expiresAt") ?? "");
    const frameCounter = String(form.get("encryptedFrameCounter") ?? "");
    let payload: unknown = value;
    try {
      if (format === "json") payload = JSON.parse(value) as unknown;
    } catch {
      setError("Enter a valid JSON object.");
      return;
    }
    const parsed = deviceEnqueue.safeParse({
      ...confirmed,
      fPort: Number(form.get("fPort")),
      confirmed: form.has("confirmed"),
      payload: { format, value: payload },
      expiresAt: expiry ? new Date(expiry).toISOString() : null,
      encryptedFrameCounter: frameCounter ? Number(frameCounter) : null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((issue) => issue.message).join(" "));
      return;
    }
    setError("");
    action.ask({
      label: "Enqueue downlink",
      description: (
        <>
          <p>
            Device <code>{scope.eui}</code>, FPort {parsed.data.fPort}.{" "}
            {parsed.data.confirmed
              ? "Confirmation requested."
              : "Unconfirmed downlink."}
          </p>
          <p className="max-h-24 overflow-auto break-all font-mono">
            {value || "Empty payload"}
          </p>
          <p>
            ChirpStack queues this payload for a later transmission opportunity.
          </p>
        </>
      ),
      run: async () => {
        setEnqueued("");
        const item = await api(path, {
          method: "POST",
          schema: deviceEnqueued,
          body: parsed.data,
        });
        setEnqueued(item.id);
        setEditing(false);
        void queue.refetch();
      },
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Downlink queue</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Queued items await scheduling. Pending items are still in ChirpStack’s
          queue and may be waiting for confirmation.
        </p>
        {action.feedback}
        {enqueued && (
          <p role="status" className="text-sm">
            Downlink queued. Queue ID <code>{enqueued}</code>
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
          {scope.canWrite && (
            <Button
              variant="outline"
              onClick={() => {
                setEditing(!editing);
                setError("");
              }}
            >
              {editing ? "Close downlink editor" : "New downlink"}
            </Button>
          )}
          {scope.canWrite && Boolean(queue.data?.totalCount) && (
            <Button
              variant="outline"
              onClick={() =>
                action.ask({
                  label: "Flush queue",
                  description:
                    "Remove all queued and pending downlinks for this device.",
                  confirmText: scope.eui ?? "",
                  run: async () => {
                    await api(path, { method: "DELETE", body: confirmed });
                    setEnqueued("");
                    void queue.refetch();
                  },
                })
              }
            >
              Flush queue
            </Button>
          )}
        </div>
        {editing && (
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
            <Field id="downlink-port" label="FPort" required>
              <Input
                id="downlink-port"
                name="fPort"
                type="number"
                min={1}
                max={255}
                step={1}
                defaultValue={1}
                required
              />
            </Field>
            <Field id="downlink-format" label="Payload format">
              <NativeSelect
                id="downlink-format"
                value={format}
                onChange={(event) => setFormat(event.target.value)}
              >
                <option value="hex">Hex</option>
                <option value="base64">Base64</option>
                <option value="json">JSON object for device codec</option>
              </NativeSelect>
            </Field>
            <Field id="downlink-payload" label="Payload">
              <Textarea
                id="downlink-payload"
                name="payload"
                spellCheck={false}
                maxLength={
                  format === "json" ? 16000 : format === "hex" ? 510 : 340
                }
                className="font-mono"
              />
            </Field>
            <Field id="downlink-expiry" label="Expires at (local time)">
              <Input
                id="downlink-expiry"
                name="expiresAt"
                type="datetime-local"
              />
            </Field>
            {format !== "json" && (
              <div className="space-y-2">
                <Field
                  id="downlink-frame-counter"
                  label="Encrypted payload frame counter"
                  help="Enter this counter only if the payload has already been encrypted."
                >
                  <Input
                    id="downlink-frame-counter"
                    name="encryptedFrameCounter"
                    type="number"
                    min={0}
                    max={4294967295}
                    step={1}
                    aria-describedby="downlink-frame-counter-help"
                  />
                </Field>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      const estimate = await api(`${path}/next-frame-counter`, {
                        schema: deviceNextDownlinkCounter,
                      });
                      setCounter(estimate.fCntDown);
                    })
                  }
                >
                  Check next frame counter
                </Button>
                {counter !== undefined && (
                  <p role="status" className="text-sm">
                    ChirpStack’s current estimate is {counter}. The queue can
                    change before enqueue.
                  </p>
                )}
              </div>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input name="confirmed" type="checkbox" /> Request confirmation
              from the device
            </label>
            <Button type="submit" disabled={action.busy}>
              Review downlink
            </Button>
          </form>
        )}
        {queue.isPending ? (
          <PageSkeleton />
        ) : queue.isError ? (
          <QueryFailure
            error={queue.error}
            onRetry={() => void queue.refetch()}
          />
        ) : queue.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            The downlink queue is empty.
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border">
            <Table label="Downlink queue">
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead>FPort</TableHead>
                  <TableHead>Payload (Base64)</TableHead>
                  <TableHead>Confirmation requested</TableHead>
                  <TableHead>Expires</TableHead>
                  {scope.canWrite && <TableHead>Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {queue.data.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      {item.status === "pending" ? "Pending" : "Queued"}
                    </TableCell>
                    <TableCell>{item.fPort}</TableCell>
                    <TableCell className="max-w-xs break-all font-mono">
                      {item.data || "Empty payload"}
                    </TableCell>
                    <TableCell>{item.confirmed ? "Yes" : "No"}</TableCell>
                    <TableCell>
                      {item.expiresAt
                        ? formatTimestamp(item.expiresAt).label
                        : "No expiration"}
                    </TableCell>
                    {scope.canWrite && (
                      <TableCell>
                        {item.status === "queued" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              action.ask({
                                label: "Remove queued item",
                                description: `Remove queue item ${item.id} from this device.`,
                                run: async () => {
                                  await api(`${path}/${item.id}`, {
                                    method: "DELETE",
                                    body: confirmed,
                                  });
                                  setEnqueued("");
                                  void queue.refetch();
                                },
                              })
                            }
                          >
                            Remove item
                          </Button>
                        )}
                      </TableCell>
                    )}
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
