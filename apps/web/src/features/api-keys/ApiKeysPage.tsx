import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiKeyCreated } from "@bytecraft/shared";
import type { ApiKeyCreated } from "@bytecraft/shared";
import {
  KeyRound,
  LoaderCircle,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { useParams, useSearchParams } from "react-router";
import { Pager, offsetParam } from "@/components/data/Pager";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SecretField } from "@/components/ui/secret-field";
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
import {
  apiKeysPath,
  apiKeysQuery,
  keys,
  tenantQuery,
  useMe,
} from "@/lib/queries";
import { Field } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { PageHeader } from "@/features/shell/PageHeader";
import { AccessDenied, QueryFailure } from "@/features/status/states";

function CreateKey({ scope, global }: { scope: string; global: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [readOnly, setReadOnly] = useState(false);
  // The token exists only here, in memory, until the dialog closes.
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: () =>
      api(apiKeysPath(scope), {
        method: "POST",
        body: { name: name.trim(), isReadOnly: readOnly },
        schema: apiKeyCreated,
      }),
    onSuccess: (result) => {
      setCreated(result);
      void queryClient.invalidateQueries({ queryKey: keys.apiKeys(scope) });
    },
  });
  const close = () => {
    setOpen(false);
    setCreated(null);
    setName("");
    setReadOnly(false);
    create.reset();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) create.mutate();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (create.isPending) return;
        if (next) setOpen(true);
        else close();
      }}
    >
      <Button onClick={() => setOpen(true)}>
        <Plus /> Create API key
      </Button>
      <DialogContent
        title={
          created
            ? "API key created"
            : global
              ? "Create global API key"
              : "Create tenant API key"
        }
        {...(!created && {
          description: global
            ? "A global key can act as a ChirpStack administrator for every tenant."
            : "A tenant key can manage this tenant through the ChirpStack API.",
        })}
        onInteractOutside={(event) => created && event.preventDefault()}
      >
        {created ? (
          <div className="space-y-4">
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertTitle>Copy the token now.</AlertTitle>
              <AlertDescription>
                ChirpStack shows it only once. ByteCraft does not store it. If
                it is lost, revoke the key and create a new one.
              </AlertDescription>
            </Alert>
            <SecretField label="API token" value={created.token} />
            <p className="text-xs text-muted-foreground">
              Key ID <span className="font-mono">{created.id}</span>
            </p>
            <DialogFooter>
              <Button onClick={close}>I have copied the token</Button>
            </DialogFooter>
          </div>
        ) : (
          <form noValidate onSubmit={submit} className="space-y-4">
            <MutationError error={create.error} />
            <Field
              id="key-name"
              label="Name"
              required
              help="Describe where the key is used, for example the integration's name."
            >
              <Input
                id="key-name"
                maxLength={100}
                autoComplete="off"
                value={name}
                onChange={(event) => setName(event.target.value)}
                aria-describedby="key-name-help"
              />
            </Field>
            <div className="flex items-start gap-3 rounded-lg border px-3 py-2.5">
              <Checkbox
                id="key-read-only"
                className="mt-0.5"
                checked={readOnly}
                onCheckedChange={(checked) => setReadOnly(checked === true)}
              />
              <div className="space-y-0.5">
                <Label htmlFor="key-read-only">Read only</Label>
                <p className="text-xs text-muted-foreground">
                  ChirpStack refuses write operations made with this key.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={close}
                disabled={create.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim() || create.isPending}>
                {create.isPending && <LoaderCircle className="animate-spin" />}
                Create key
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RevokeKey({
  scope,
  id,
  name,
}: {
  scope: string;
  id: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const revoke = useMutation({
    mutationFn: () => api(`${apiKeysPath(scope)}/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: keys.apiKeys(scope) });
    },
  });
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive"
        onClick={() => {
          revoke.reset();
          setOpen(true);
        }}
      >
        <Trash2 /> Revoke<span className="sr-only"> {name}</span>
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Revoke this API key?"
        description={
          <p>
            Anything using <strong className="text-foreground">{name}</strong>{" "}
            loses access immediately. This cannot be undone.
          </p>
        }
        confirmLabel="Revoke key"
        pending={revoke.isPending}
        error={<MutationError error={revoke.error} />}
        onConfirm={() => revoke.mutate()}
      />
    </>
  );
}

/** Global keys (route /admin/api-keys) or tenant keys (/tenants/:id/api-keys). */
export function ApiKeysPage({ global = false }: { global?: boolean }) {
  const { tenantId = "" } = useParams();
  const scope = global ? "admin" : tenantId;
  const [params, setParams] = useSearchParams();
  const offset = offsetParam(params);
  const { data: me } = useMe();
  const tenant = useQuery({ ...tenantQuery(tenantId), enabled: !global });
  const list = useQuery({
    ...apiKeysQuery(scope, offset),
    enabled: !global || Boolean(me?.user.isAdmin),
  });
  if (!me) return null;
  if (global && !me.user.isAdmin) return <AccessDenied />;
  const canManage = global
    ? me.user.isAdmin
    : tenantAccess(me, tenantId).tenantAdmin;
  const data = list.data;

  return (
    <>
      <PageHeader
        crumbs={
          global
            ? [{ label: "Administration" }, { label: "API keys" }]
            : [
                { label: "Tenants", to: "/tenants" },
                {
                  label: tenant.data?.name ?? "Tenant",
                  to: `/tenants/${tenantId}`,
                },
                { label: "API keys" },
              ]
        }
        title={global ? "Global API keys" : "Tenant API keys"}
        description="Keys for machine access to the ChirpStack API. Tokens cannot be shown again after creation."
        actions={canManage && <CreateKey scope={scope} global={global} />}
      />
      {list.isError && !data ? (
        <QueryFailure error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <Table label="API keys">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Key ID</TableHead>
                <TableHead>Access</TableHead>
                {canManage && (
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data &&
                Array.from({ length: 3 }, (_, row) => (
                  <TableRow key={row}>
                    {Array.from({ length: canManage ? 4 : 3 }, (_, cell) => (
                      <TableCell key={cell}>
                        <Skeleton className="h-4 w-28" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              {data?.items.map((key) => (
                <TableRow key={key.id}>
                  <TableCell className="font-medium">
                    <span className="flex items-center gap-2">
                      <KeyRound
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      {key.name}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {key.id}
                  </TableCell>
                  <TableCell>
                    {key.isReadOnly ? (
                      <Badge variant="muted">Read only</Badge>
                    ) : (
                      <Badge>Read and write</Badge>
                    )}
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <RevokeKey scope={scope} id={key.id} name={key.name} />
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data && data.items.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No API keys yet.
            </p>
          )}
          {data && (
            <Pager
              offset={offset}
              limit={data.limit}
              shown={data.items.length}
              total={data.totalCount}
              fetching={list.isFetching}
              onRefresh={() => void list.refetch()}
              onPage={(next) => setParams(next ? { offset: String(next) } : {})}
            />
          )}
        </>
      )}
    </>
  );
}
