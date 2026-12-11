// The global profile library: global device profiles and the vendor device
// catalog ChirpStack imports. Every signed-in user can browse it; under a
// tenant (`/tenants/:tenantId/device-profiles/templates`) device
// administrators copy a profile into that tenant (ADR 050).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ProfileVendor } from "@bytecraft/shared";
import { Boxes, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Pager } from "@/components/data/Pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { tenantAccess } from "@/lib/access";
import { api } from "@/lib/api";
import {
  catalogDeviceQuery,
  catalogDevicesQuery,
  keys,
  profileRoute,
  profilesQuery,
  tenantQuery,
  useMe,
  vendorQuery,
  vendorsQuery,
} from "@/lib/queries";
import { MutationError } from "@/features/forms/MutationError";
import { PageHeader } from "@/features/shell/PageHeader";
import { QueryFailure } from "@/features/status/states";
import { CopyProfileButton } from "./CopyProfileDialog";
import { ProfileTable } from "./ProfileTable";
import { SearchForm, StaleNotice, useListParams } from "./ProfilesPage";

const PAGE_SIZE = 25;

/** Keeps the tenant a copy would go to when moving around the library. */
const withTenant = (path: string, tenantId: string | undefined) =>
  tenantId
    ? `${path}${path.includes("?") ? "&" : "?"}tenant=${tenantId}`
    : path;

function useCopyTarget() {
  const { tenantId: routeTenant } = useParams();
  const { params } = useListParams();
  const tenantId = routeTenant ?? params.get("tenant") ?? undefined;
  const { data: me } = useMe();
  const tenant = useQuery({
    ...tenantQuery(tenantId ?? ""),
    enabled: Boolean(tenantId),
  });
  const canCopy = Boolean(
    tenantId && me && tenantAccess(me, tenantId).deviceAdmin,
  );
  return { tenantId, tenantName: tenant.data?.name, canCopy };
}

function libraryCrumbs(
  tenantId: string | undefined,
  tenantName: string | undefined,
  tail: { label: string; to?: string }[],
) {
  return tenantId
    ? [
        { label: "Tenants", to: "/tenants" },
        { label: tenantName ?? "Tenant", to: `/tenants/${tenantId}` },
        {
          label: "Device profiles",
          to: `/tenants/${tenantId}/device-profiles`,
        },
        {
          label: "Profile library",
          to: `/tenants/${tenantId}/device-profiles/templates`,
        },
        ...tail,
      ]
    : [{ label: "Profile library", to: "/device-profiles/global" }, ...tail];
}

/** Global device profiles, optionally of one catalog device. */
export function LibraryPage() {
  const { data: me } = useMe();
  const { tenantId, tenantName, canCopy } = useCopyTarget();
  const { params, search, offset, update } = useListParams();
  const deviceId = params.get("device") ?? undefined;
  const vendorId = params.get("vendor") ?? undefined;
  const profiles = useQuery(profilesQuery(null, { search, offset, deviceId }));
  const device = useQuery({
    ...catalogDeviceQuery(vendorId ?? "", deviceId ?? ""),
    enabled: Boolean(vendorId && deviceId),
  });
  if (!me) return null;
  const data = profiles.data;
  const catalogPath = withTenant("/device-profiles/catalog", tenantId);

  return (
    <>
      <PageHeader
        crumbs={libraryCrumbs(
          tenantId,
          tenantName,
          [{ label: deviceId ? "Catalog device" : "Global profiles" }].slice(
            tenantId && !deviceId ? 1 : 0,
          ),
        )}
        title="Profile library"
        description={
          tenantId
            ? "Global device profiles every tenant can use. Copy one to get an editable profile in this tenant."
            : "Global device profiles every tenant can read and copy, including those ChirpStack imported from its vendor device catalog."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to={catalogPath}>
                <Boxes /> Browse vendors
              </Link>
            </Button>
            {me.user.isAdmin && !tenantId && (
              <Button asChild>
                <Link to="/device-profiles/global/new">
                  <Plus /> Add library profile
                </Link>
              </Button>
            )}
          </div>
        }
      />
      {deviceId && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Catalog device:</span>
          <Badge variant="secondary">
            {device.data?.name ?? "Selected device"}
          </Badge>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              update({
                device: undefined,
                vendor: undefined,
                offset: undefined,
              })
            }
          >
            <X /> Show all
          </Button>
        </div>
      )}
      <SearchForm
        id="library-search"
        label="Search global device profiles"
        placeholder="Search by profile, vendor or device"
        search={search}
        onSearch={(q) => update({ q, offset: undefined })}
      />
      <StaleNotice show={profiles.isError && Boolean(data)} />
      {profiles.isError && !data ? (
        <QueryFailure
          error={profiles.error}
          onRetry={() => void profiles.refetch()}
        />
      ) : (
        <>
          <ProfileTable
            label="Global device profiles"
            items={data?.items}
            showCatalog
            href={(profile) =>
              withTenant(profileRoute(null, profile.id), tenantId)
            }
            {...(canCopy &&
              tenantId && {
                action: (profile) => (
                  <CopyProfileButton tenantId={tenantId} profile={profile} />
                ),
              })}
          />
          {data && data.items.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {search || deviceId
                ? "No global profiles match."
                : "There are no global device profiles. A global administrator can add one, or import a device catalog into ChirpStack."}
            </p>
          )}
          {data && (
            <Pager
              offset={offset}
              limit={PAGE_SIZE}
              shown={data.items.length}
              total={data.totalCount}
              fetching={profiles.isFetching}
              onPage={(next) =>
                update({ offset: next ? String(next) : undefined })
              }
              onRefresh={() => void profiles.refetch()}
            />
          )}
        </>
      )}
    </>
  );
}

