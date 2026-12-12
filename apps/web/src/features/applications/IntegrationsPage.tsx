import { integrationKinds } from "@bytecraft/shared";
import type { IntegrationKind } from "@bytecraft/shared";
import { useQuery } from "@tanstack/react-query";
import { Eye, Network, Pencil, Plus, ShieldCheck } from "lucide-react";
import { Link, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ClientCertificateDialog } from "@/features/gateways/GatewayCertificate";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import {
  applicationPath,
  applicationQuery,
  integrationsQuery,
  useMe,
} from "@/lib/queries";
import { cn } from "@/lib/utils";
import { applicationRights } from "./rights";
import { integrationNames } from "./integrationFields";
import {
  IntegrationIcon,
  integrationGroups,
  integrationMeta,
} from "./integrationMeta";

function Status({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        active
          ? "bg-success/12 text-success-text"
          : "bg-muted text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          active ? "bg-success" : "bg-muted-foreground/50",
        )}
        aria-hidden="true"
      />
      {active ? "Active" : "Not set up"}
    </span>
  );
}

function IntegrationCard({
  kind,
  configured,
  edit,
  href,
}: {
  kind: IntegrationKind;
  configured: boolean;
  edit: boolean;
  href: string;
}) {
  const name = integrationNames[kind];
  const { summary } = integrationMeta[kind];
  const action = configured ? (edit ? "Edit" : "View") : "Configure";
  const ActionIcon = configured ? (edit ? Pencil : Eye) : Plus;
  return (
    <Card
      className={cn(
        "gap-0 p-5 transition-colors",
        configured && "border-success/40 bg-success/[0.03]",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <IntegrationIcon kind={kind} />
        <Status active={configured} />
      </div>
      <div className="mt-3 flex-1 space-y-1">
        <h3 className="font-semibold">{name}</h3>
        <p className="text-sm text-muted-foreground">{summary}</p>
      </div>
      <div className="mt-4 flex justify-end border-t pt-3">
        {configured || edit ? (
          <Button
            asChild
            size="sm"
            variant={configured ? "outline" : "secondary"}
          >
            <Link
              aria-label={`${action} ${name}`}
              to={`${href}/integrations/${kind}${configured ? "" : "/new"}`}
            >
              <ActionIcon />
              {action}
            </Link>
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">
            Needs edit access
          </span>
        )}
      </div>
    </Card>
  );
}

export function IntegrationsPage() {
  const { tenantId = "", applicationId = "" } = useParams();
  const base = `/tenants/${tenantId}/applications`;
  const href = `${base}/${applicationId}`;
  const { data: me } = useMe();
  const application = useQuery(applicationQuery(tenantId, applicationId));
  const integrations = useQuery({
    ...integrationsQuery(tenantId, applicationId),
    enabled: application.isSuccess,
  });
  if (application.isPending) return <PageSkeleton />;
  if (application.isError)
    return (
      <QueryFailure
        error={application.error}
        onRetry={() => void application.refetch()}
      />
    );
  if (integrations.isPending) return <PageSkeleton />;
  if (integrations.isError)
    return (
      <QueryFailure
        error={integrations.error}
        onRetry={() => void integrations.refetch()}
      />
    );
  const { edit } = applicationRights(me, tenantId, applicationId);
  const configured = new Set<IntegrationKind>(integrations.data.configured);
  const activeCount = integrationKinds.filter((kind) =>
    configured.has(kind),
  ).length;
  const mqtt = integrations.data.mqtt;
  return (
    <>
      <PageHeader
        title="Integrations"
        crumbs={[
          { label: "Applications", to: base },
          { label: application.data.name, to: href },
          { label: "Integrations" },
        ]}
        description={
          edit
            ? "Send this application's device events to other services."
            : "Your access to these integration settings is read-only."
        }
        actions={
          <p className="rounded-full border px-3 py-1 text-sm">
            <span className="font-semibold tabular-nums">{activeCount}</span>
            <span className="text-muted-foreground">
              {" "}
              of {integrationKinds.length} active
            </span>
          </p>
        }
      />
      <div className="space-y-8">
        <Card className="p-5">
          <div className="flex flex-wrap items-center gap-4">
            <span
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary-text"
              aria-hidden="true"
            >
              <Network className="size-5" />
            </span>
            <div className="min-w-[min(100%,16rem)] flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">MQTT</h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary-text">
                  Built in
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                MQTT is configured at the server level.
                {mqtt.certificates
                  ? " Applications can authenticate to the broker with their own client certificate."
                  : " This deployment does not issue MQTT client certificates."}
              </p>
            </div>
            {edit && mqtt.certificates && (
              <ClientCertificateDialog
                path={`${applicationPath(tenantId, applicationId)}/integrations/mqtt/certificate`}
                fileName={`mqtt-${applicationId}`}
                triggerLabel="MQTT client certificate"
                description="Authenticate this application to the MQTT broker."
                intro="ChirpStack signs a new application certificate and returns its private key once."
              />
            )}
          </div>
        </Card>

        {integrationGroups.map((group) => {
          const kinds = integrationKinds.filter(
            (kind) => integrationMeta[kind].group === group.id,
          );
          return (
            <section
              key={group.id}
              aria-labelledby={`integrations-${group.id}`}
              className="space-y-3"
            >
              <div>
                <h2
                  id={`integrations-${group.id}`}
                  className="text-sm font-semibold"
                >
                  {group.title}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {group.description}
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {kinds.map((kind) => (
                  <IntegrationCard
                    key={kind}
                    kind={kind}
                    configured={configured.has(kind)}
                    edit={edit}
                    href={href}
                  />
                ))}
              </div>
            </section>
          );
        })}

        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden="true"
          />
          Stored credentials are never shown again. ByteCraft only shows whether
          each one is set.
        </p>
      </div>
    </>
  );
}
