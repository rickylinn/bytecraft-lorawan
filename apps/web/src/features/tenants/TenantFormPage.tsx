import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TenantDetail } from "@bytecraft/shared";
import { createdResponse, tenantDetail } from "@bytecraft/shared";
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
import { api } from "@/lib/api";
import { keys, tenantQuery, useMe } from "@/lib/queries";
import {
  AccessDenied,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";
import { PageHeader } from "@/features/shell/PageHeader";
import { Field, ToggleRow, describedBy } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";

const count = z
  .number({ error: "Enter a whole number (0 means unlimited)." })
  .int("Enter a whole number.")
  .min(0, "Use 0 for unlimited.")
  .max(2_147_483_647, "The number is too large.");

const tenantForm = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(100, "Use at most 100 characters."),
  description: z.string().max(2000, "Use at most 2000 characters."),
  canHaveGateways: z.boolean(),
  privateGatewaysUp: z.boolean(),
  privateGatewaysDown: z.boolean(),
  maxGatewayCount: count,
  maxDeviceCount: count,
  tags: z
    .array(
      z.object({
        key: z.string().trim().min(1, "Enter a key.").max(100),
        value: z.string().max(255, "Use at most 255 characters."),
      }),
    )
    .max(50, "At most 50 tags.")
    .refine(
      (tags) => new Set(tags.map((tag) => tag.key.trim())).size === tags.length,
      "Tag keys must be unique.",
    ),
  devAddrPrefixes: z
    .array(
      z.object({
        value: z
          .string()
          .trim()
          .regex(
            /^[0-9a-fA-F]{8}\/([0-9]|[12][0-9]|3[0-2])$/,
            "Use 8 hex digits and a length, for example 01000000/8.",
          ),
      }),
    )
    .max(50, "At most 50 prefixes."),
});
type TenantForm = z.infer<typeof tenantForm>;

const blank: TenantForm = {
  name: "",
  description: "",
  canHaveGateways: true,
  privateGatewaysUp: false,
  privateGatewaysDown: false,
  maxGatewayCount: 0,
  maxDeviceCount: 0,
  tags: [],
  devAddrPrefixes: [],
};

function fromTenant(tenant: TenantDetail): TenantForm {
  return {
    name: tenant.name,
    description: tenant.description,
    canHaveGateways: tenant.canHaveGateways,
    privateGatewaysUp: tenant.privateGatewaysUp,
    privateGatewaysDown: tenant.privateGatewaysDown,
    maxGatewayCount: tenant.maxGatewayCount,
    maxDeviceCount: tenant.maxDeviceCount,
    tags: Object.entries(tenant.tags).map(([key, value]) => ({ key, value })),
    devAddrPrefixes: tenant.devAddrPrefixes.map((value) => ({ value })),
  };
}

function toPayload(values: TenantForm) {
  return {
    ...values,
    tags: Object.fromEntries(
      values.tags.map((tag) => [tag.key.trim(), tag.value]),
    ),
    devAddrPrefixes: values.devAddrPrefixes.map((prefix) =>
      prefix.value.toLowerCase(),
    ),
  };
}

/** Create (no tenantId in the route) or edit a tenant. Global administrators only. */
export function TenantFormPage() {
  const { tenantId } = useParams();
  const { data: me } = useMe();
  const tenant = useQuery({
    ...tenantQuery(tenantId ?? ""),
    enabled: Boolean(tenantId),
  });
  if (!me) return null;
  if (!me.user.isAdmin) return <AccessDenied />;
  if (tenantId && tenant.isPending) return <PageSkeleton />;
  if (tenantId && tenant.isError) {
    return (
      <QueryFailure
        error={tenant.error}
        onRetry={() => void tenant.refetch()}
      />
    );
  }
  return <TenantEditor key={tenantId ?? "new"} tenant={tenant.data} />;
}

