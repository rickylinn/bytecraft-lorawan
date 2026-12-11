import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { deviceCreated, deviceInput, devicePatch } from "@bytecraft/shared";
import type { DeviceDetail } from "@bytecraft/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/features/forms/Field";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import { PageHeader } from "@/features/shell/PageHeader";
import {
  AccessDenied,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";
import { api } from "@/lib/api";
import {
  applicationQuery,
  applicationsQuery,
  applicationUsageQuery,
  profilesQuery,
  useMe,
} from "@/lib/queries";
import { applicationRights } from "@/features/applications/rights";
import { confirmed, useDeviceAction } from "./DeviceAction";
import { DeviceProvisioning } from "./DeviceProvisioning";
import { deviceQuery, useDeviceScope } from "./deviceQueries";
import type { DeviceScope } from "./deviceQueries";

export function DeviceFormPage() {
  const scope = useDeviceScope();
  const parent = useQuery(
    applicationQuery(scope.tenantId, scope.applicationId),
  );
  const entry = useQuery(deviceQuery(scope));
  if (parent.isPending || scope.roleLoading || (scope.eui && entry.isPending))
    return <PageSkeleton />;
  if (parent.isError)
    return (
      <QueryFailure
        error={parent.error}
        onRetry={() => void parent.refetch()}
      />
    );
  if (scope.eui && entry.isError)
    return (
      <QueryFailure error={entry.error} onRetry={() => void entry.refetch()} />
    );
  if (!scope.canWrite) return <AccessDenied />;
  return <DeviceForm key={scope.path} scope={scope} entry={entry.data} />;
}

type Row = { id: number; key: string; value: string };

function MapEditor({
  label,
  rows,
  onChange,
  secret = false,
}: {
  label: string;
  rows: Row[];
  onChange: (rows: Row[]) => void;
  secret?: boolean;
}) {
  function edit(id: number, field: "key" | "value", value: string) {
    onChange(
      rows.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }

  return (
    <div className="space-y-2">
      {rows.map((row, index) => (
        <div
          key={row.id}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2"
        >
          <Input
            aria-label={`${label} ${index + 1} name`}
            placeholder="Name"
            value={row.key}
            maxLength={100}
            onChange={(event) => edit(row.id, "key", event.target.value)}
          />
          <Input
            aria-label={`${label} ${index + 1} value`}
            placeholder="Value"
            value={row.value}
            type={secret ? "password" : "text"}
            autoComplete="off"
            spellCheck={false}
            maxLength={secret ? 4096 : 255}
            onChange={(event) => edit(row.id, "value", event.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => onChange(rows.filter((item) => item.id !== row.id))}
            aria-label={`Remove ${label.toLowerCase()} ${index + 1} row`}
          >
            Remove
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={rows.length >= 50}
        onClick={() =>
          onChange([
            ...rows,
            {
              id: Math.max(0, ...rows.map((row) => row.id)) + 1,
              key: "",
              value: "",
            },
          ])
        }
      >
        Add {label.toLowerCase()}
      </Button>
    </div>
  );
}

function readRows(rows: Row[]) {
  const names = rows.map((row) => row.key.trim());
  if (names.some((key) => !key) || new Set(names).size !== names.length)
    return undefined;
  return Object.fromEntries(rows.map((row) => [row.key.trim(), row.value]));
}

function DeviceForm({
  scope,
  entry,
}: {
  scope: DeviceScope;
  entry: DeviceDetail | undefined;
}) {
  const [tags, setTags] = useState<Row[]>(() =>
    Object.entries(entry?.tags ?? {}).map(([key, value], id) => ({
      key,
      value,
      id,
    })),
  );
  const [variables, setVariables] = useState<Row[]>([]);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState<string>();
  const [profileId, setProfileId] = useState(entry?.deviceProfileId ?? "");
  const [scannedProfile, setScannedProfile] = useState<{
    id: string;
    name: string;
  }>();
  const [deviceIdentifier, setDeviceIdentifier] = useState(entry?.devEui ?? "");
  const [joinIdentifier, setJoinIdentifier] = useState(entry?.joinEui ?? "");
  const [deviceName, setDeviceName] = useState(entry?.name ?? "");
  const [provisioningStatus, setProvisioningStatus] = useState("");
  const [global, setGlobal] = useState(false);
  const [profileSearch, setProfileSearch] = useState("");
  const [appSearch, setAppSearch] = useState("");
  const navigate = useNavigate();
  const cache = useQueryClient();
  const action = useDeviceAction();
  const profiles = useQuery(
    profilesQuery(global ? null : scope.tenantId, {
      search: profileSearch,
      offset: 0,
    }),
  );
  const { data: me } = useMe();
  const apps = useQuery({
    ...applicationsQuery(scope.tenantId, { search: appSearch, offset: 0 }),
    enabled: Boolean(entry),
  });
  const candidates = apps.data?.items.filter(
    (app) =>
      app.id !== scope.applicationId &&
      applicationRights(me, scope.tenantId, app.id).edit,
  );
  const cancel = entry ? scope.href : scope.listHref;

  useEffect(() => {
    if (saved) void navigate(saved, { replace: true });
  }, [navigate, saved]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action.busy) return;
    const form = new FormData(event.currentTarget);
    const tagsChanged =
      JSON.stringify(tags.map(({ key, value }) => [key, value])) !==
      JSON.stringify(Object.entries(entry?.tags ?? {}));
    const tagValues = tagsChanged ? readRows(tags) : (entry?.tags ?? {});
    const values = readRows(variables);
    if (!tagValues || !values) {
      setErrors(["Enter distinct names for tags and variables."]);
      return;
    }
    const fields = {
      name: deviceName,
      description: String(form.get("description") ?? ""),
      deviceProfileId: profileId,
      joinEui: joinIdentifier,
      skipFcntCheck: form.has("skipFcntCheck"),
      isDisabled: form.has("isDisabled"),
      tags: tagValues,
    };
    const destination = String(
      form.get("applicationId") ?? scope.applicationId,
    );
    const dest = `/tenants/${scope.tenantId}/applications/${destination}/devices`;
    const removeVariables = form.getAll("removeVariables").map(String);
    if (removeVariables.some((key) => Object.hasOwn(values, key))) {
      setErrors([
        "A variable cannot be replaced and removed in the same edit.",
      ]);
      return;
    }
    setErrors([]);

    async function complete(devEui: string) {
      setDirty(false);
      setVariables([]);
      setSaved(`${dest}/${devEui}`);
      void cache.invalidateQueries({ queryKey: ["devices"] });
      void cache.invalidateQueries({ queryKey: ["device", scope.path] });
      void cache.invalidateQueries({
        queryKey: applicationUsageQuery(scope.tenantId, scope.applicationId)
          .queryKey,
      });
      if (destination !== scope.applicationId) {
        void cache.invalidateQueries({
          queryKey: applicationUsageQuery(scope.tenantId, destination).queryKey,
        });
      }
    }

    if (!entry) {
      const input = deviceInput.safeParse({
        ...fields,
        devEui: deviceIdentifier,
        variables: values,
      });
      if (!input.success) {
        setErrors(input.error.issues.map((issue) => issue.message));
        return;
      }
      const create = async () => {
        await api(scope.listPath, {
          method: "POST",
          body: fields.skipFcntCheck
            ? { ...input.data, ...confirmed }
            : input.data,
          schema: deviceCreated,
        });
        await complete(input.data.devEui);
      };
      if (fields.skipFcntCheck) {
        action.ask({
          label: "Register with frame-counter checks disabled",
          description:
            "Disabling frame-counter checks weakens replay protection for this device.",
          run: create,
        });
      } else {
        void action.run(create);
      }
      return;
    }

    const updated = Object.fromEntries(
      Object.entries(fields).filter(
        ([key, value]) =>
          JSON.stringify(value) !==
          JSON.stringify(entry[key as keyof typeof fields]),
      ),
    );
    const disruptive =
      destination !== scope.applicationId ||
      "isDisabled" in updated ||
      "deviceProfileId" in updated ||
      "skipFcntCheck" in updated ||
      removeVariables.length > 0;
    const patch = {
      ...updated,
      ...(destination !== scope.applicationId && {
        applicationId: destination,
      }),
      ...(removeVariables.length > 0 && { removeVariables }),
      ...(Object.keys(values).length > 0 && { setVariables: values }),
    };
    if (!Object.keys(patch).length) {
      void complete(entry.devEui);
      return;
    }
    const parsed = devicePatch.safeParse({ ...patch, ...confirmed });
    if (!parsed.success) {
      setErrors(parsed.error.issues.map((issue) => issue.message));
      return;
    }
    const save = async () => {
      await api(scope.path, { method: "PATCH", body: parsed.data });
      await complete(entry.devEui);
    };
    if (disruptive) {
      action.ask({
        label: "Apply device changes",
        description:
          "Application, profile, enabled state, frame-counter settings and removed variables can affect device processing. Review your changes before continuing.",
        run: save,
      });
    } else {
      void action.run(save);
    }
  }

  return (
    <>
      <UnsavedChangesGuard dirty={dirty} />
      <PageHeader
        title={entry ? `Edit ${entry.name}` : "Register device"}
        crumbs={[
          { label: "Devices", to: scope.listHref },
          ...(entry ? [{ label: entry.name, to: cancel }] : []),
          { label: entry ? "Edit" : "Register" },
        ]}
      />
      {action.feedback}
      <form
        className="max-w-3xl space-y-4"
        onSubmit={submit}
        onChange={() => setDirty(true)}
        autoComplete="off"
      >
        {errors.length > 0 && (
          <ul role="alert" className="text-sm text-destructive">
            {errors.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Device configuration</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {!entry && (
              <div className="space-y-2 sm:col-span-2">
                <DeviceProvisioning
                  onApply={(scanned) => {
                    setDeviceIdentifier(scanned.devEui);
                    setJoinIdentifier(scanned.joinEui);
                    setDeviceName((value) => value || scanned.devEui);
                    setScannedProfile(scanned.profile);
                    if (scanned.profile) {
                      setProfileId(scanned.profile.id);
                      setGlobal(true);
                      setProfileSearch("");
                    }
                    setProvisioningStatus(
                      scanned.profile
                        ? "Identifiers and catalog profile imported."
                        : "Identifiers imported. Choose a device profile.",
                    );
                    setDirty(true);
                  }}
                />
                {provisioningStatus && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {provisioningStatus}
                  </p>
                )}
              </div>
            )}
            <Field id="device-name" label="Name" required>
              <Input
                id="device-name"
                name="name"
                value={deviceName}
                onChange={(event) => setDeviceName(event.target.value)}
                required
                maxLength={100}
              />
            </Field>
            <Field id="device-eui" label="DevEUI" required>
              <Input
                id="device-eui"
                name="devEui"
                value={deviceIdentifier}
                onChange={(event) => setDeviceIdentifier(event.target.value)}
                readOnly={Boolean(entry)}
                spellCheck={false}
                required
                minLength={16}
                maxLength={16}
                pattern="[a-fA-F0-9]{16}"
                className="font-mono"
              />
            </Field>
            <Field id="device-join-eui" label="JoinEUI">
              <Input
                id="device-join-eui"
                name="joinEui"
                value={joinIdentifier}
                onChange={(event) => setJoinIdentifier(event.target.value)}
                spellCheck={false}
                maxLength={16}
                pattern="[a-fA-F0-9]{16}"
                className="font-mono"
              />
            </Field>
            <Field id="device-description" label="Description">
              <Textarea
                id="device-description"
                name="description"
                defaultValue={entry?.description}
                maxLength={2000}
              />
            </Field>
            <div className="space-y-3 sm:col-span-2">
              <Field id="profile-source" label="Profile library">
                <NativeSelect
                  id="profile-source"
                  value={global ? "global" : "tenant"}
                  onChange={(event) =>
                    setGlobal(event.target.value === "global")
                  }
                >
                  <option value="tenant">Tenant profiles</option>
                  <option value="global">Global profiles</option>
                </NativeSelect>
              </Field>
              <Input
                aria-label="Find a device profile"
                placeholder="Filter profiles by name"
                value={profileSearch}
                maxLength={100}
                onChange={(event) => setProfileSearch(event.target.value)}
              />
              <Field id="device-profile" label="Device profile" required>
                <NativeSelect
                  id="device-profile"
                  value={profileId}
                  required
                  onChange={(event) => setProfileId(event.target.value)}
                >
                  <option value="">Choose a device profile</option>
                  {profileId &&
                    !profiles.data?.items.some(
                      (item) => item.id === profileId,
                    ) && (
                      <option value={profileId}>
                        {entry?.deviceProfileId === profileId
                          ? entry.deviceProfileName
                          : scannedProfile?.id === profileId
                            ? scannedProfile.name
                            : "Selected profile"}
                      </option>
                    )}
                  {profiles.data?.items.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              {profiles.isFetching && (
                <p role="status" className="text-sm text-muted-foreground">
                  Loading profiles…
                </p>
              )}
              {profiles.isError && (
                <QueryFailure
                  error={profiles.error}
                  onRetry={() => void profiles.refetch()}
                />
              )}
            </div>
            {entry && (
              <div className="space-y-3 sm:col-span-2">
                <Input
                  aria-label="Find a destination application"
                  placeholder="Filter applications by name"
                  value={appSearch}
                  maxLength={100}
                  onChange={(event) => setAppSearch(event.target.value)}
                />
                <Field id="device-application" label="Application">
                  <NativeSelect
                    id="device-application"
                    name="applicationId"
                    defaultValue={scope.applicationId}
                  >
                    <option value={scope.applicationId}>
                      Keep current application
                    </option>
                    {candidates?.map((item) => (
                      <option value={item.id} key={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                {apps.isError && (
                  <QueryFailure
                    error={apps.error}
                    onRetry={() => void apps.refetch()}
                  />
                )}
              </div>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="isDisabled"
                defaultChecked={entry?.isDisabled ?? false}
              />{" "}
              Disable device
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="skipFcntCheck"
                defaultChecked={entry?.skipFcntCheck ?? false}
              />{" "}
              Skip frame-counter checks
            </label>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tags</CardTitle>
          </CardHeader>
          <CardContent>
            <MapEditor
              label="Tag"
              rows={tags}
              onChange={(rows) => {
                setTags(rows);
                setDirty(true);
              }}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Variables</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Values are write-only. Enter an existing name to replace its
              value.
            </p>
            {entry?.variableNames.map((name) => (
              <label key={name} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="removeVariables" value={name} />{" "}
                Remove <code>{name}</code>
              </label>
            ))}
            <MapEditor
              label="Variable"
              rows={variables}
              secret
              onChange={(rows) => {
                setVariables(rows);
                setDirty(true);
              }}
            />
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button type="submit" disabled={action.busy}>
            {entry ? "Save changes" : "Register device"}
          </Button>
          <Button asChild variant="outline">
            <Link to={cancel}>Cancel</Link>
          </Button>
        </div>
      </form>
    </>
  );
}
