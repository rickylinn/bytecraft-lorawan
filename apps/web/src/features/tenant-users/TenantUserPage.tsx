import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { tenantUserDetail } from "@bytecraft/shared";
import { CircleCheck, Info, TriangleAlert, UserMinus } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { tenantAccess } from "@/lib/access";
import { api } from "@/lib/api";
import {
  keys,
  optionsQuery,
  tenantQuery,
  tenantUserQuery,
  useMe,
} from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { MutationError } from "@/features/forms/MutationError";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { PermissionsEditor } from "./PermissionsEditor";
import type { Permissions } from "./PermissionsEditor";

type Member = Omit<Permissions, "applications">;

// Application links start empty and are write-only: ChirpStack v4.20.2
// cannot report which applications this member is linked to (ADR 042).
const pick = (
  value: Member,
  applications: Permissions["applications"] = [],
) => ({
  isAdmin: value.isAdmin,
  isDeviceAdmin: value.isDeviceAdmin,
  isGatewayAdmin: value.isGatewayAdmin,
  applications,
  deviceProfiles: value.deviceProfiles,
});

export function TenantUserPage() {
  const { tenantId = "", userId = "" } = useParams();
  const { data: me } = useMe();
  const tenant = useQuery(tenantQuery(tenantId));
  const member = useQuery(tenantUserQuery(tenantId, userId));
  if (!me) return null;
  if (member.isPending) return <PageSkeleton />;
  if (member.isError)
    return (
      <QueryFailure
        error={member.error}
        onRetry={() => void member.refetch()}
      />
    );
  return (
    <MemberEditor
      key={member.data.userId}
      tenantId={tenantId}
      tenantName={tenant.data?.name ?? "Tenant"}
      member={member.data}
      canEdit={tenantAccess(me, tenantId).tenantAdmin}
      isSelf={member.data.userId === me.user.id}
    />
  );
}

