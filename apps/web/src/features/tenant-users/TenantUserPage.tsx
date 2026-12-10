import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { tenantUserDetail } from "@bytecraft/shared";
import {
  CircleCheck,
  LoaderCircle,
  TriangleAlert,
  UserMinus,
} from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Alert, AlertTitle } from "@/components/ui/alert";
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
import { keys, tenantQuery, tenantUserQuery, useMe } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { MutationError } from "@/features/forms/MutationError";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { PermissionsEditor } from "./PermissionsEditor";
import type { Permissions } from "./PermissionsEditor";

const pick = (value: Permissions): Permissions => ({
  isAdmin: value.isAdmin,
  isDeviceAdmin: value.isDeviceAdmin,
  isGatewayAdmin: value.isGatewayAdmin,
  applications: value.applications,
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
  member: Permissions & {
    userId: string;
    email: string;
    createdAt: string | null;
  };
  canEdit: boolean;
  isSelf: boolean;
}) {
  const initial = pick(member);
  const [value, setValue] = useState(initial);
  const [removing, setRemoving] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  const base = `/api/v1/tenants/${tenantId}/users/${member.userId}`;

  const save = useMutation({
    mutationFn: () =>
      api(base, { method: "PATCH", body: value, schema: tenantUserDetail }),
    onSuccess: (updated) => {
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
          <MutationError error={save.error} />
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
          />
          {canEdit && (
            <div className="flex gap-2">
              <Button
                disabled={!dirty || save.isPending}
                onClick={() => save.mutate()}
              >
                {save.isPending && <LoaderCircle className="animate-spin" />}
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