/** Vendors of the device catalog. */
export function VendorsPage() {
  const { tenantId, tenantName } = useCopyTarget();
  const { offset, update } = useListParams();
  const vendors = useQuery(vendorsQuery(offset));
  const data = vendors.data;
  return (
    <>
      <PageHeader
        crumbs={libraryCrumbs(tenantId, tenantName, [{ label: "Vendors" }])}
        title="Device catalog vendors"
        description="Vendors and devices ChirpStack imported from a device-profile repository. Read-only here; catalog imports are done on the ChirpStack server."
      />
      {vendors.isError && !data ? (
        <QueryFailure
          error={vendors.error}
          onRetry={() => void vendors.refetch()}
        />
      ) : (
        <>
          <Table label="Vendors">
            <TableHeader>
              <TableRow>
                <TableHead>Vendor</TableHead>
                <TableHead>LoRa Alliance vendor ID</TableHead>
                <TableHead>OUIs</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data &&
                Array.from({ length: 3 }, (_, index) => (
                  <TableRow key={index}>
                    {Array.from({ length: 3 }, (_, cell) => (
                      <TableCell key={cell}>
                        <Skeleton className="h-4 w-24" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              {data?.items.map((vendor) => (
                <TableRow key={vendor.id}>
                  <TableCell className="font-medium">
                    <Link
                      to={withTenant(
                        `/device-profiles/catalog/${vendor.id}`,
                        tenantId,
                      )}
                      className="text-primary hover:underline"
                    >
                      {vendor.name}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {vendor.vendorId}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {vendor.ouis.join(", ") || "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data && data.items.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              The catalog is empty. A server operator can import a
              device-profile repository with ChirpStack&apos;s
              import-device-profiles command.
            </p>
          )}
          {data && (
            <Pager
              offset={offset}
              limit={PAGE_SIZE}
              shown={data.items.length}
              total={data.totalCount}
              fetching={vendors.isFetching}
              onPage={(next) =>
                update({ offset: next ? String(next) : undefined })
              }
              onRefresh={() => void vendors.refetch()}
            />
          )}
        </>
      )}
    </>
  );
}

/** One vendor and its catalog devices; global administrators may delete. */
export function VendorPage() {
  const { vendorId = "" } = useParams();
  const { data: me } = useMe();
  const { tenantId, tenantName } = useCopyTarget();
  const { offset, update } = useListParams();
  const vendor = useQuery(vendorQuery(vendorId));
  const devices = useQuery(catalogDevicesQuery(vendorId, offset));
  if (!me) return null;
  if (vendor.isError) {
    return (
      <QueryFailure
        error={vendor.error}
        onRetry={() => void vendor.refetch()}
      />
    );
  }
  const data = devices.data;
  const admin = me.user.isAdmin;
  const vendorsPath = withTenant("/device-profiles/catalog", tenantId);
  return (
    <>
      <PageHeader
        crumbs={libraryCrumbs(tenantId, tenantName, [
          { label: "Vendors", to: vendorsPath },
          { label: vendor.data?.name ?? "Vendor" },
        ])}
        title={vendor.data?.name ?? "Vendor"}
        description="Devices of this vendor. Open one to see the global profiles ChirpStack imported for it."
        actions={
          admin &&
          vendor.data && (
            <DeleteCatalogEntry
              kind="vendor"
              name={vendor.data.name}
              path={`/api/v1/profile-vendors/${vendorId}`}
              after={vendorsPath}
            />
          )
        }
      />
      {vendor.data && <VendorFacts vendor={vendor.data} />}
      {devices.isError && !data ? (
        <QueryFailure
          error={devices.error}
          onRetry={() => void devices.refetch()}
        />
      ) : (
        <>
          <Table label="Catalog devices">
            <TableHeader>
              <TableRow>
                <TableHead>Device</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data && (
                <TableRow>
                  <TableCell colSpan={2}>
                    <Skeleton className="h-4 w-40" />
                  </TableCell>
                </TableRow>
              )}
              {data?.items.map((device) => (
                <TableRow key={device.id}>
                  <TableCell className="font-medium">
                    <Link
                      to={withTenant(
                        `/device-profiles/global?vendor=${vendorId}&device=${device.id}`,
                        tenantId,
                      )}
                      className="text-primary hover:underline"
                    >
                      {device.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right">
                    {admin && (
                      <DeleteCatalogEntry
                        kind="device"
                        name={device.name}
                        path={`/api/v1/profile-vendors/${vendorId}/devices/${device.id}`}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data && data.items.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              This vendor has no devices in the catalog.
            </p>
          )}
          {data && (
            <Pager
              offset={offset}
              limit={PAGE_SIZE}
              shown={data.items.length}
              total={data.totalCount}
              fetching={devices.isFetching}
              onPage={(next) =>
                update({ offset: next ? String(next) : undefined })
              }
              onRefresh={() => void devices.refetch()}
            />
          )}
        </>
      )}
    </>
  );
}

function VendorFacts({ vendor }: { vendor: ProfileVendor }) {
  const metadata = Object.entries(vendor.metadata);
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Vendor</CardTitle>
        <CardDescription>As imported by ChirpStack.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-2 text-sm sm:grid-cols-[12rem_1fr]">
          <dt className="text-muted-foreground">LoRa Alliance vendor ID</dt>
          <dd className="font-mono">{vendor.vendorId}</dd>
          <dt className="text-muted-foreground">OUIs</dt>
          <dd className="font-mono">{vendor.ouis.join(", ") || "—"}</dd>
          {metadata.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-muted-foreground">{key}</dt>
              <dd className="font-mono text-xs">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/** Deleting catalog data cascades to profiles and devices (ADR 052). */
function DeleteCatalogEntry({
  kind,
  name,
  path,
  after,
}: {
  kind: "vendor" | "device";
  name: string;
  path: string;
  after?: string;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api(path, { method: "DELETE" }),
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: keys.catalog });
      void queryClient.invalidateQueries({ queryKey: keys.profiles(null) });
      if (after) void navigate(after, { replace: true });
    },
  });
  return (
    <>
      <Button
        variant="outline"
        size={kind === "device" ? "sm" : "default"}
        className="text-destructive"
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        <Trash2 /> Delete
        {kind === "device" && <span className="sr-only"> {name}</span>}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete this catalog ${kind}?`}
        description={
          <>
            <p>
              ChirpStack deletes{" "}
              <strong className="text-foreground">{name}</strong>
              {kind === "vendor" ? ", its devices," : ""} and the global
              profiles imported for {kind === "vendor" ? "them" : "it"}.{" "}
              <strong className="text-foreground">
                Devices in any tenant that use those profiles are deleted too.
              </strong>{" "}
              Tenant copies are not affected.
            </p>
            <p role="note">
              ByteCraft cannot show how many devices will be deleted: ChirpStack
              only lists devices per application, and devices in other tenants
              are not visible here.
            </p>
            <p>
              This cannot be undone. A new import restores only the catalog.
            </p>
          </>
        }
        confirmText={name}
        confirmLabel={`Delete ${kind}`}
        pending={remove.isPending}
        error={<MutationError error={remove.error} />}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