function MemberEditor({
  tenantId,
  tenantName,
  member,
  canEdit,
  isSelf,
}: {
  tenantId: string;
  tenantName: string;
  member: Member & {
    userId: string;
    email: string;
    createdAt: string | null;
  };
  canEdit: boolean;
  isSelf: boolean;
}) {
  const [initial, setInitial] = useState<Permissions>(() => pick(member));
  const [value, setValue] = useState(initial);
  const [removing, setRemoving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  const base = `/api/v1/tenants/${tenantId}/users/${member.userId}`;

  const save = useMutation({
    mutationFn: () =>
      api(base, {
        method: "PATCH",
        // Explicit, confirmed replacement (ADR 042): never sent unconfirmed.
        body: { ...value, replaceApplications: true },
        schema: tenantUserDetail,
      }),
    onSuccess: (updated) => {
      setConfirming(false);
      // What was just written is the only known state of the links.
      const saved = pick(updated, value.applications);
      setInitial(saved);
      setValue(saved);
      queryClient.setQueryData(
        tenantUserQuery(tenantId, member.userId).queryKey,
        updated,
      );
      void queryClient.invalidateQueries({
        queryKey: keys.tenantUsers(tenantId),
      });
      if (isSelf) void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
  const remove = useMutation({
    mutationFn: () => api(base, { method: "DELETE" }),
    onSuccess: () => {
      setRemoving(false);
      void queryClient.invalidateQueries({
        queryKey: keys.tenantUsers(tenantId),
      });
      if (isSelf) {
        void queryClient.invalidateQueries({ queryKey: ["me"] });
        void navigate("/tenants", { replace: true });
      } else {
        void navigate(`/tenants/${tenantId}/users`, { replace: true });
      }
    },
  });

  return (
    <>
      <UnsavedChangesGuard dirty={dirty && !remove.isSuccess} />
      <PageHeader
        crumbs={[
          { label: "Tenants", to: "/tenants" },
          { label: tenantName, to: `/tenants/${tenantId}` },
          { label: "Users", to: `/tenants/${tenantId}/users` },
          { label: member.email },
        ]}
        title={member.email}
        description={`Member since ${formatTimestamp(member.createdAt).label}`}
        actions={
          canEdit && (
            <Button
              variant="outline"
              className="text-destructive"
              onClick={() => {
                remove.reset();
                setRemoving(true);
              }}
            >
              <UserMinus /> Remove from tenant
            </Button>
          )
        }
      />
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Permissions</CardTitle>
          <CardDescription>
            {canEdit
              ? "Changes apply as soon as you save; ChirpStack enforces them on every request."
              : "Only tenant administrators can change permissions."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isSelf && canEdit && !value.isAdmin && initial.isAdmin && (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertTitle>
                You are removing your own administrator rights. You will not be
                able to undo this yourself.
              </AlertTitle>
            </Alert>
          )}
          {!confirming && <MutationError error={save.error} />}
          {save.isSuccess && !dirty && (
            <Alert variant="success">
              <CircleCheck />
              <AlertTitle>Permissions saved.</AlertTitle>
            </Alert>
          )}
          <PermissionsEditor
            tenantId={tenantId}
            value={value}
            onChange={(next) => {
              save.reset();
              setValue(next);
            }}
            disabled={!canEdit || save.isPending}
            applicationNotice={
              canEdit && (
                <Alert>
                  <Info />
                  <AlertTitle>
                    Current application assignments are unknown.
                  </AlertTitle>
                  <AlertDescription>
                    ChirpStack v4.20.2 cannot report which applications this
                    member is assigned to, and every save replaces them. The
                    list below is what the member will have after saving;
                    existing assignments not listed are removed. You will be
                    asked to confirm.
                  </AlertDescription>
                </Alert>
              )
            }
          />
          {canEdit && (
            <div className="flex gap-2">
              <Button
                disabled={save.isPending}
                onClick={() => {
                  save.reset();
                  setConfirming(true);
                }}
              >
                Save permissions
              </Button>
              <Button
                variant="outline"
                disabled={!dirty || save.isPending}
                onClick={() => setValue(initial)}
              >
                Reset
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => !save.isPending && setConfirming(open)}
        title="Replace application assignments?"
        description={
          <>
            <p>
              ChirpStack v4.20.2 saves a membership by replacing all of{" "}
              <strong className="text-foreground">{member.email}</strong>
              &apos;s application assignments in {tenantName}, and it cannot
              report the current ones. Any existing assignment not listed here
              is removed.
            </p>
            <p className="font-medium text-foreground">
              After saving, the member will have:
            </p>
            {value.applications.length === 0 ? (
              <p>No application assignments.</p>
            ) : (
              <ul className="list-disc pl-5">
                {value.applications.map((link) => (
                  <li key={link.applicationId}>
                    <ApplicationName
                      tenantId={tenantId}
                      id={link.applicationId}
                    />{" "}
                    ({link.isReadOnly ? "read only" : "can edit"})
                  </li>
                ))}
              </ul>
            )}
          </>
        }
        confirmText="replace"
        confirmLabel="Replace and save"
        pending={save.isPending}
        error={<MutationError error={save.error} />}
        onConfirm={() => save.mutate()}
      />
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Remove this member?"
        description={
          <>
            <p>
              <strong className="text-foreground">{member.email}</strong> loses
              access to {tenantName}. Their ChirpStack account is not deleted.
            </p>
            {isSelf && (
              <p className="text-destructive">
                This is your own membership. You will lose access to this
                tenant.
              </p>
            )}
          </>
        }
        confirmLabel="Remove member"
        pending={remove.isPending}
        error={<MutationError error={remove.error} />}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function ApplicationName({ tenantId, id }: { tenantId: string; id: string }) {
  const options = useQuery(optionsQuery(tenantId, "applications", ""));
  const name = options.data?.items.find((item) => item.id === id)?.name;
  return name ?? <span className="font-mono text-xs">{id}</span>;
}