function TenantEditor({ tenant }: { tenant: TenantDetail | undefined }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const form = useForm<TenantForm>({
    resolver: zodResolver(tenantForm),
    defaultValues: tenant ? fromTenant(tenant) : blank,
  });
  const tags = useFieldArray({ control: form.control, name: "tags" });
  const prefixes = useFieldArray({
    control: form.control,
    name: "devAddrPrefixes",
  });
  const errors = form.formState.errors;

  const save = useMutation({
    mutationFn: async (values: TenantForm) => {
      if (!tenant) {
        return (
          await api("/api/v1/tenants", {
            method: "POST",
            body: toPayload(values),
            schema: createdResponse,
          })
        ).id;
      }
      const updated = await api(`/api/v1/tenants/${tenant.id}`, {
        method: "PATCH",
        body: toPayload(values),
        schema: tenantDetail,
      });
      queryClient.setQueryData(keys.tenant(tenant.id), updated);
      return updated.id;
    },
    onSuccess: () => {
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: keys.tenants });
    },
  });

  // Navigate only after the form is no longer dirty, so the guard stays quiet.
  useEffect(() => {
    if (saved && save.data) void navigate(`/tenants/${save.data}`);
  }, [saved, save.data, navigate]);

  const toggle = (
    name: "canHaveGateways" | "privateGatewaysUp" | "privateGatewaysDown",
    label: string,
    description: string,
  ) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <ToggleRow
          id={name}
          label={label}
          description={description}
          control={
            <Switch
              id={name}
              checked={field.value}
              onCheckedChange={field.onChange}
            />
          }
        />
      )}
    />
  );

  const title = tenant ? `Edit ${tenant.name}` : "Create tenant";
  return (
    <>
      <UnsavedChangesGuard dirty={form.formState.isDirty && !saved} />
      <PageHeader
        crumbs={[
          { label: "Tenants", to: "/tenants" },
          ...(tenant
            ? [{ label: tenant.name, to: `/tenants/${tenant.id}` }]
            : []),
          { label: tenant ? "Edit" : "Create" },
        ]}
        title={title}
        description="Tenant policy and quotas are enforced by ChirpStack."
      />
      <form
        noValidate
        className="max-w-3xl space-y-4"
        onSubmit={form.handleSubmit((values) => save.mutate(values))}
      >
        <MutationError error={save.error} />
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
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
            <CardTitle>Gateways and quotas</CardTitle>
            <CardDescription>0 means unlimited.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {toggle(
              "canHaveGateways",
              "Tenant can have gateways",
              "Allows gateways to be added to this tenant.",
            )}
            {toggle(
              "privateGatewaysUp",
              "Private gateways (uplink)",
              "Uplink received by this tenant's gateways is not shared with other tenants.",
            )}
            {toggle(
              "privateGatewaysDown",
              "Private gateways (downlink)",
              "Other tenants cannot use this tenant's gateways for downlink.",
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="maxGatewayCount"
                label="Gateway limit"
                required
                error={errors.maxGatewayCount?.message}
              >
                <Input
                  id="maxGatewayCount"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  {...describedBy(
                    "maxGatewayCount",
                    errors.maxGatewayCount?.message,
                  )}
                  {...form.register("maxGatewayCount", { valueAsNumber: true })}
                />
              </Field>
              <Field
                id="maxDeviceCount"
                label="Device limit"
                required
                error={errors.maxDeviceCount?.message}
              >
                <Input
                  id="maxDeviceCount"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  {...describedBy(
                    "maxDeviceCount",
                    errors.maxDeviceCount?.message,
                  )}
                  {...form.register("maxDeviceCount", { valueAsNumber: true })}
                />
              </Field>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>DevAddr prefixes</CardTitle>
            <CardDescription>
              Optional. Restricts the device addresses ChirpStack assigns in
              this tenant, for example 01000000/8.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {prefixes.fields.map((item, index) => {
              const error = errors.devAddrPrefixes?.[index]?.value?.message;
              const id = `prefix-${index}`;
              return (
                <div key={item.id} className="flex items-start gap-2">
                  <div className="flex-1">
                    <label htmlFor={id} className="sr-only">
                      DevAddr prefix {index + 1}
                    </label>
                    <Input
                      id={id}
                      className="font-mono"
                      placeholder="01000000/8"
                      {...describedBy(id, error)}
                      {...form.register(`devAddrPrefixes.${index}.value`)}
                    />
                    {error && (
                      <p
                        id={`${id}-error`}
                        className="mt-1 text-xs text-destructive"
                      >
                        {error}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => prefixes.remove(index)}
                  >
                    <Trash2 />
                    <span className="sr-only">Remove prefix {index + 1}</span>
                  </Button>
                </div>
              );
            })}
            {errors.devAddrPrefixes?.root?.message && (
              <p className="text-xs text-destructive">
                {errors.devAddrPrefixes.root.message}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={prefixes.fields.length >= 50}
              onClick={() => prefixes.append({ value: "" })}
            >
              <Plus /> Add prefix
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tags</CardTitle>
            <CardDescription>
              Key-value labels stored with the tenant.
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
            {tenant ? "Save changes" : "Create tenant"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              void navigate(tenant ? `/tenants/${tenant.id}` : "/tenants")
            }
          >
            Cancel
          </Button>
        </div>
      </form>
    </>
  );
}
