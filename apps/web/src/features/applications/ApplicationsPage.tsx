import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Pager, offsetParam } from "@/components/data/Pager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { applicationsQuery, tenantQuery, useMe } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { applicationRights } from "./rights";

export function ApplicationsPage() {
  const { tenantId = "" } = useParams();
  const list = `/tenants/${tenantId}/applications`;
  const { data: me } = useMe();
  const { data: tenant } = useQuery(tenantQuery(tenantId));
  const [params, setParams] = useSearchParams();
  const search = (params.get("q") ?? "").slice(0, 100);
  const offset = offsetParam(params);
  const [draft, setDraft] = useState(search);
  const entries = useQuery(applicationsQuery(tenantId, { search, offset }));

  function update(query: string, nextOffset: number) {
    setParams({
      ...(query && { q: query }),
      ...(nextOffset && { offset: String(nextOffset) }),
    });
  }

  return (
    <>
      <PageHeader
        title="Applications"
        crumbs={[
          { label: "Tenants", to: "/tenants" },
          { label: tenant?.name ?? "Tenant", to: `/tenants/${tenantId}` },
          { label: "Applications" },
        ]}
        actions={
          applicationRights(me, tenantId).create && (
            <Button asChild>
              <Link to={`${list}/new`}>
                <Plus /> Add application
              </Link>
            </Button>
          )
        }
      />
      <form
        className="mb-4 flex max-w-md gap-2"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          update(draft.trim(), 0);
        }}
      >
        <Input
          aria-label="Search applications"
          placeholder="Search by name"
          type="search"
          value={draft}
          maxLength={100}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button variant="outline" type="submit">
          <Search /> Search
        </Button>
      </form>
      {entries.isPending ? (
        <PageSkeleton />
      ) : entries.isError ? (
        <QueryFailure
          error={entries.error}
          onRetry={() => void entries.refetch()}
        />
      ) : (
        entries.data && (
          <>
            {entries.data.items.length === 0 ? (
              <div className="rounded-lg border p-6 text-sm text-muted-foreground">
                {search
                  ? "No applications match your search."
                  : offset
                    ? "There are no applications on this page."
                    : "No applications are available to your account in this tenant."}
                {(search || offset > 0) && (
                  <Button
                    variant="link"
                    onClick={() => {
                      setDraft("");
                      update("", 0);
                    }}
                  >
                    Reset search and page
                  </Button>
                )}
              </div>
            ) : (
              <div className="min-w-0">
                <Table label="Applications">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Updated</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entries.data.items.map((item) => {
                      const timestamp = formatTimestamp(item.updatedAt);
                      return (
                        <TableRow key={item.id}>
                          <TableCell>
                            <Link
                              className="font-medium text-primary hover:underline"
                              to={`${list}/${item.id}`}
                            >
                              {item.name}
                            </Link>
                          </TableCell>
                          <TableCell className="max-w-sm truncate text-muted-foreground">
                            {item.description || "—"}
                          </TableCell>
                          <TableCell>
                            <time
                              dateTime={item.updatedAt ?? undefined}
                              title={timestamp.title}
                            >
                              {timestamp.label}
                            </time>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            <Pager
              offset={entries.data.offset}
              limit={entries.data.limit}
              shown={entries.data.items.length}
              total={entries.data.totalCount}
              fetching={entries.isFetching}
              onPage={(next) => update(search, next)}
              onRefresh={() => void entries.refetch()}
            />
          </>
        )
      )}
    </>
  );
}
