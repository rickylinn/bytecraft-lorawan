// Multicast groups of one application (F15).
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { multicastGroupList } from "@bytecraft/shared";
import { Pager } from "@/components/data/Pager";
import { Button } from "@/components/ui/button";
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
import { Skeleton } from "@/components/ui/skeleton";
import { listQuery, useAppScope } from "./scope";

export const GROUP_TYPES: Record<string, string> = {
  CLASS_B: "Class B",
  CLASS_C: "Class C",
};

export function MulticastGroupsPage() {
  const scope = useAppScope();
  const [offset, setOffset] = useState(0);
  const groups = useQuery(
    listQuery(`${scope.path}/multicast-groups`, multicastGroupList, offset),
  );
  return (
    <>
      <PageHeader
        title="Multicast groups"
        description="Send one downlink to many devices of this application at once."
        crumbs={[
          { label: "Application", to: scope.href },
          { label: "Multicast groups" },
        ]}
        actions={
          scope.canWrite && (
            <Button asChild>
              <Link to={`${scope.href}/multicast-groups/new`}>
                New multicast group
              </Link>
            </Button>
          )
        }
      />
      {groups.isError ? (
        <QueryFailure
          error={groups.error}
          onRetry={() => void groups.refetch()}
        />
      ) : !groups.data ? (
        <Skeleton className="h-32" />
      ) : groups.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          This application has no multicast groups.
        </p>
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border">
            <Table label="Multicast groups">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Region</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groups.data.items.map((group) => (
                  <TableRow key={group.id}>
                    <TableCell>
                      <Link
                        className="font-medium underline-offset-4 hover:underline"
                        to={`${scope.href}/multicast-groups/${group.id}`}
                      >
                        {group.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {GROUP_TYPES[group.groupType] ?? group.groupType}
                    </TableCell>
                    <TableCell>{group.region}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pager
            offset={offset}
            limit={25}
            shown={groups.data.items.length}
            total={groups.data.totalCount}
            fetching={groups.isFetching}
            onPage={setOffset}
            onRefresh={() => void groups.refetch()}
          />
        </>
      )}
    </>
  );
}
