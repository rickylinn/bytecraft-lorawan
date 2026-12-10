// One device profile: create, view or edit, for a tenant (owner = tenant ID)
// or the global library (owner = null). Buttons follow the pinned v4.20.2
// rules, but ChirpStack authorizes every write with the user's own token.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createdResponse, deviceProfileDetail } from "@bytecraft/shared";
import type {
  DeviceProfileDetail,
  DeviceProfileInput,
} from "@bytecraft/shared";
import { Info, Library, Lock, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { tenantAccess } from "@/lib/access";
import type { TenantAccess } from "@/lib/access";
import { api } from "@/lib/api";
import {
  keys,
  profilePath,
  profileQuery,
  profileRoute,
  tenantQuery,
  useMe,
} from "@/lib/queries";
import { MutationError } from "@/features/forms/MutationError";
import { PageHeader } from "@/features/shell/PageHeader";
import {
  AccessDenied,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";
import { CopyProfileButton } from "./CopyProfileDialog";
import { ProfileEditor } from "./ProfileEditor";

type Rights = { create: boolean; edit: boolean; remove: boolean };

/** UI hints from the v4.20.2 DeviceProfile(s)Access rules (ADR 048). */
export function profileRights(
  owner: string | null,
  isGlobalAdmin: boolean,
  access: TenantAccess | undefined,
  linkedProfiles: string[],
  id: string | undefined,
): Rights {
  if (owner === null) {
    return {
      create: isGlobalAdmin,
      edit: isGlobalAdmin,
      remove: isGlobalAdmin,
    };
  }
  const deviceAdmin = Boolean(access?.deviceAdmin);
  return {
    create: deviceAdmin,
    // A member linked to this profile may update it, but not delete it.
    edit: deviceAdmin || Boolean(id && linkedProfiles.includes(id)),
    remove: deviceAdmin,
  };
}

export function ProfilePage() {
  const { tenantId, profileId } = useParams();
  const owner = tenantId ?? null;
  const { data: me } = useMe();
  const tenant = useQuery({
    ...tenantQuery(tenantId ?? ""),
    enabled: Boolean(tenantId),
  });
  const profile = useQuery({
    ...profileQuery(owner, profileId ?? ""),
    enabled: Boolean(profileId),
  });
  if (!me) return null;
  const rights = profileRights(
    owner,
    me.user.isAdmin,
    tenantId ? tenantAccess(me, tenantId) : undefined,
    me.deviceProfiles.map((link) => link.deviceProfileId),
    profileId,
  );
  if (!profileId && !rights.create) return <AccessDenied />;
  if (profileId && profile.isPending) return <PageSkeleton />;
  if (profileId && profile.isError) {
    return (
      <QueryFailure
        error={profile.error}
        onRetry={() => void profile.refetch()}
      />
    );
  }
  return (
    <ProfileView
      key={profileId ?? "new"}
      owner={owner}
      ownerName={
        owner === null ? "Profile library" : (tenant.data?.name ?? "Tenant")
      }
      profile={profile.data}
      rights={rights}
    />
  );
}

function ProfileView({
  owner,
  ownerName,
  profile,
  rights,
}: {
  owner: string | null;
  ownerName: string;
  profile: DeviceProfileDetail | undefined;
  rights: Rights;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const { data: me } = useMe();
  const [saved, setSaved] = useState(false);
  const list = profileRoute(owner);
  const readOnly = Boolean(profile) && !rights.edit;
  // Arriving from a tenant's library page offers a copy into that tenant.
  const copyTenant = params.get("tenant");
  const canCopy =
    owner === null &&
    profile &&
    copyTenant &&
    me &&
    tenantAccess(me, copyTenant).deviceAdmin;

  const save = useMutation({
    mutationFn: async (
      body: DeviceProfileInput | Partial<DeviceProfileInput>,
    ) => {
      if (!profile) {
        const created = await api(profilePath(owner), {
          method: "POST",
          body,
          schema: createdResponse,
        });
        return created.id;
      }
      const updated = await api(profilePath(owner, profile.id), {
        method: "PATCH",
        body,
        schema: deviceProfileDetail,
      });
      queryClient.setQueryData(
        profileQuery(owner, profile.id).queryKey,
        updated,
      );
      return updated.id;
    },
    onSuccess: () => {
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: keys.profiles(owner) });
    },
  });

  // Navigate once the unsaved-changes guard has seen `saved`.
  useEffect(() => {
    if (saved && save.data) void navigate(profileRoute(owner, save.data));
  }, [saved, save.data, navigate, owner]);

  const crumbs = [
    ...(owner === null
      ? [{ label: "Profile library", to: "/device-profiles/global" }]
      : [
          { label: "Tenants", to: "/tenants" },
          { label: ownerName, to: `/tenants/${owner}` },
          { label: "Device profiles", to: list },
        ]),
    { label: profile ? profile.name : "Add" },
  ];

  const notices = (
    <>
      {profile?.deviceId && (
        <Alert>
          <Library />
          <AlertTitle>From the vendor device catalog</AlertTitle>
          <AlertDescription>
            Imported by ChirpStack for firmware{" "}
            {profile.firmwareVersion || "(unspecified)"}. Saving keeps this
            catalog link.
          </AlertDescription>
        </Alert>
      )}
      {readOnly && (
        <Alert>
          <Lock />
          <AlertTitle>View only</AlertTitle>
          <AlertDescription>
            {owner === null
              ? "Library profiles are managed by global administrators. Copy one into a tenant to customise it."
              : "Changing this profile needs device-administrator rights in this tenant, or a device-profile link."}
          </AlertDescription>
        </Alert>
      )}
      {profile && !readOnly && !rights.remove && (
        <Alert>
          <Info />
          <AlertTitle>
            You can edit this profile through a device-profile link
          </AlertTitle>
          <AlertDescription>
            Deleting it, or adding profiles, needs device-administrator rights.
          </AlertDescription>
        </Alert>
      )}
    </>
  );

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        title={
          profile
            ? profile.name
            : owner === null
              ? "Add library profile"
              : "Add device profile"
        }
        description={
          owner === null
            ? "A global profile every tenant can read and copy."
            : "Applies to every device that uses this profile."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {canCopy && copyTenant && (
              <CopyProfileButton
                tenantId={copyTenant}
                profile={profile}
                size="default"
              />
            )}
            {profile && rights.remove && (
              <DeleteProfile owner={owner} profile={profile} />
            )}
          </div>
        }
      />
      <ProfileEditor
        profile={profile}
        readOnly={readOnly}
        notice={notices}
        submitLabel={profile ? "Save changes" : "Add device profile"}
        pending={save.isPending}
        error={save.error}
        saved={saved}
        onSubmit={(body) => save.mutate(body)}
        onCancel={() =>
          void navigate(
            copyTenant && owner === null
              ? `/tenants/${copyTenant}/device-profiles/templates`
              : list,
          )
        }
      />
    </>
  );
}

function DeleteProfile({
  owner,
  profile,
}: {
  owner: string | null;
  profile: DeviceProfileDetail;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api(profilePath(owner, profile.id), { method: "DELETE" }),
    onSuccess: () => {
      setOpen(false);
      queryClient.removeQueries({
        queryKey: profileQuery(owner, profile.id).queryKey,
      });
      void queryClient.invalidateQueries({ queryKey: keys.profiles(owner) });
      void navigate(profileRoute(owner), { replace: true });
    },
  });
  return (
    <>
      <Button
        variant="outline"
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
        title="Delete this device profile?"
        description={
          <>
            <p>
              ChirpStack deletes{" "}
              <strong className="text-foreground">{profile.name}</strong>{" "}
              <strong className="text-foreground">
                and every device that uses it
              </strong>
              {owner === null ? ", in every tenant" : ""}, with their keys and
              queued downlinks.
            </p>
            <p>This cannot be undone.</p>
          </>
        }
        confirmText={profile.name}
        confirmLabel="Delete profile and its devices"
        pending={remove.isPending}
        error={<MutationError error={remove.error} />}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
