// FUOTA deployments of one application (F21).
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { fuotaList } from "@bytecraft/shared";
import type { FuotaSummary } from "@bytecraft/shared";
import { Pager } from "@/components/data/Pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/features/shell/PageHeader";
import { QueryFailure } from "@/features/status/states";
import { formatTimestamp } from "@/lib/utils";
import { listQuery, useAppScope } from "./scope";

export function deploymentStatus(item: FuotaSummary) {
  if (item.completedAt) return "Completed";
  if (item.startedAt) return "Running";
  return "Draft";
}

export function FuotaDeploymentsPage() {
  const scope = useAppScope();
  const [offset, setOffset] = useState(0);
  const list = useQuery(
    listQuery(`${scope.path}/fuota-deployments`, fuotaList, offset),
  );
  return (
    <>
      <PageHeader
        title="Firmware updates"
        description="FUOTA deployments deliver a firmware image to many devices over multicast."
        crumbs={[
          { label: "Application", to: scope.href },
          { label: "Firmware updates" },
        ]}
        actions={
          scope.canWrite && (
            <Button asChild>
              <Link to={`${scope.href}/fuota/new`}>New deployment</Link>
            </Button>
          )
        }
      />
      {list.isError ? (
        <QueryFailure error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <Skeleton className="h-32" />
      ) : list.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          This application has no FUOTA deployments.
        </p>
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border">
            <Table label="FUOTA deployments">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Started</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <Link
                        className="font-medium underline-offset-4 hover:underline"
                        to={`${scope.href}/fuota/${item.id}`}
                      >
                        {item.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{deploymentStatus(item)}</Badge>
                    </TableCell>
                    <TableCell>
                      {item.createdAt
                        ? formatTimestamp(item.createdAt).label
                        : "—"}
                    </TableCell>
                    <TableCell>
                      {item.startedAt
                        ? formatTimestamp(item.startedAt).label
                        : "Not started"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pager
            offset={offset}
            limit={25}
            shown={list.data.items.length}
            total={list.data.totalCount}
            fetching={list.isFetching}
            onPage={setOffset}
            onRefresh={() => void list.refetch()}
          />
        </>
      )}
    </>
  );
}
