import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { GatewayDetail } from "@bytecraft/shared";
import { gatewayCreated, gatewayDetail } from "@bytecraft/shared";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { tenantAccess } from "@/lib/access";
import { api } from "@/lib/api";
import {
  gatewayPath,
  gatewayQuery,
  keys,
  tenantQuery,
  useMe,
} from "@/lib/queries";
import { Field, ToggleRow, describedBy } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import { PageHeader } from "@/features/shell/PageHeader";
import {
  AccessDenied,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";

const number = (message: string) => z.number({ error: message });

const gatewayForm = z
  .object({
    gatewayId: z
      .string()
      .trim()
      .regex(
        /^[0-9a-fA-F]{16}$/,
        "Use 16 hexadecimal digits, for example 0016c001f1500812.",
      ),
    name: z
      .string()
      .trim()
      .min(1, "Enter a name.")
      .max(100, "Use at most 100 characters."),
    description: z.string().max(2000, "Use at most 2000 characters."),
    hasLocation: z.boolean(),
    // Checked below, and only while a location is set.
    latitude: z.number().or(z.nan()),
    longitude: z.number().or(z.nan()),
    altitude: z.number().or(z.nan()),
    statsInterval: number("Enter a number of seconds.")
      .int("Enter whole seconds.")
      .min(1, "Use 1 to 86400 seconds.")
      .max(86_400, "Use 1 to 86400 seconds."),
    downlinkPriority: number("Enter a priority.")
      .int("Enter a whole number.")
      .min(1, "Use 1 or more.")
      .max(32_767, "Use at most 32767."),
    tags: z
      .array(
        z.object({
          key: z.string().trim().min(1, "Enter a key.").max(100),
          value: z.string().max(255, "Use at most 255 characters."),
        }),
      )
      .max(50, "At most 50 tags.")
      .refine(
        (tags) =>
          new Set(tags.map((tag) => tag.key.trim())).size === tags.length,
        "Tag keys must be unique.",
      ),
  })
  .superRefine((values, context) => {
    if (!values.hasLocation) return;
    const bounds = {
      latitude: [-90, 90, "Enter a latitude from −90 to 90."],
      longitude: [-180, 180, "Enter a longitude from −180 to 180."],
      altitude: [-1000, 100_000, "Enter an altitude from −1000 to 100000 m."],
    } as const;
    for (const [field, [min, max, message]] of Object.entries(bounds)) {
      const value = values[field as keyof typeof bounds];
      if (Number.isNaN(value) || value < min || value > max) {
        context.addIssue({ code: "custom", message, path: [field] });
      }
    }
    // ChirpStack stores "no location" as 0, 0, 0 (ADR 044).
    if (!values.latitude && !values.longitude && !values.altitude) {
      context.addIssue({
        code: "custom",
        message: "0, 0, 0 means no location in ChirpStack. Turn location off.",
        path: ["latitude"],
      });
    }
  });
type GatewayForm = z.infer<typeof gatewayForm>;

const blank: GatewayForm = {
  gatewayId: "",
  name: "",
  description: "",
  hasLocation: false,
  latitude: 0,
  longitude: 0,
  altitude: 0,
  statsInterval: 30,
  downlinkPriority: 10,
  tags: [],
};

function fromGateway(gateway: GatewayDetail): GatewayForm {
  return {
    gatewayId: gateway.gatewayId,
    name: gateway.name,
    description: gateway.description,
    hasLocation: gateway.location !== null,
    latitude: gateway.location?.latitude ?? 0,
    longitude: gateway.location?.longitude ?? 0,
    altitude: gateway.location?.altitude ?? 0,
    statsInterval: gateway.statsInterval,
    downlinkPriority: gateway.downlinkPriority,
    tags: Object.entries(gateway.tags).map(([key, value]) => ({ key, value })),
  };
}

function toPayload(values: GatewayForm) {
  return {
    name: values.name.trim(),
    description: values.description,
    location: values.hasLocation
      ? {
          latitude: values.latitude,
          longitude: values.longitude,
          altitude: values.altitude,
        }
      : null,
    statsInterval: values.statsInterval,
    downlinkPriority: values.downlinkPriority,
    tags: Object.fromEntries(
      values.tags.map((tag) => [tag.key.trim(), tag.value]),
    ),
  };
}

/** Register (no gatewayId in the route) or edit a gateway. */
export function GatewayFormPage() {
  const { tenantId = "", gatewayId } = useParams();
  const { data: me } = useMe();
  const tenant = useQuery(tenantQuery(tenantId));
  const gateway = useQuery({
    ...gatewayQuery(tenantId, gatewayId ?? ""),
    enabled: Boolean(gatewayId),
  });
  if (!me) return null;
  // A hint only: ChirpStack authorizes the write with the user's own token.
  if (!tenantAccess(me, tenantId).gatewayAdmin) return <AccessDenied />;
  if (gatewayId && gateway.isPending) return <PageSkeleton />;
  if (gatewayId && gateway.isError) {
    return (
      <QueryFailure
        error={gateway.error}
        onRetry={() => void gateway.refetch()}
      />
    );
  }
  return (
    <GatewayEditor
      key={gatewayId ?? "new"}
      tenantId={tenantId}
      tenantName={tenant.data?.name ?? "Tenant"}
      gateway={gateway.data}
    />
  );
}

function GatewayEditor({
  tenantId,
  tenantName,
  gateway,
}: {
  tenantId: string;
  tenantName: string;
  gateway: GatewayDetail | undefined;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const form = useForm<GatewayForm>({
    resolver: zodResolver(gatewayForm),
    defaultValues: gateway ? fromGateway(gateway) : blank,
  });
  const tags = useFieldArray({ control: form.control, name: "tags" });
  const errors = form.formState.errors;
  const hasLocation = form.watch("hasLocation");
  const list = `/tenants/${tenantId}/gateways`;

  const save = useMutation({
    mutationFn: async (values: GatewayForm) => {
      if (!gateway) {
        const created = await api(`/api/v1/tenants/${tenantId}/gateways`, {
          method: "POST",
          body: { gatewayId: values.gatewayId.trim(), ...toPayload(values) },
          schema: gatewayCreated,
        });
        return created.gatewayId;
      }
      const updated = await api(gatewayPath(tenantId, gateway.gatewayId), {
        method: "PATCH",
        body: toPayload(values),
        schema: gatewayDetail,
      });
      queryClient.setQueryData(
        gatewayQuery(tenantId, gateway.gatewayId).queryKey,
        updated,
      );
      return updated.gatewayId;
    },
    onSuccess: () => {
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: keys.gateways(tenantId) });
    },
  });

  useEffect(() => {
    if (saved && save.data) void navigate(`${list}/${save.data}`);
  }, [saved, save.data, navigate, list]);

  const numberField = (
    name:
      | "latitude"
      | "longitude"
      | "altitude"
      | "statsInterval"
      | "downlinkPriority",
    label: string,
    options: { step?: string; help?: string; required?: boolean } = {},
  ) => (
    <Field
      id={name}
      label={label}
      required={options.required ?? true}
      help={options.help}
      error={errors[name]?.message}
    >
      <Input
        id={name}
        type="number"
        inputMode="decimal"
        step={options.step ?? "any"}
        {...describedBy(name, errors[name]?.message, Boolean(options.help))}
        {...form.register(name, { valueAsNumber: true })}
      />
    </Field>
  );

  return (
    <>
      <UnsavedChangesGuard dirty={form.formState.isDirty && !saved} />
      <PageHeader
        crumbs={[
          { label: "Tenants", to: "/tenants" },
          { label: tenantName, to: `/tenants/${tenantId}` },
          { label: "Gateways", to: list },
          ...(gateway
            ? [{ label: gateway.name, to: `${list}/${gateway.gatewayId}` }]
            : []),
          { label: gateway ? "Edit" : "Add" },
        ]}
        title={gateway ? `Edit ${gateway.name}` : "Add gateway"}
        description="ChirpStack stores the gateway; the gateway itself connects through a gateway bridge."
      />
      <form
        noValidate
        className="max-w-3xl space-y-4"
        onSubmit={form.handleSubmit((values) => save.mutate(values))}
      >
        <MutationError error={save.error} />
        <Card>
          <CardHeader>
            <CardTitle>Identity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {gateway ? (
              <Field id="gatewayId" label="Gateway ID">
                <Input
                  id="gatewayId"
                  className="font-mono"
                  value={gateway.gatewayId}
                  readOnly
                  aria-readonly="true"
                />
              </Field>
            ) : (
              <Field
                id="gatewayId"
                label="Gateway ID"
                required
                help="The gateway's EUI-64, as configured in its packet forwarder. It cannot be changed later."
                error={errors.gatewayId?.message}
              >
                <Input
                  id="gatewayId"
                  className="font-mono"
                  maxLength={16}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="0016c001f1500812"
                  {...describedBy("gatewayId", errors.gatewayId?.message, true)}
                  {...form.register("gatewayId")}
                />
              </Field>
            )}
            <Field id="name" label="Name" required error={errors.name?.message}>
              <Input
                id="name"
                maxLength={100}
                {...describedBy("name", errors.name?.message)}
                {...form.register("name")}
              />
            </Field>
            <Field
              id="description"
              label="Description"
              error={errors.description?.message}
            >
              <Textarea
                id="description"
                maxLength={2000}
                {...describedBy("description", errors.description?.message)}
                {...form.register("description")}
              />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Location</CardTitle>
            <CardDescription>
              Optional. A gateway with GPS may also report its own position.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Controller
              control={form.control}
              name="hasLocation"
              render={({ field }) => (
                <ToggleRow
                  id="hasLocation"
                  label="Set a location"
                  description="Off stores no location."
                  control={
                    <Switch
                      id="hasLocation"
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  }
                />
              )}
            />
            {hasLocation && (
              <div className="grid gap-4 sm:grid-cols-3">
                {numberField("latitude", "Latitude (°)")}
                {numberField("longitude", "Longitude (°)")}
                {numberField("altitude", "Altitude (m)")}
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Operation</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {numberField("statsInterval", "Stats interval (seconds)", {
              step: "1",
              help: "How often the gateway reports statistics. ChirpStack marks it offline after twice this interval without a report.",
            })}
            {numberField("downlinkPriority", "Downlink priority", {
              step: "1",
              help: "When several gateways can reach a device, ChirpStack prefers the lowest value.",
            })}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tags</CardTitle>
            <CardDescription>
              Key-value labels stored with the gateway. Metadata reported by the
              gateway is read-only and shown on its page.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {tags.fields.map((item, index) => {
              const keyError = errors.tags?.[index]?.key?.message;
              const valueError = errors.tags?.[index]?.value?.message;
              return (
                <div
                  key={item.id}
                  className="grid grid-cols-[1fr_1fr_auto] items-start gap-2"
                >
                  <div>
                    <label htmlFor={`tag-key-${index}`} className="sr-only">
                      Tag {index + 1} key
                    </label>
                    <Input
                      id={`tag-key-${index}`}
                      placeholder="Key"
                      {...describedBy(`tag-key-${index}`, keyError)}
                      {...form.register(`tags.${index}.key`)}
                    />
                    {keyError && (
                      <p
                        id={`tag-key-${index}-error`}
                        className="mt-1 text-xs text-destructive"
                      >
                        {keyError}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor={`tag-value-${index}`} className="sr-only">
                      Tag {index + 1} value
                    </label>
                    <Input
                      id={`tag-value-${index}`}
                      placeholder="Value"
                      {...describedBy(`tag-value-${index}`, valueError)}
                      {...form.register(`tags.${index}.value`)}
                    />
                    {valueError && (
                      <p
                        id={`tag-value-${index}-error`}
                        className="mt-1 text-xs text-destructive"
                      >
                        {valueError}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => tags.remove(index)}
                  >
                    <Trash2 />
                    <span className="sr-only">Remove tag {index + 1}</span>
                  </Button>
                </div>
              );
            })}
            {errors.tags?.root?.message && (
              <p className="text-xs text-destructive">
                {errors.tags.root.message}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={tags.fields.length >= 50}
              onClick={() => tags.append({ key: "", value: "" })}
            >
              <Plus /> Add tag
            </Button>
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending && <LoaderCircle className="animate-spin" />}
            {gateway ? "Save changes" : "Add gateway"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              void navigate(gateway ? `${list}/${gateway.gatewayId}` : list)
            }
          >
            Cancel
          </Button>
        </div>
      </form>
    </>
  );
}
