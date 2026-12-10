import { useQuery } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { Pager, offsetParam } from "@/components/data/Pager";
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
import { useMe, usersQuery } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { PageHeader } from "@/features/shell/PageHeader";
import { AccessDenied, QueryFailure } from "@/features/status/states";

export function UsersPage() {
  const [params, setParams] = useSearchParams();
  const offset = offsetParam(params);
  const { data: me } = useMe();
  const users = useQuery({
    ...usersQuery(offset),
    enabled: Boolean(me?.user.isAdmin),
  });
  if (!me) return null;
  if (!me.user.isAdmin) return <AccessDenied />;
  const data = users.data;
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Administration" }, { label: "Users" }]}
        title="Users"
        description="Every ChirpStack account on this server. ChirpStack offers no search here, so the list is paged."
        actions={
          <Button asChild>
            <Link to="/admin/users/new">
              <UserPlus /> Create user
            </Link>
          </Button>
        }
      />
      {users.isError && !data ? (
        <QueryFailure
          error={users.error}
          onRetry={() => void users.refetch()}
        />
      ) : (
        <>
          <Table label="Users">
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data &&
                Array.from({ length: 4 }, (_, row) => (
                  <TableRow key={row}>
                    {Array.from({ length: 4 }, (_, cell) => (
                      <TableCell key={cell}>
                        <Skeleton className="h-4 w-28" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              {data?.items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">
                    <Link
                      to={`/admin/users/${user.id}`}
                      className="text-primary hover:underline"
                    >
                      {user.email}
                    </Link>
                    {user.id === me.user.id && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        (you)
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {user.isAdmin ? (
                      <Badge>Global administrator</Badge>
                    ) : (
                      <span className="text-muted-foreground">
                        Regular user
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {user.isActive ? (
                      <Badge variant="success">Active</Badge>
                    ) : (
                      <Badge variant="muted">Inactive</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatTimestamp(user.createdAt).label}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data && (
            <Pager
              offset={offset}
              limit={data.limit}
              shown={data.items.length}
              total={data.totalCount}
              fetching={users.isFetching}
              onRefresh={() => void users.refetch()}
              onPage={(next) => setParams(next ? { offset: String(next) } : {})}
            />
          )}
        </>
      )}
    </>
  );
}
