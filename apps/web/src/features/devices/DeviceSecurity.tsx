import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import type { FormEvent } from "react";
import {
  deviceActivationInput,
  deviceActivationReveal,
  deviceActivationState,
  deviceKeysInput,
  deviceKeysPatch,
  deviceKeysReveal,
  deviceKeysState,
  randomDevAddr,
} from "@bytecraft/shared";
import type { DeviceActivationState, DeviceDetail } from "@bytecraft/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SecretField } from "@/components/ui/secret-field";
import { Field } from "@/features/forms/Field";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { api } from "@/lib/api";
import { confirmed, useDeviceAction } from "./DeviceAction";
import type { DeviceScope } from "./deviceQueries";

export type Secret = { label: string; value: string | null };

export function Reveal({
  title,
  secrets,
  onClose,
}: {
  title: string;
  secrets: Secret[] | undefined;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!secrets) return;
    const timer = window.setTimeout(onClose, 30_000);
    return () => window.clearTimeout(timer);
  }, [onClose, secrets]);
  return (
    <Dialog
      open={Boolean(secrets)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        title={title}
        description="Keys are hidden when you close this dialog or after 30 seconds."
      >
        {secrets?.map(({ label, value }) =>
          value === null ? (
            <p key={label} className="text-sm text-muted-foreground">
              {label} is managed outside ChirpStack.
            </p>
          ) : (
            <SecretField key={label} label={label} value={value} />
          ),
        )}
      </DialogContent>
    </Dialog>
  );
}

export function KeyInput({
  label,
  name,
  required,
}: {
  label: string;
  name: string;
  required?: boolean;
}) {
  const id = useId();
  return (
    <Field id={id} label={label} {...(required && { required })}>
      <Input
        id={id}
        name={name}
        type="password"
        autoComplete="off"
        spellCheck={false}
        pattern="[a-fA-F0-9]{32}"
        maxLength={32}
        required={required}
        className="font-mono"
      />
    </Field>
  );
}

export function DeviceKeysPanel({
  scope,
  entry,
}: {
  scope: DeviceScope;
  entry: DeviceDetail;
}) {
  const path = `${scope.path}/keys`;
  const state = useQuery({
    queryKey: ["device", scope.path, "keys"],
    queryFn: ({ signal }) => api(path, { signal, schema: deviceKeysState }),
  });
  const action = useDeviceAction();
  const [display, setDisplay] = useState<Secret[]>();
  const [formOpen, setFormOpen] = useState(false);
  const [validation, setValidation] = useState("");
  const is11 = entry.macVersion === "LORAWAN_1_1_0";
  const primary = is11
    ? "Network root key (NwkKey)"
    : "Application root key (AppKey)";
  if (state.isPending) return <PageSkeleton />;
  if (state.isError)
    return (
      <QueryFailure error={state.error} onRetry={() => void state.refetch()} />
    );
  const configured = state.data.configured;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      ...confirmed,
      nwkKey: form.get("nwkKey") || undefined,
      appKey: form.get("appKey") || undefined,
      genAppKey: form.get("genAppKey") || undefined,
    };
    const parsed = (configured ? deviceKeysPatch : deviceKeysInput).safeParse(
      body,
    );
    if (!parsed.success) {
      setValidation(
        parsed.error.issues.map((issue) => issue.message).join(" "),
      );
      return;
    }
    setValidation("");
    action.ask({
      label: configured ? "Replace keys" : "Save keys",
      description: configured
        ? "Replacing keys can prevent the device from joining until its configuration uses the same keys."
        : "Save the root keys used by this device for OTAA joins.",
      run: async () => {
        await api(path, {
          method: configured ? "PATCH" : "POST",
          body: parsed.data,
        });
        setFormOpen(false);
        void state.refetch();
      },
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>OTAA keys</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">
          {configured ? "Root keys configured." : "No root keys configured."}
        </p>
        {action.feedback}
        <div className="flex flex-wrap gap-2">
          {configured && (
            <Button
              variant="outline"
              onClick={() =>
                action.ask({
                  label: "Reveal OTAA keys",
                  description:
                    "Only reveal the device root keys when you can view them privately.",
                  run: async () => {
                    const keys = await api(`${path}/reveal`, {
                      method: "POST",
                      body: confirmed,
                      schema: deviceKeysReveal,
                    });
                    setDisplay([
                      { label: primary, value: keys.nwkKey },
                      ...(is11
                        ? [
                            {
                              label: "Application root key (AppKey)",
                              value: keys.appKey,
                            },
                          ]
                        : [
                            {
                              label: "Multicast root key (GenAppKey)",
                              value: keys.genAppKey,
                            },
                          ]),
                    ]);
                  },
                })
              }
            >
              Reveal OTAA keys
            </Button>
          )}
          {scope.canWrite && (
            <Button
              variant="outline"
              onClick={() => {
                setValidation("");
                setFormOpen(!formOpen);
              }}
            >
              {formOpen
                ? "Close key editor"
                : configured
                  ? "Edit OTAA keys"
                  : "Configure OTAA keys"}
            </Button>
          )}
          {scope.canWrite && configured && (
            <Button
              variant="outline"
              onClick={() =>
                action.ask({
                  label: "Delete OTAA keys",
                  description:
                    "Deleting the root keys prevents future OTAA joins with these keys.",
                  confirmText: entry.devEui,
                  run: async () => {
                    await api(path, { method: "DELETE", body: confirmed });
                    setFormOpen(false);
                    void state.refetch();
                  },
                })
              }
            >
              Delete OTAA keys
            </Button>
          )}
          {scope.canWrite && configured && (
            <Button
              variant="outline"
              onClick={() =>
                action.ask({
                  label: "Reset device nonces",
                  description:
                    "This clears used join nonces and changes the device's replay protection. Coordinate with the device operator before resetting.",
                  confirmText: entry.devEui,
                  run: () =>
                    api(`${scope.path}/reset-nonces`, {
                      method: "POST",
                      body: confirmed,
                    }),
                })
              }
            >
              Reset device nonces
            </Button>
          )}
        </div>
        {formOpen && (
          <form
            className="max-w-lg space-y-3 rounded-lg border p-4"
            onSubmit={save}
            autoComplete="off"
          >
            {configured && (
              <p className="text-sm text-muted-foreground">
                Leave an input blank to preserve its current key.
              </p>
            )}
            {validation && (
              <p role="alert" className="text-sm text-destructive">
                {validation}
              </p>
            )}
            <KeyInput name="nwkKey" label={primary} required={!configured} />
            {is11 ? (
              <KeyInput
                name="appKey"
                label="Application root key (AppKey)"
                required={!configured}
              />
            ) : (
              <KeyInput
                name="genAppKey"
                label="Multicast root key (GenAppKey)"
              />
            )}
            <Button type="submit" disabled={action.busy}>
              {configured ? "Review key changes" : "Review keys"}
            </Button>
          </form>
        )}
        <Reveal
          title="OTAA device keys"
          secrets={display}
          onClose={() => setDisplay(undefined)}
        />
      </CardContent>
    </Card>
  );
}

