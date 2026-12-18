import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Minus, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { MutationError } from "@/features/forms/MutationError";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { roleLabels, tenantAccess, tenantCapabilities } from "@/lib/access";
import { tenantQuery, useMe } from "@/lib/queries";
import { cn, formatTimestamp } from "@/lib/utils";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { NetworkSummary } from "@/features/monitoring/NetworkSummary";
import { PageHeader } from "@/features/shell/PageHeader";

function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "min-w-0 space-y-1 rounded-lg border bg-muted/30 px-3.5 py-3",
        wide && "sm:col-span-2",
      )}
    >
      <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

function YesNo({ value }: { value: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {value ? (
        <Check className="size-4 text-success" aria-hidden="true" />
      ) : (
        <Minus className="size-4 text-muted-foreground" aria-hidden="true" />
      )}
      {value ? "Yes" : "No"}
    </span>
  );
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (
    words
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

function Timestamp({ value }: { value: string | null }) {
  const { label, title } = formatTimestamp(value);
  return value ? (
    <time dateTime={value} title={title}>
      {label}
    </time>
  ) : (
    <span>{label}</span>
  );
}

const limit = (value: number) =>
  value === 0 ? "Unlimited" : value.toLocaleString();

function CopyId({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 gap-1.5 px-2 font-mono text-xs text-muted-foreground"
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {value}
      {copied ? <Check /> : <Copy />}
      <span className="sr-only">{copied ? "Copied" : "Copy tenant ID"}</span>
    </Button>
  );
}

function DeleteTenant({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api(`/api/v1/tenants/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setOpen(false);
      queryClient.removeQueries({ queryKey: keys.tenant(id) });
      void queryClient.invalidateQueries({ queryKey: keys.tenants });
      void queryClient.invalidateQueries({ queryKey: ["me"] });
      void navigate("/tenants", { replace: true });
    },
  });
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-destructive"
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        <Trash2 /> Delete
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this tenant?"
        description={
          <>
            <p>
              ChirpStack deletes{" "}
              <strong className="text-foreground">{name}</strong> with all of
              its gateways, applications, devices, device profiles, members and
              API keys.
            </p>
            <p>This cannot be undone.</p>
          </>
        }
        confirmText={name}
        confirmLabel="Delete tenant"
        pending={remove.isPending}
        error={<MutationError error={remove.error} />}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

export function TenantOverviewPage() {
  const { tenantId = "" } = useParams();
  const { data: me } = useMe();
  const tenant = useQuery(tenantQuery(tenantId));

  if (!me) return null;
  if (tenant.isPending) return <PageSkeleton />;
  if (tenant.isError) {
    return (
      <QueryFailure
        error={tenant.error}
        onRetry={() => void tenant.refetch()}
      />
    );
  }

  const data = tenant.data;
  const access = tenantAccess(me, data.id);
  const roles = roleLabels(access);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Tenants", to: "/tenants" }, { label: data.name }]}
        title={data.name}
        icon={
          <span
            className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#13a896] to-[#1c5fc2] text-sm font-semibold text-white"
            aria-hidden="true"
          >
            {initials(data.name)}
          </span>
        }
        description={<CopyId value={data.id} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {roles.map((role) => (
              <Badge key={role}>{role}</Badge>
            ))}
            {access.globalAdmin && (
              <>
                <Button asChild variant="outline" size="sm">
                  <Link to={`/tenants/${data.id}/edit`}>
                    <Pencil /> Edit
                  </Link>
                </Button>
                <DeleteTenant id={data.id} name={data.name} />
              </>
            )}
          </div>
        }
      />
      <div className="mb-6">
        <NetworkSummary tenantId={data.id} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Tenant details</CardTitle>
            <CardDescription>As reported by ChirpStack.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Field label="Description" wide>
                {data.description || "—"}
              </Field>
              <Field label="Gateway limit">{limit(data.maxGatewayCount)}</Field>
              <Field label="Device limit">{limit(data.maxDeviceCount)}</Field>
              <Field label="Can have gateways">
                <YesNo value={data.canHaveGateways} />
              </Field>
              <Field label="Private gateways (uplink)">
                <YesNo value={data.privateGatewaysUp} />
              </Field>
              <Field label="Private gateways (downlink)">
                <YesNo value={data.privateGatewaysDown} />
              </Field>
              <Field label="DevAddr prefixes">
                {data.devAddrPrefixes.length ? (
                  <span className="font-mono text-xs">
                    {data.devAddrPrefixes.join(", ")}
                  </span>
                ) : (
                  "—"
                )}
              </Field>
              <Field label="Tags" wide>
                {Object.keys(data.tags).length ? (
                  <span className="flex flex-wrap gap-1">
                    {Object.entries(data.tags).map(([key, value]) => (
                      <Badge key={key} variant="outline" className="font-mono">
                        {key}={value}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  "—"
                )}
              </Field>
              <Field label="Created">
                <Timestamp value={data.createdAt} />
              </Field>
              <Field label="Updated">
                <Timestamp value={data.updatedAt} />
              </Field>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Your access</CardTitle>
            <CardDescription>
              Derived from your ChirpStack membership. ChirpStack enforces it on
              every request.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="space-y-2 text-sm">
              {tenantCapabilities(access).map((capability) => (
                <li key={capability.label} className="flex items-start gap-2">
                  {capability.allowed ? (
                    <Check
                      className="mt-0.5 size-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                  ) : (
                    <Minus
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {capability.label}
                    <span className="sr-only">
                      : {capability.allowed ? "allowed" : "not allowed"}
                    </span>
                    {!capability.allowed && (
                      <span className="ml-1 text-muted-foreground">
                        (not granted)
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {!access.tenantAdmin &&
              (me.applications.length > 0 || me.deviceProfiles.length > 0) && (
                <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                  You also have access to {me.applications.length} specific
                  application
                  {me.applications.length === 1 ? "" : "s"} and{" "}
                  {me.deviceProfiles.length} device profile
                  {me.deviceProfiles.length === 1 ? "" : "s"}, which may include
                  this tenant.
                </p>
              )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
