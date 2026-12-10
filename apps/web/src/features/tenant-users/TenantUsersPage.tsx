import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, UserPlus } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Pager, offsetParam } from "@/components/data/Pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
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
import { api } from "@/lib/api";
import { keys, tenantQuery, tenantUsersQuery, useMe } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { Field } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { PageHeader } from "@/features/shell/PageHeader";
import { QueryFailure } from "@/features/status/states";
import {
  PermissionsEditor,
  memberRoles,
  noPermissions,
} from "./PermissionsEditor";
import type { Permissions } from "./PermissionsEditor";

function AddMember({ tenantId }: { tenantId: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [permissions, setPermissions] = useState<Permissions>(noPermissions);
  const queryClient = useQueryClient();
  const add = useMutation({
    mutationFn: () =>
      api(`/api/v1/tenants/${tenantId}/users`, {
        method: "POST",
        body: { email: email.trim(), ...permissions },
      }),
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({
        queryKey: keys.tenantUsers(tenantId),
      });
    },
  });
  const reset = () => {
    setEmail("");
    setPermissions(noPermissions);
    add.reset();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (email.trim()) add.mutate();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (add.isPending) return;
        if (next) reset();
        setOpen(next);
      }}
    >
      <Button
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        <UserPlus /> Add member
      </Button>
      <DialogContent
        title="Add an existing user"
        description="The user must already have a ChirpStack account. A global administrator creates new accounts under Administration › Users."
        className="max-w-xl"
      >
        <form noValidate onSubmit={submit} className="space-y-4">
          <MutationError error={add.error} />
          <Field id="member-email" label="Email address" required>
            <Input
              id="member-email"
              type="email"
              autoComplete="off"
              maxLength={320}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <PermissionsEditor
            tenantId={tenantId}
            value={permissions}
            onChange={setPermissions}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={add.isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!email.trim() || add.isPending}>
              {add.isPending && <LoaderCircle className="animate-spin" />}
              Add member
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TenantUsersPage() {
  const { tenantId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const offset = offsetParam(params);
  const { data: me } = useMe();
  const tenant = useQuery(tenantQuery(tenantId));
  const members = useQuery(tenantUsersQuery(tenantId, offset));
  if (!me) return null;
  const access = tenantAccess(me, tenantId);
  const data = members.data;

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Tenants", to: "/tenants" },
          { label: tenant.data?.name ?? "Tenant", to: `/tenants/${tenantId}` },
          { label: "Users" },
        ]}
        title="Tenant users"
        description="ChirpStack accounts that are members of this tenant."
        actions={access.tenantAdmin && <AddMember tenantId={tenantId} />}
      />
      {members.isError && !data ? (
        <QueryFailure
          error={members.error}
          onRetry={() => void members.refetch()}
        />
      ) : (
        <>
          <Table label="Tenant users">
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Permissions</TableHead>
                <TableHead>Member since</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data &&
                Array.from({ length: 3 }, (_, row) => (
                  <TableRow key={row}>
                    {Array.from({ length: 3 }, (_, cell) => (
                      <TableCell key={cell}>
                        <Skeleton className="h-4 w-32" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              {data?.items.map((member) => (
                <TableRow key={member.userId}>
                  <TableCell className="font-medium">
                    <Link
                      to={`/tenants/${tenantId}/users/${member.userId}`}
                      className="text-primary hover:underline"
                    >
                      {member.email}
                    </Link>
                    {member.userId === me.user.id && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        (you)
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1">
                      {memberRoles(member).map((role) => (
                        <Badge
                          key={role}
                          variant={role === "Tenant user" ? "muted" : "default"}
                        >
                          {role}
                        </Badge>
                      ))}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatTimestamp(member.createdAt).label}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data && data.items.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              This tenant has no members yet.
            </p>
          )}
          {data && (
            <Pager
              offset={offset}
              limit={data.limit}
              shown={data.items.length}
              total={data.totalCount}
              fetching={members.isFetching}
              onRefresh={() => void members.refetch()}
              onPage={(next) => setParams(next ? { offset: String(next) } : {})}
            />
          )}
        </>
      )}
    </>
  );
}
