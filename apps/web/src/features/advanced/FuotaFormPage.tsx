// Create or edit a FUOTA deployment (F21). The firmware image is read from a
// local file into memory, sent once as Base64 and never cached or shown;
// reads return only its size and SHA-256 digest (ADR 069).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import {
  FUOTA_MAX_PAYLOAD_BYTES,
  createdResponse,
  fragmentationStatusRequests,
  fuotaDetail,
  fuotaInput,
  fuotaPatch,
  multicastGroupTypes,
  multicastSchedulingTypes,
} from "@bytecraft/shared";
import type { FuotaDetail } from "@bytecraft/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Field } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { PageHeader } from "@/features/shell/PageHeader";
import {
  AccessDenied,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";
import { api } from "@/lib/api";
import { profilesQuery } from "@/lib/queries";
import { GROUP_TYPES } from "./MulticastGroupsPage";
import { detailQuery, useAppScope } from "./scope";
import type { AppScope } from "./scope";

export const STATUS_REQUESTS: Record<string, string> = {
  NO_REQUEST: "Do not request fragmentation status",
  AFTER_FRAGMENT_ENQUEUE: "Request after the last fragment is queued",
  AFTER_SESSION_TIMEOUT: "Request after the session timeout",
};

export const formatBytes = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(1)} KiB`
      : `${(bytes / 1024 / 1024).toFixed(2)} MiB`;

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

export function FuotaFormPage() {
  const scope = useAppScope();
  const { deploymentId } = useParams();
  const existing = useQuery({
    ...detailQuery(
      `${scope.path}/fuota-deployments/${deploymentId ?? ""}`,
      fuotaDetail,
    ),
    enabled: Boolean(deploymentId),
  });
  if (!scope.canWrite) return <AccessDenied />;
  if (deploymentId && existing.isPending) return <PageSkeleton />;
  if (deploymentId && existing.isError)
    return (
      <QueryFailure
        error={existing.error}
        onRetry={() => void existing.refetch()}
      />
    );
  if (existing.data?.startedAt)
    return (
      <p role="status" className="text-sm">
        This deployment has started and can no longer be changed.
      </p>
    );
  return <DeploymentForm scope={scope} current={existing.data} />;
}

function DeploymentForm({
  scope,
  current,
}: {
  scope: AppScope;
  current: FuotaDetail | undefined;
}) {
  const ids = useId();
  const id = (name: string) => `${ids}-${name}`;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const base = `${scope.href}/fuota`;
  const path = `${scope.path}/fuota-deployments`;
  const profiles = useQuery(
    profilesQuery(scope.tenantId, { search: "", offset: 0 }),
  );
  const [groupType, setGroupType] = useState(
    current?.multicastGroupType ?? "CLASS_C",
  );
  const [autoTimeout, setAutoTimeout] = useState(
    current?.calculateMulticastTimeout ?? true,
  );
  const [autoSize, setAutoSize] = useState(
    current?.calculateFragmentationFragmentSize ?? true,
  );
  // The image stays in component state only, never in a query cache.
  const [image, setImage] = useState<{
    name: string;
    bytes: number;
    data: string;
  }>();
  const [fileError, setFileError] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const save = useMutation({
    mutationFn: async (body: object) => {
      if (current) {
        await api(`${path}/${current.id}`, { method: "PATCH", body });
        return current.id;
      }
      return (
        await api(path, { method: "POST", body, schema: createdResponse })
      ).id;
    },
    onSuccess: async (saved) => {
      setImage(undefined);
      await queryClient.invalidateQueries({ queryKey: [path] });
      await queryClient.invalidateQueries({ queryKey: [`${path}/${saved}`] });
      await navigate(`${base}/${saved}`);
    },
  });

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    setImage(undefined);
    setFileError("");
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size === 0) {
      setFileError("The file is empty.");
      return;
    }
    if (file.size > FUOTA_MAX_PAYLOAD_BYTES) {
      setFileError(
        `The file is ${formatBytes(file.size)}; the limit is ${formatBytes(FUOTA_MAX_PAYLOAD_BYTES)}.`,
      );
      return;
    }
    setImage({
      name: file.name,
      bytes: file.size,
      data: toBase64(await file.arrayBuffer()),
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const values = {
      name: text("name"),
      deviceProfileId: text("deviceProfileId"),
      multicastGroupType: groupType,
      multicastClassCSchedulingType: text("scheduling") || "DELAY",
      multicastDr: Number(text("dr")),
      multicastClassBPingSlotPeriodicity: Number(text("ping") || 0),
      multicastFrequency: Number(text("frequency")),
      calculateMulticastTimeout: autoTimeout,
      multicastTimeout: Number(text("timeout") || 0),
      unicastMaxRetryCount: Number(text("retries")),
      calculateFragmentationFragmentSize: autoSize,
      fragmentationFragmentSize: Number(text("fragmentSize") || 0),
      fragmentationRedundancyPercentage: Number(text("redundancy")),
      requestFragmentationSessionStatus: text("statusRequest"),
      onCompleteSetDeviceTags: current?.onCompleteSetDeviceTags ?? {},
      ...(image && { payload: image.data }),
    };
    const parsed = (current ? fuotaPatch : fuotaInput).safeParse(values);
    if (!parsed.success) {
      setErrors([
        ...new Set(parsed.error.issues.map((issue) => issue.message)),
      ]);
      return;
    }
    setErrors([]);
    save.mutate(parsed.data);
  }

  return (
    <>
      <PageHeader
        title={current ? `Edit ${current.name}` : "New FUOTA deployment"}
        crumbs={[
          { label: "Application", to: scope.href },
          { label: "Firmware updates", to: base },
          { label: current ? current.name : "New" },
        ]}
      />
      <form
        className="max-w-2xl space-y-4"
        onSubmit={submit}
        autoComplete="off"
      >
        {errors.length > 0 && (
          <ul role="alert" className="text-sm text-destructive">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
        <MutationError error={save.error} />
        <Card>
          <CardHeader>
            <CardTitle>Deployment</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field id={id("name")} label="Name" required>
              <Input
                id={id("name")}
                name="name"
                maxLength={100}
                required
                defaultValue={current?.name}
              />
            </Field>
            <Field
              id={id("profile")}
              label="Device profile"
              required
              help="Only devices with this profile can join the deployment."
            >
              <NativeSelect
                id={id("profile")}
                name="deviceProfileId"
                required
                defaultValue={current?.deviceProfileId ?? ""}
              >
                <option value="" disabled>
                  {profiles.isPending
                    ? "Loading profiles…"
                    : "Choose a profile"}
                </option>
                {profiles.data?.items.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <div className="sm:col-span-2">
              <Field
                id={id("file")}
                label="Firmware image"
                {...(!current && { required: true })}
                help={
                  current
                    ? `Current image ${formatBytes(current.payloadBytes)}. Choose a file only to replace it.`
                    : `At most ${formatBytes(FUOTA_MAX_PAYLOAD_BYTES)}.`
                }
                {...(fileError && { error: fileError })}
              >
                <Input
                  id={id("file")}
                  type="file"
                  required={!current}
                  onChange={(event) => void choose(event)}
                />
              </Field>
              {image && (
                <p role="status" className="mt-2 text-sm">
                  {image.name}: {formatBytes(image.bytes)} ready to upload.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Multicast session</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field id={id("type")} label="Group type">
              <NativeSelect
                id={id("type")}
                value={groupType}
                onChange={(event) => setGroupType(event.target.value)}
              >
                {multicastGroupTypes.map((type) => (
                  <option key={type} value={type}>
                    {GROUP_TYPES[type]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {groupType === "CLASS_B" ? (
              <Field id={id("ping")} label="Ping-slot periodicity">
                <Input
                  id={id("ping")}
                  name="ping"
                  type="number"
                  min={0}
                  max={7}
                  defaultValue={
                    current?.multicastClassBPingSlotPeriodicity ?? 0
                  }
                />
              </Field>
            ) : (
              <Field id={id("scheduling")} label="Class C scheduling">
                <NativeSelect
                  id={id("scheduling")}
                  name="scheduling"
                  defaultValue={
                    current?.multicastClassCSchedulingType ?? "DELAY"
                  }
                >
                  {multicastSchedulingTypes.map((type) => (
                    <option key={type} value={type}>
                      {type === "DELAY"
                        ? "Delay between gateways"
                        : "GPS time synchronized"}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
            <Field id={id("dr")} label="Data rate" required>
              <Input
                id={id("dr")}
                name="dr"
                type="number"
                min={0}
                max={15}
                required
                defaultValue={current?.multicastDr ?? 0}
              />
            </Field>
            <Field id={id("frequency")} label="Frequency (Hz)" required>
              <Input
                id={id("frequency")}
                name="frequency"
                type="number"
                min={0}
                max={4294967295}
                required
                defaultValue={current?.multicastFrequency ?? 869525000}
              />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={autoTimeout}
                onChange={(event) => setAutoTimeout(event.target.checked)}
              />
              Calculate the multicast timeout from the image size
            </label>
            {autoTimeout && (
              <p className="text-xs text-muted-foreground sm:col-span-2">
                ChirpStack refuses an image whose session would run longer than
                LoRaWAN allows, for example above about 640 KiB at Class C, DR3
                and 10% redundancy. A higher data rate allows larger images.
              </p>
            )}
            {!autoTimeout && (
              <Field
                id={id("timeout")}
                label="Multicast timeout"
                help="Session length is 2 to the power of this value, in seconds (0–15)."
              >
                <Input
                  id={id("timeout")}
                  name="timeout"
                  type="number"
                  min={0}
                  max={15}
                  defaultValue={current?.multicastTimeout ?? 0}
                />
              </Field>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Fragmentation</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={autoSize}
                onChange={(event) => setAutoSize(event.target.checked)}
              />
              Calculate the fragment size from the data rate
            </label>
            {!autoSize && (
              <Field id={id("fragmentSize")} label="Fragment size (bytes)">
                <Input
                  id={id("fragmentSize")}
                  name="fragmentSize"
                  type="number"
                  min={0}
                  max={255}
                  defaultValue={current?.fragmentationFragmentSize ?? 0}
                />
              </Field>
            )}
            <Field id={id("redundancy")} label="Redundancy (%)" required>
              <Input
                id={id("redundancy")}
                name="redundancy"
                type="number"
                min={0}
                max={100}
                required
                defaultValue={current?.fragmentationRedundancyPercentage ?? 10}
              />
            </Field>
            <Field id={id("retries")} label="Unicast retries" required>
              <Input
                id={id("retries")}
                name="retries"
                type="number"
                min={0}
                max={5}
                required
                defaultValue={current?.unicastMaxRetryCount ?? 0}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field id={id("status")} label="Fragmentation status request">
                <NativeSelect
                  id={id("status")}
                  name="statusRequest"
                  defaultValue={
                    current?.requestFragmentationSessionStatus ??
                    "AFTER_SESSION_TIMEOUT"
                  }
                >
                  {fragmentationStatusRequests.map((value) => (
                    <option key={value} value={value}>
                      {STATUS_REQUESTS[value]}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending
              ? "Uploading…"
              : current
                ? "Save changes"
                : "Create deployment"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              void navigate(current ? `${base}/${current.id}` : base)
            }
          >
            Cancel
          </Button>
        </div>
      </form>
    </>
  );
}
