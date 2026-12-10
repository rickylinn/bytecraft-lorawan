import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Minus } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { useParams } from "react-router";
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
import { formatTimestamp } from "@/lib/utils";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { PageHeader } from "@/features/shell/PageHeader";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(8rem,40%)_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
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
const yesNo = (value: boolean) => (value ? "Yes" : "No");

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
        description={<CopyId value={data.id} />}
        actions={roles.map((role) => (
          <Badge key={role}>{role}</Badge>
        ))}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tenant details</CardTitle>
            <CardDescription>As reported by ChirpStack.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Field label="Description">{data.description || "—"}</Field>
              <Field label="Can have gateways">
                {yesNo(data.canHaveGateways)}
              </Field>
              <Field label="Private gateways (uplink)">
                {yesNo(data.privateGatewaysUp)}
              </Field>
              <Field label="Private gateways (downlink)">
                {yesNo(data.privateGatewaysDown)}
              </Field>
              <Field label="Gateway limit">{limit(data.maxGatewayCount)}</Field>
              <Field label="Device limit">{limit(data.maxDeviceCount)}</Field>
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
