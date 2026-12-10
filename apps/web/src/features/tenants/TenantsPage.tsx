import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { roleLabels, tenantAccess } from "@/lib/access";
import { tenantsQuery, useMe } from "@/lib/queries";
import { QueryFailure } from "@/features/status/states";
import { PageHeader } from "@/features/shell/PageHeader";

const PAGE_SIZE = 25;

export function TenantsPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const search = (params.get("q") ?? "").slice(0, 100);
  const offset = Math.max(
    0,
    Number.parseInt(params.get("offset") ?? "0", 10) || 0,
  );
  const [draft, setDraft] = useState(search);
  const tenants = useQuery(tenantsQuery(search, offset, PAGE_SIZE));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = new URLSearchParams();
    if (draft.trim()) next.set("q", draft.trim());
    setParams(next);
  };
  const page = (nextOffset: number) => {
    const next = new URLSearchParams(params);
    if (nextOffset) next.set("offset", String(nextOffset));
    else next.delete("offset");
    setParams(next);
  };

  if (!me) return null;
  const data = tenants.data;

  return (
    <>
      <PageHeader
        title="Tenants"
        description={
          me.user.isAdmin
            ? "All tenants on this ChirpStack server."
            : "Tenants your ChirpStack account is a member of."
        }
        actions={
          me.user.isAdmin && (
            <Button asChild>
              <Link to="/tenants/new">
                <Plus /> Create tenant
              </Link>
            </Button>
          )
        }
      />
      <form
        role="search"
        onSubmit={submit}
        className="mb-4 flex max-w-md gap-2"
      >
        <label htmlFor="tenant-search" className="sr-only">
          Search tenants
        </label>
        <Input
          id="tenant-search"
          value={draft}
          maxLength={100}
          placeholder="Search by name"
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" variant="outline">
          <Search /> Search
        </Button>
      </form>

      {tenants.isError && data && (
        <Alert variant="destructive" className="mb-4">
          <TriangleAlert />
          <AlertTitle>
            Refreshing failed; showing the last loaded results.
          </AlertTitle>
        </Alert>
      )}

      {tenants.isError && !data ? (
        <QueryFailure
          error={tenants.error}
          onRetry={() => void tenants.refetch()}
        />
      ) : (
        <>
          <Table label="Tenants">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Tenant ID</TableHead>
                <TableHead>Gateways</TableHead>
                <TableHead>Your role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data &&
                Array.from({ length: 4 }, (_, index) => (
                  <TableRow key={index}>
                    {Array.from({ length: 4 }, (_, cell) => (
                      <TableCell key={cell}>
                        <Skeleton className="h-4 w-32" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              {data?.items.map((tenant) => {
                const roles = roleLabels(tenantAccess(me, tenant.id));
                return (
                  <TableRow key={tenant.id}>
                    <TableCell className="font-medium">
                      <Link
                        to={`/tenants/${tenant.id}`}
                        className="text-primary hover:underline"
                      >
                        {tenant.name}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {tenant.id}
                    </TableCell>
                    <TableCell>
                      {tenant.canHaveGateways ? (
                        <Badge variant="success">Allowed</Badge>
                      ) : (
                        <Badge variant="muted">Not allowed</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {roles.join(", ") || "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {data && data.items.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {search
                ? "No tenants match this search."
                : "Your account is not a member of any tenant. Ask a ChirpStack administrator for access."}
            </p>
          )}
          {data && data.totalCount > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>
                Showing {Math.min(offset + 1, data.totalCount)}–
                {Math.min(offset + data.items.length, data.totalCount)} of{" "}
                {data.totalCount}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={tenants.isFetching}
                  onClick={() => void tenants.refetch()}
                >
                  <RefreshCw /> Refresh
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => page(Math.max(0, offset - PAGE_SIZE))}
                >
                  <ChevronLeft /> Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset + PAGE_SIZE >= data.totalCount}
                  onClick={() => page(offset + PAGE_SIZE)}
                >
                  Next <ChevronRight />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