export function DeviceActivationPanel({
  scope,
  entry,
}: {
  scope: DeviceScope;
  entry: DeviceDetail;
}) {
  const path = `${scope.path}/activation`;
  const state = useQuery({
    queryKey: ["device", scope.path, "activation"],
    queryFn: ({ signal }) =>
      api(path, { signal, schema: deviceActivationState }),
  });
  const action = useDeviceAction();
  const [display, setDisplay] = useState<Secret[]>();
  const [editing, setEditing] = useState(false);
  if (state.isPending) return <PageSkeleton />;
  if (state.isError)
    return (
      <QueryFailure error={state.error} onRetry={() => void state.refetch()} />
    );
  const activation = state.data.activation;
  const is11 = entry.macVersion === "LORAWAN_1_1_0";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Activation</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {entry.supportsOtaa && (
          <p className="text-sm text-muted-foreground">
            This profile uses OTAA. ChirpStack creates the session after a
            successful join.
          </p>
        )}
        {activation ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-medium">DevAddr</dt>
              <dd className="font-mono">{activation.devAddr}</dd>
            </div>
            <div>
              <dt className="font-medium">Uplink frame counter</dt>
              <dd>{activation.fCntUp}</dd>
            </div>
            <div>
              <dt className="font-medium">
                {is11 ? "Network downlink counter" : "Downlink frame counter"}
              </dt>
              <dd>{activation.nFCntDown}</dd>
            </div>
            {is11 && (
              <div>
                <dt className="font-medium">Application downlink counter</dt>
                <dd>{activation.aFCntDown}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-sm">There is no active session.</p>
        )}
        {action.feedback}
        <div className="flex flex-wrap gap-2">
          {activation && (
            <Button
              variant="outline"
              onClick={() =>
                action.ask({
                  label: "Reveal session keys",
                  description:
                    "Only reveal these session keys when you can view them privately.",
                  run: async () => {
                    const keys = await api(`${path}/reveal`, {
                      method: "POST",
                      body: confirmed,
                      schema: deviceActivationReveal,
                    });
                    setDisplay([
                      {
                        label: "Application session key (AppSKey)",
                        value: keys.appSKey,
                      },
                      {
                        label: is11
                          ? "Network session encryption key (NwkSEncKey)"
                          : "Network session key (NwkSKey)",
                        value: keys.nwkSEncKey,
                      },
                      ...(is11
                        ? [
                            {
                              label:
                                "Serving network session integrity key (SNwkSIntKey)",
                              value: keys.sNwkSIntKey,
                            },
                            {
                              label:
                                "Forwarding network session integrity key (FNwkSIntKey)",
                              value: keys.fNwkSIntKey,
                            },
                          ]
                        : []),
                    ]);
                  },
                })
              }
            >
              Reveal session keys
            </Button>
          )}
          {scope.canWrite && !entry.supportsOtaa && (
            <Button variant="outline" onClick={() => setEditing(!editing)}>
              {editing
                ? "Close activation editor"
                : activation
                  ? "Replace ABP session"
                  : "Configure ABP session"}
            </Button>
          )}
          {scope.canWrite && activation && (
            <Button
              variant="outline"
              onClick={() =>
                action.ask({
                  label: "Deactivate device",
                  description:
                    "This removes the session and flushes the downlink queue. The device needs a new session before normal communication resumes.",
                  confirmText: entry.devEui,
                  run: async () => {
                    await api(path, { method: "DELETE", body: confirmed });
                    setEditing(false);
                    void state.refetch();
                  },
                })
              }
            >
              Deactivate device
            </Button>
          )}
        </div>
        {editing && (
          <ActivationEditor
            scope={scope}
            session={activation}
            is11={is11}
            onSaved={() => {
              setEditing(false);
              void state.refetch();
            }}
          />
        )}
        <Reveal
          title="Device session keys"
          secrets={display}
          onClose={() => setDisplay(undefined)}
        />
      </CardContent>
    </Card>
  );
}

