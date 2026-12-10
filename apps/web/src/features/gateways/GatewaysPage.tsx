import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Plus,
  Search,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Pager, offsetParam } from "@/components/data/Pager";
import { Alert, AlertTitle } from "@/components/ui/alert";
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
import { tenantAccess } from "@/lib/access";
import { gatewaysQuery, tenantQuery, useMe } from "@/lib/queries";
import type { GatewayOrder } from "@/lib/queries";
import { PageHeader } from "@/features/shell/PageHeader";
import { QueryFailure } from "@/features/status/states";
import { GatewayStateBadge, Timestamp, formatLocation } from "./shared";

const PAGE_SIZE = 25;
const ORDERS: GatewayOrder[] = ["name", "gatewayId", "lastSeenAt"];

function SortHeader({
  label,
  column,
  orderBy,
  desc,
  onSort,
}: {
  label: string;
  column: GatewayOrder;
  orderBy: GatewayOrder;
  desc: boolean;
  onSort: (column: GatewayOrder, desc: boolean) => void;
}) {
  const active = orderBy === column;
  const Icon = !active ? ArrowUpDown : desc ? ArrowDown : ArrowUp;
  return (
    <TableHead
      aria-sort={active ? (desc ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={() => onSort(column, active ? !desc : false)}
      >
        {label}
        <Icon className="size-3.5" aria-hidden="true" />
        <span className="sr-only">
          {active
            ? `, sorted ${desc ? "descending" : "ascending"}`
            : ", not sorted"}
        </span>
      </button>
    </TableHead>
  );
}

export function GatewaysPage() {
  const { tenantId = "" } = useParams();
  const { data: me } = useMe();
  const tenant = useQuery(tenantQuery(tenantId));
  const [params, setParams] = useSearchParams();
  const search = (params.get("q") ?? "").slice(0, 100);
  const offset = offsetParam(params);
  const requested = params.get("sort") as GatewayOrder | null;
  const orderBy = requested && ORDERS.includes(requested) ? requested : "name";
  const desc = params.get("desc") === "true";
  const [draft, setDraft] = useState(search);
  const gateways = useQuery(
    gatewaysQuery(tenantId, { search, offset, orderBy, desc }),
  );

  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    update({ q: draft.trim() || undefined, offset: undefined });
  };
  const sort = (column: GatewayOrder, nextDesc: boolean) =>
    update({
      sort: column === "name" ? undefined : column,
      desc: nextDesc ? "true" : undefined,
      offset: undefined,
    });

  if (!me) return null;
  const access = tenantAccess(me, tenantId);
  const data = gateways.data;
  const canCreate =
    access.gatewayAdmin && tenant.data?.canHaveGateways !== false;
  const tenantName = tenant.data?.name ?? "Tenant";

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Tenants", to: "/tenants" },
          { label: tenantName, to: `/tenants/${tenantId}` },
          { label: "Gateways" },
        ]}
        title="Gateways"
        description="Gateways registered in this tenant. Status and last-seen times are reported by ChirpStack."
        actions={
          canCreate && (
            <Button asChild>
              <Link to={`/tenants/${tenantId}/gateways/new`}>
                <Plus /> Add gateway
              </Link>
            </Button>
          )
        }
      />
      {tenant.data && !tenant.data.canHaveGateways && (
        <Alert className="mb-4">
          <TriangleAlert />
          <AlertTitle>
            This tenant is not allowed to have gateways. A global administrator
            can change this in the tenant settings.
          </AlertTitle>
        </Alert>
      )}
      <form
        role="search"
        onSubmit={submit}
        className="mb-4 flex max-w-md gap-2"
      >
        <label htmlFor="gateway-search" className="sr-only">
          Search gateways
        </label>
        <Input
          id="gateway-search"
          value={draft}
          maxLength={100}
          placeholder="Search by name"
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" variant="outline">
          <Search /> Search
        </Button>
      </form>

      {gateways.isError && data && (
        <Alert variant="destructive" className="mb-4">
          <TriangleAlert />
          <AlertTitle>
            Refreshing failed; showing the last loaded results.
          </AlertTitle>
        </Alert>
      )}

      {gateways.isError && !data ? (
        <QueryFailure
          error={gateways.error}
          onRetry={() => void gateways.refetch()}
        />
      ) : (
        <>
          <Table label="Gateways">
            <TableHeader>
              <TableRow>
                <SortHeader
                  label="Name"
                  column="name"
                  orderBy={orderBy}
                  desc={desc}
                  onSort={sort}
                />
                <SortHeader
                  label="Gateway ID"
                  column="gatewayId"
                  orderBy={orderBy}
                  desc={desc}
                  onSort={sort}
                />
                <TableHead>Status</TableHead>
                <SortHeader
                  label="Last seen"
                  column="lastSeenAt"
                  orderBy={orderBy}
                  desc={desc}
                  onSort={sort}
                />
                <TableHead>Location</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data &&
                Array.from({ length: 4 }, (_, index) => (
                  <TableRow key={index}>
                    {Array.from({ length: 5 }, (_, cell) => (
                      <TableCell key={cell}>
                        <Skeleton className="h-4 w-28" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              {data?.items.map((gateway) => (
                <TableRow key={gateway.gatewayId}>
                  <TableCell className="font-medium">
                    <Link
                      to={`/tenants/${tenantId}/gateways/${gateway.gatewayId}`}
                      className="text-primary hover:underline"
                    >
                      {gateway.name}
                    </Link>
                    {gateway.description && (
                      <p className="max-w-xs truncate text-xs font-normal text-muted-foreground">
                        {gateway.description}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {gateway.gatewayId}
                  </TableCell>
                  <TableCell>
                    <GatewayStateBadge state={gateway.state} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <Timestamp value={gateway.lastSeenAt} />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatLocation(gateway.location)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data && data.items.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {search
                ? "No gateways match this search."
                : canCreate
                  ? "No gateways yet. Add a gateway to register it with ChirpStack."
                  : "This tenant has no gateways."}
            </p>
          )}
          {data && (
            <Pager
              offset={offset}
              limit={PAGE_SIZE}
              shown={data.items.length}
              total={data.totalCount}
              fetching={gateways.isFetching}
              onPage={(next) =>
                update({ offset: next ? String(next) : undefined })
              }
              onRefresh={() => void gateways.refetch()}
            />
          )}
        </>
      )}
    </>
  );
}
