import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { MutationError } from "@/features/forms/MutationError";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { api } from "@/lib/api";
import {
  applicationPath,
  applicationQuery,
  applicationUsageQuery,
  keys,
  useMe,
} from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { applicationRights } from "./rights";

export function ApplicationPage() {
  const { tenantId = "", applicationId = "" } = useParams();
  const base = `/tenants/${tenantId}/applications`;
  const href = `${base}/${applicationId}`;
  const { data: me } = useMe();
  const entry = useQuery(applicationQuery(tenantId, applicationId));
  const usage = useQuery({
    ...applicationUsageQuery(tenantId, applicationId),
    enabled: entry.isSuccess,
  });
  const rights = applicationRights(me, tenantId, applicationId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const remove = useMutation({
    mutationFn: () =>
      api(applicationPath(tenantId, applicationId), { method: "DELETE" }),
    onSuccess: async () => {
      setConfirm(false);
      await navigate(base);
      queryClient.removeQueries({
        queryKey: applicationQuery(tenantId, applicationId).queryKey,
      });
      queryClient.removeQueries({
        queryKey: applicationUsageQuery(tenantId, applicationId).queryKey,
      });
      queryClient.removeQueries({
        queryKey: keys.integrations(tenantId, applicationId),
      });
      void queryClient.invalidateQueries({
        queryKey: keys.applications(tenantId),
      });
    },
  });

  if (entry.isPending) return <PageSkeleton />;
  if (entry.isError)
    return (
      <QueryFailure error={entry.error} onRetry={() => void entry.refetch()} />
    );
  const application = entry.data;
  return (
    <>
      <PageHeader
        title={application.name}
        description={application.description || undefined}
        crumbs={[
          { label: "Applications", to: base },
          { label: application.name },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to={`${href}/devices`}>Devices</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`${href}/integrations`}>Integrations</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`${href}/multicast-groups`}>Multicast groups</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`${href}/relays`}>Relays</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`${href}/fuota`}>Firmware updates</Link>
            </Button>
            {rights.edit && (
              <Button asChild variant="outline">
                <Link to={`${href}/edit`}>Edit application</Link>
              </Button>
            )}
            {rights.delete && (
              <Button
                variant="destructive"
                onClick={() => {
                  remove.reset();
                  setConfirm(true);
                }}
              >
                Delete application
              </Button>
            )}
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <dl className="grid gap-2">
              <div>
                <dt className="font-medium">Application ID</dt>
                <dd className="break-all font-mono text-muted-foreground">
                  {application.id}
                </dd>
              </div>
              <div>
                <dt className="font-medium">Created</dt>
                <dd>{formatTimestamp(application.createdAt).label}</dd>
              </div>
              <div>
                <dt className="font-medium">Updated</dt>
                <dd>{formatTimestamp(application.updatedAt).label}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tags</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {Object.keys(application.tags).length ? (
              <dl className="grid gap-2">
                {Object.entries(application.tags).map(([key, value]) => (
                  <div key={key} className="grid grid-cols-2 gap-2 break-all">
                    <dt className="font-medium">{key}</dt>
                    <dd className="text-muted-foreground">{value || "—"}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-muted-foreground">No application tags.</p>
            )}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Device metadata</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {usage.isPending ? (
              <p aria-live="polite">Loading device metadata…</p>
            ) : usage.isError ? (
              <div role="status">
                Device metadata could not be loaded.{" "}
                <Button variant="link" onClick={() => void usage.refetch()}>
                  Try again
                </Button>
              </div>
            ) : (
              <>
                <div>
                  <h2 className="font-medium">Profiles in use</h2>
                  <p className="break-words text-muted-foreground">
                    {usage.data.deviceProfiles
                      .map(({ name }) => name)
                      .join(", ") || "None reported"}
                  </p>
                </div>
                <div>
                  <h2 className="font-medium">Device tags</h2>
                  {usage.data.deviceTags.length ? (
                    <dl className="space-y-1">
                      {usage.data.deviceTags.map(({ key, values }) => (
                        <div key={key} className="break-words">
                          <dt>{key}</dt>
                          <dd className="text-muted-foreground">
                            {values.join(", ")}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="text-muted-foreground">None reported</p>
                  )}
                </div>
                <div>
                  <h2 className="font-medium">Measurement keys</h2>
                  <p className="break-words text-muted-foreground">
                    {application.measurementKeys.join(", ") || "None reported"}
                  </p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete application?"
        confirmLabel="Delete application"
        confirmText={application.name}
        description={
          <>
            <p>
              ChirpStack permanently deletes this application, its devices and
              queues, configured integrations, multicast groups, FUOTA
              deployments, and application access assignments.
            </p>
            <p>The number of affected records is unknown.</p>
          </>
        }
        pending={remove.isPending}
        error={<MutationError error={remove.error} />}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