function ActivationEditor({
  scope,
  session,
  is11,
  onSaved,
}: {
  scope: DeviceScope;
  session: DeviceActivationState["activation"];
  is11: boolean;
  onSaved: () => void;
}) {
  const action = useDeviceAction();
  const [address, setAddress] = useState(session?.devAddr ?? "");
  const [validation, setValidation] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const network = data.get("nwkSEncKey");
    const parsed = deviceActivationInput.safeParse({
      ...confirmed,
      devAddr: address,
      appSKey: data.get("appSKey"),
      nwkSEncKey: network,
      sNwkSIntKey: is11 ? data.get("sNwkSIntKey") : network,
      fNwkSIntKey: is11 ? data.get("fNwkSIntKey") : network,
      fCntUp: Number(data.get("fCntUp")),
      nFCntDown: Number(data.get("nFCntDown")),
      aFCntDown: Number(data.get(is11 ? "aFCntDown" : "nFCntDown")),
    });
    if (!parsed.success) {
      setValidation(
        parsed.error.issues.map((issue) => issue.message).join(" "),
      );
      return;
    }
    setValidation("");
    action.ask({
      label: "Activate ABP session",
      description:
        "ChirpStack will apply these keys and counters to the device. An existing session will be replaced, and profile settings may flush the queue.",
      run: async () => {
        await api(`${scope.path}/activation`, {
          method: "POST",
          body: parsed.data,
        });
        onSaved();
      },
    });
  }
  return (
    <form
      className="max-w-lg space-y-3 rounded-lg border p-4"
      onSubmit={submit}
      autoComplete="off"
    >
      {action.feedback}
      {validation && (
        <p role="alert" className="text-sm text-destructive">
          {validation}
        </p>
      )}
      <Field id="abp-addr" label="DevAddr" required>
        <div className="flex gap-2">
          <Input
            id="abp-addr"
            value={address}
            spellCheck={false}
            onChange={(event) => setAddress(event.target.value)}
            required
            maxLength={8}
            pattern="[a-fA-F0-9]{8}"
            className="font-mono"
          />
          <Button
            type="button"
            disabled={action.busy}
            variant="outline"
            onClick={() =>
              void action.run(async () => {
                const value = await api(`${scope.path}/random-dev-addr`, {
                  method: "POST",
                  schema: randomDevAddr,
                });
                setAddress(value.devAddr);
              })
            }
          >
            Generate DevAddr
          </Button>
        </div>
      </Field>
      <KeyInput
        name="appSKey"
        label="Application session key (AppSKey)"
        required
      />
      <KeyInput
        name="nwkSEncKey"
        label={
          is11
            ? "Network session encryption key (NwkSEncKey)"
            : "Network session key (NwkSKey)"
        }
        required
      />
      {is11 && (
        <>
          <KeyInput
            name="sNwkSIntKey"
            label="Serving network session integrity key (SNwkSIntKey)"
            required
          />
          <KeyInput
            name="fNwkSIntKey"
            label="Forwarding network session integrity key (FNwkSIntKey)"
            required
          />
        </>
      )}
      {(
        [
          ["fCntUp", "Uplink frame counter"],
          [
            "nFCntDown",
            is11 ? "Network downlink counter" : "Downlink frame counter",
          ],
          ...(is11
            ? ([["aFCntDown", "Application downlink counter"]] as const)
            : []),
        ] as const
      ).map(([key, label]) => (
        <Field id={`abp-${key}`} label={label} key={key}>
          <Input
            id={`abp-${key}`}
            name={key}
            type="number"
            min={0}
            step={1}
            max={4294967295}
            defaultValue={session?.[key] ?? 0}
            required
          />
        </Field>
      ))}
      <Button type="submit" disabled={action.busy}>
        Review activation
      </Button>
    </form>
  );
}
