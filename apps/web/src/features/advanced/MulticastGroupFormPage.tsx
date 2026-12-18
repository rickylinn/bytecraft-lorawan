// Create or edit a multicast group. Session keys are required on create and
// replaced on edit only when entered; they are never shown here.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import {
  createdResponse,
  multicastGroupDetail,
  multicastGroupInput,
  multicastGroupPatch,
  multicastGroupTypes,
  multicastSchedulingTypes,
  regions,
} from "@bytecraft/shared";
import type { MulticastGroupDetail } from "@bytecraft/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { KeyInput } from "@/features/devices/DeviceSecurity";
import { Field } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { PageHeader } from "@/features/shell/PageHeader";
import {
  AccessDenied,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";
import { api } from "@/lib/api";
import { regionsQuery } from "@/lib/queries";
import { GROUP_TYPES } from "./MulticastGroupsPage";
import { detailQuery, useAppScope } from "./scope";

export function MulticastGroupFormPage() {
  const scope = useAppScope();
  const { groupId } = useParams();
  const path = `${scope.path}/multicast-groups`;
  const existing = useQuery({
    ...detailQuery(`${path}/${groupId ?? ""}`, multicastGroupDetail),
    enabled: Boolean(groupId),
  });
  if (!scope.canWrite) return <AccessDenied />;
  if (groupId && existing.isPending) return <PageSkeleton />;
  if (groupId && existing.isError)
    return (
      <QueryFailure
        error={existing.error}
        onRetry={() => void existing.refetch()}
      />
    );
  return <GroupForm scope={scope} current={existing.data} />;
}

function GroupForm({
  scope,
  current,
}: {
  scope: ReturnType<typeof useAppScope>;
  current: MulticastGroupDetail | undefined;
}) {
  const ids = useId();
  const id = (name: string) => `${ids}-${name}`;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const base = `${scope.href}/multicast-groups`;
  const path = `${scope.path}/multicast-groups`;
  const [groupType, setGroupType] = useState(current?.groupType ?? "CLASS_C");
  const [errors, setErrors] = useState<string[]>([]);
  // A new group defaults to the region this ChirpStack server runs.
  const enabledRegions = useQuery({ ...regionsQuery, enabled: !current });
  const defaultRegion =
    current?.region ?? enabledRegions.data?.items[0]?.region ?? "EU868";
  const save = useMutation({
    mutationFn: async (body: object) => {
      if (current) {
        await api(`${path}/${current.id}`, { method: "PATCH", body });
        return current.id;
      }
      const created = await api(path, {
        method: "POST",
        body,
        schema: createdResponse,
      });
      return created.id;
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: [path] });
      await navigate(`${base}/${saved}`);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const values = {
      name: text("name"),
      region: text("region"),
      mcAddr: text("mcAddr"),
      fCnt: Number(text("fCnt")),
      groupType: text("groupType"),
      dr: Number(text("dr")),
      frequency: Number(text("frequency")),
      classBPingSlotPeriodicity: Number(text("classBPingSlotPeriodicity") || 0),
      classCSchedulingType: text("classCSchedulingType") || "DELAY",
      ...(text("mcNwkSKey") && { mcNwkSKey: text("mcNwkSKey") }),
      ...(text("mcAppSKey") && { mcAppSKey: text("mcAppSKey") }),
    };
    const parsed = (
      current ? multicastGroupPatch : multicastGroupInput
    ).safeParse(values);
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
        title={current ? `Edit ${current.name}` : "New multicast group"}
        crumbs={[
          { label: "Application", to: scope.href },
          { label: "Multicast groups", to: base },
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
            <CardTitle>Group</CardTitle>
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
            <Field id={id("region")} label="Region" required>
              <NativeSelect
                key={defaultRegion}
                id={id("region")}
                name="region"
                defaultValue={defaultRegion}
              >
                {regions.map((region) => (
                  <option key={region}>{region}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field
              id={id("mcAddr")}
              label="Multicast address"
              required
              help="Eight hexadecimal digits, the DevAddr shared by every member."
            >
              <Input
                id={id("mcAddr")}
                name="mcAddr"
                className="font-mono"
                pattern="[a-fA-F0-9]{8}"
                maxLength={8}
                required
                defaultValue={current?.mcAddr}
              />
            </Field>
            <Field
              id={id("fCnt")}
              label="Frame counter"
              required
              help="The next multicast frame counter."
            >
              <Input
                id={id("fCnt")}
                name="fCnt"
                type="number"
                min={0}
                max={4294967295}
                required
                defaultValue={current?.fCnt ?? 0}
              />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Session keys</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {current && (
              <p className="text-sm text-muted-foreground">
                Leave a key empty to keep the stored value.
              </p>
            )}
            <KeyInput
              label="Multicast network session key (McNwkSKey)"
              name="mcNwkSKey"
              {...(!current && { required: true })}
            />
            <KeyInput
              label="Multicast application session key (McAppSKey)"
              name="mcAppSKey"
              {...(!current && { required: true })}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Transmission</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field id={id("groupType")} label="Group type" required>
              <NativeSelect
                id={id("groupType")}
                name="groupType"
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
            <Field id={id("dr")} label="Data rate" required>
              <Input
                id={id("dr")}
                name="dr"
                type="number"
                min={0}
                max={15}
                required
                defaultValue={current?.dr ?? 0}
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
                defaultValue={current?.frequency ?? 869525000}
              />
            </Field>
            {groupType === "CLASS_B" ? (
              <Field
                id={id("ping")}
                label="Ping-slot periodicity"
                help="0 is every second; 7 is every 128 seconds."
              >
                <Input
                  id={id("ping")}
                  name="classBPingSlotPeriodicity"
                  type="number"
                  min={0}
                  max={7}
                  defaultValue={current?.classBPingSlotPeriodicity ?? 0}
                />
              </Field>
            ) : (
              <Field id={id("scheduling")} label="Class C scheduling">
                <NativeSelect
                  id={id("scheduling")}
                  name="classCSchedulingType"
                  defaultValue={current?.classCSchedulingType ?? "DELAY"}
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
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button type="submit" disabled={save.isPending}>
            {current ? "Save changes" : "Create multicast group"}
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
