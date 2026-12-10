import { useQuery } from "@tanstack/react-query";
import { Plus, Search, X } from "lucide-react";
import { useDeferredValue, useState } from "react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { optionsQuery } from "@/lib/queries";

export type Permissions = {
  isAdmin: boolean;
  isDeviceAdmin: boolean;
  isGatewayAdmin: boolean;
  applications: { applicationId: string; isReadOnly: boolean }[];
  deviceProfiles: { deviceProfileId: string }[];
};

export const noPermissions: Permissions = {
  isAdmin: false,
  isDeviceAdmin: false,
  isGatewayAdmin: false,
  applications: [],
  deviceProfiles: [],
};

/** Labels for ChirpStack's membership flags; no invented roles. */
export function memberRoles(
  member: Pick<Permissions, "isAdmin" | "isDeviceAdmin" | "isGatewayAdmin">,
) {
  if (member.isAdmin) return ["Tenant administrator"];
  const roles: string[] = [];
  if (member.isGatewayAdmin) roles.push("Gateway administrator");
  if (member.isDeviceAdmin) roles.push("Device administrator");
  return roles.length ? roles : ["Tenant user"];
}

const flags = [
  {
    key: "isAdmin",
    label: "Tenant administrator",
    description:
      "Full control of the tenant, including its users and API keys.",
  },
  {
    key: "isGatewayAdmin",
    label: "Gateway administrator",
    description: "Can create, edit and delete the tenant's gateways.",
  },
  {
    key: "isDeviceAdmin",
    label: "Device administrator",
    description: "Can manage applications, devices and device profiles.",
  },
] as const;

type Kind = "applications" | "device-profiles";

