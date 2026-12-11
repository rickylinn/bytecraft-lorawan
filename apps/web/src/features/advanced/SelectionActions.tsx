// "Add selected devices to…" actions on the device list (F15/F21), as the
// pinned ChirpStack device list offers them. The dialog names the target and
// the selection, so choosing and confirming is one deliberate step.
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { fuotaList, multicastGroupList } from "@bytecraft/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { confirmed } from "@/features/devices/DeviceAction";
import { Field } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { api } from "@/lib/api";
import { listQuery } from "./scope";

type Target = "multicast" | "fuota";

export function SelectionActions({
  applicationPath,
  devEuis,
  onDone,
}: {
  applicationPath: string;
  devEuis: string[];
  onDone: (message: string) => void;
}) {
  const [target, setTarget] = useState<Target>();
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setTarget("multicast")}
      >
        Add to multicast group
      </Button>
      <Button size="sm" variant="outline" onClick={() => setTarget("fuota")}>
        Add to firmware update
      </Button>
      {target && (
        <Picker
          target={target}
          applicationPath={applicationPath}
          devEuis={devEuis}
          onClose={() => setTarget(undefined)}
          onDone={(message) => {
            setTarget(undefined);
            onDone(message);
          }}
        />
      )}
    </>
  );
}

function Picker({
  target,
  applicationPath,
  devEuis,
  onClose,
  onDone,
}: {
  target: Target;
  applicationPath: string;
  devEuis: string[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const multicast = target === "multicast";
  const fieldId = useId();
  const options = useQuery(
    listQuery(
      `${applicationPath}/${multicast ? "multicast-groups" : "fuota-deployments"}`,
      multicast ? multicastGroupList : fuotaList,
      0,
      { limit: "100" },
    ),
  );
  // A started deployment no longer accepts devices.
  const choices = (options.data?.items ?? []).filter(
    (item) => !("startedAt" in item && item.startedAt),
  );
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const name = choices.find((item) => item.id === chosen)?.name;

  const devices = (count: number) => `${count} device${count === 1 ? "" : "s"}`;

  async function add() {
    if (!chosen) return;
    setBusy(true);
    setError(undefined);
    try {
      if (multicast) {
        // ChirpStack adds multicast members one at a time; report each.
        const failed: string[] = [];
        for (const devEui of devEuis) {
          await api(`${applicationPath}/multicast-groups/${chosen}/devices`, {
            method: "POST",
            body: { ...confirmed, devEui },
          }).catch(() => failed.push(devEui));
        }
        onDone(
          failed.length
            ? `Added ${devEuis.length - failed.length} of ${devices(devEuis.length)} to ${name}. Not added: ${failed.join(", ")}.`
            : `Added ${devices(devEuis.length)} to ${name}.`,
        );
      } else {
        await api(`${applicationPath}/fuota-deployments/${chosen}/devices`, {
          method: "POST",
          body: { ...confirmed, devEuis },
        });
        onDone(`Added ${devices(devEuis.length)} to ${name}.`);
      }
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        title={multicast ? "Add to multicast group" : "Add to firmware update"}
        description={`${devEuis.length} selected device${devEuis.length === 1 ? "" : "s"}: ${devEuis.join(", ")}`}
      >
        <div className="space-y-4">
          {multicast ? (
            <p className="text-sm text-muted-foreground">
              Queued multicast downlinks for the group will also reach these
              devices.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Every device must use the deployment’s device profile, or none is
              added.
            </p>
          )}
          <MutationError error={error} />
          <Field
            id={fieldId}
            label={multicast ? "Multicast group" : "Deployment not yet started"}
          >
            <NativeSelect
              id={fieldId}
              value={chosen}
              onChange={(event) => setChosen(event.target.value)}
            >
              <option value="" disabled>
                {options.isPending
                  ? "Loading…"
                  : choices.length
                    ? "Choose one"
                    : "None available"}
              </option>
              {choices.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void add()} disabled={!chosen || busy}>
              Add {devEuis.length} device{devEuis.length === 1 ? "" : "s"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
