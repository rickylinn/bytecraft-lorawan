import { integrationKinds } from "@bytecraft/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientCertificateDialog } from "@/features/gateways/GatewayCertificate";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import {
  applicationPath,
  applicationQuery,
  integrationsQuery,
  useMe,
} from "@/lib/queries";
import { applicationRights } from "./rights";
import { integrationNames } from "./integrationFields";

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
            ? undefined
            : "Your access to these integration settings is read-only."
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card className="sm:col-span-2 xl:col-span-3">
          <CardHeader>
            <CardTitle>MQTT</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              MQTT is configured at the server level.
              {!integrations.data.mqtt.certificates &&
                " This deployment does not issue MQTT client certificates."}
            </p>
            {edit && integrations.data.mqtt.certificates && (
              <ClientCertificateDialog
                path={`${applicationPath(tenantId, applicationId)}/integrations/mqtt/certificate`}
                fileName={`mqtt-${applicationId}`}
                triggerLabel="MQTT client certificate"
                description="Authenticate this application to the MQTT broker."
                intro="ChirpStack signs a new application certificate and returns its private key once."
              />
            )}
          </CardContent>
        </Card>
        {integrationKinds.map((kind) => {
          const configured = integrations.data.configured.includes(kind);
          const name = integrationNames[kind];
          return (
            <Card key={kind}>
              <CardHeader>
                <CardTitle>{name}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <Badge variant={configured ? "secondary" : "outline"}>
                  {configured ? "Configured" : "Not configured"}
                </Badge>
                {(configured || edit) && (
                  <Button asChild size="sm" variant="outline">
                    <Link
                      aria-label={`${configured ? (edit ? "Edit" : "View") : "Configure"} ${name}`}
                      to={`${href}/integrations/${kind}${configured ? "" : "/new"}`}
                    >
                      {configured ? (edit ? "Edit" : "View") : "Configure"}
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