function LinkPicker({
  tenantId,
  kind,
  exclude,
  onAdd,
}: {
  tenantId: string;
  kind: Kind;
  exclude: Set<string>;
  onAdd: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search.trim());
  const options = useQuery(optionsQuery(tenantId, kind, deferred));
  const noun = kind === "applications" ? "application" : "device profile";
  const available =
    options.data?.items.filter((item) => !exclude.has(item.id)) ?? [];
  return (
    <div className="space-y-2 rounded-lg border border-dashed p-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground"
          aria-hidden="true"
        />
        <label htmlFor={`${kind}-search`} className="sr-only">
          Search {noun}s
        </label>
        <Input
          id={`${kind}-search`}
          className="pl-8"
          placeholder={`Search ${noun}s`}
          value={search}
          maxLength={100}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {options.isError ? (
        <p className="text-xs text-destructive">
          The {noun}s could not be loaded.
        </p>
      ) : options.isPending ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : available.length === 0 ? (
        <p className="text-xs text-muted-foreground">No {noun}s to add.</p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {available.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2 text-sm"
            >
              <span className="truncate">{item.name}</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onAdd(item.id)}
              >
                <Plus /> Add<span className="sr-only"> {item.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function useNames(tenantId: string, kind: Kind) {
  const options = useQuery(optionsQuery(tenantId, kind, ""));
  return new Map(options.data?.items.map((item) => [item.id, item.name]));
}

/** Membership flags plus specific application and device profile links. */
export function PermissionsEditor({
  tenantId,
  value,
  onChange,
  disabled = false,
  applicationNotice,
}: {
  tenantId: string;
  value: Permissions;
  onChange: (value: Permissions) => void;
  disabled?: boolean;
  /** Shown above the application links, e.g. the ADR 042 replacement warning. */
  applicationNotice?: ReactNode;
}) {
  const appNames = useNames(tenantId, "applications");
  const profileNames = useNames(tenantId, "device-profiles");
  const [picking, setPicking] = useState<Kind | null>(null);
  return (
    <div className="space-y-5">
      <fieldset className="space-y-2" disabled={disabled}>
        <legend className="mb-2 text-sm font-medium">Tenant permissions</legend>
        {flags.map((flag) => {
          const implied = flag.key !== "isAdmin" && value.isAdmin;
          return (
            <div
              key={flag.key}
              className="flex items-start gap-3 rounded-lg border px-3 py-2.5"
            >
              <Checkbox
                id={flag.key}
                className="mt-0.5"
                disabled={disabled || implied}
                checked={value[flag.key] || implied}
                onCheckedChange={(checked) =>
                  onChange({ ...value, [flag.key]: checked === true })
                }
              />
              <div className="space-y-0.5">
                <Label htmlFor={flag.key}>{flag.label}</Label>
                <p className="text-xs text-muted-foreground">
                  {flag.description}
                  {implied && " Included by tenant administrator."}
                </p>
              </div>
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">
          With no flag set, the member can view the tenant&apos;s gateways and
          device profiles.
        </p>
      </fieldset>

      <fieldset className="space-y-2" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium">
          Specific applications
        </legend>
        <p className="text-xs text-muted-foreground">
          Grants access to individual applications without device administrator
          rights.
        </p>
        {applicationNotice}
        {value.applications.length > 0 && (
          <ul className="space-y-1.5">
            {value.applications.map((link) => (
              <li
                key={link.applicationId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate">
                  {appNames.get(link.applicationId) ?? (
                    <span className="font-mono text-xs">
                      {link.applicationId}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-xs">
                    <Switch
                      checked={!link.isReadOnly}
                      disabled={disabled}
                      onCheckedChange={(write) =>
                        onChange({
                          ...value,
                          applications: value.applications.map((item) =>
                            item.applicationId === link.applicationId
                              ? { ...item, isReadOnly: !write }
                              : item,
                          ),
                        })
                      }
                    />
                    {link.isReadOnly ? "Read only" : "Can edit"}
                  </label>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    disabled={disabled}
                    onClick={() =>
                      onChange({
                        ...value,
                        applications: value.applications.filter(
                          (item) => item.applicationId !== link.applicationId,
                        ),
                      })
                    }
                  >
                    <X />
                    <span className="sr-only">Remove application link</span>
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {!disabled &&
          (picking === "applications" ? (
            <LinkPicker
              tenantId={tenantId}
              kind="applications"
              exclude={
                new Set(value.applications.map((link) => link.applicationId))
              }
              onAdd={(applicationId) =>
                onChange({
                  ...value,
                  applications: [
                    ...value.applications,
                    { applicationId, isReadOnly: true },
                  ],
                })
              }
            />
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={value.applications.length >= 100}
              onClick={() => setPicking("applications")}
            >
              <Plus /> Link application
            </Button>
          ))}
      </fieldset>

      <fieldset className="space-y-2" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium">
          Specific device profiles
        </legend>
        <p className="text-xs text-muted-foreground">
          Lets the member edit individual device profiles.
        </p>
        {value.deviceProfiles.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {value.deviceProfiles.map((link) => (
              <li key={link.deviceProfileId}>
                <Badge variant="secondary" className="gap-1 py-1 pl-2 pr-1">
                  {profileNames.get(link.deviceProfileId) ??
                    link.deviceProfileId}
                  {!disabled && (
                    <button
                      type="button"
                      className="rounded-sm p-0.5 hover:bg-background/60"
                      onClick={() =>
                        onChange({
                          ...value,
                          deviceProfiles: value.deviceProfiles.filter(
                            (item) =>
                              item.deviceProfileId !== link.deviceProfileId,
                          ),
                        })
                      }
                    >
                      <X />
                      <span className="sr-only">
                        Remove device profile link
                      </span>
                    </button>
                  )}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        {!disabled &&
          (picking === "device-profiles" ? (
            <LinkPicker
              tenantId={tenantId}
              kind="device-profiles"
              exclude={
                new Set(
                  value.deviceProfiles.map((link) => link.deviceProfileId),
                )
              }
              onAdd={(deviceProfileId) =>
                onChange({
                  ...value,
                  deviceProfiles: [
                    ...value.deviceProfiles,
                    { deviceProfileId },
                  ],
                })
              }
            />
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={value.deviceProfiles.length >= 100}
              onClick={() => setPicking("device-profiles")}
            >
              <Plus /> Link device profile
            </Button>
          ))}
      </fieldset>
    </div>
  );
}
