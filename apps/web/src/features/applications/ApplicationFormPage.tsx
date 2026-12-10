import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applicationCreated,
  applicationDetail,
  applicationInput,
} from "@bytecraft/shared";
import type { ApplicationDetail, ApplicationInput } from "@bytecraft/shared";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import { PageHeader } from "@/features/shell/PageHeader";
import {
  AccessDenied,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";
import { api } from "@/lib/api";
import { applicationPath, applicationQuery, keys, useMe } from "@/lib/queries";
import { applicationRights } from "./rights";

export function ApplicationFormPage() {
  const { tenantId = "", applicationId } = useParams();
  const me = useMe();
  const entry = useQuery({
    ...applicationQuery(tenantId, applicationId ?? ""),
    enabled: Boolean(applicationId),
  });
  if (me.isPending || (applicationId && entry.isPending))
    return <PageSkeleton />;
  if (me.isError)
    return <QueryFailure error={me.error} onRetry={() => void me.refetch()} />;
  if (applicationId && entry.isError)
    return (
      <QueryFailure error={entry.error} onRetry={() => void entry.refetch()} />
    );
  const rights = applicationRights(me.data, tenantId, applicationId);
  if (applicationId ? !rights.edit : !rights.create) return <AccessDenied />;
  return (
    <ApplicationForm
      key={`${tenantId}/${applicationId ?? "new"}`}
      tenantId={tenantId}
      entry={entry.data}
    />
  );
}

function ApplicationForm({
  tenantId,
  entry,
}: {
  tenantId: string;
  entry: ApplicationDetail | undefined;
}) {
  const list = `/tenants/${tenantId}/applications`;
  const cancel = entry ? `${list}/${entry.id}` : list;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(entry?.name ?? "");
  const [description, setDescription] = useState(entry?.description ?? "");
  const [tags, setTags] = useState(() =>
    Object.entries(entry?.tags ?? {}).map(([key, value], id) => ({
      id,
      key,
      value,
    })),
  );
  const [nextId, setNextId] = useState(tags.length);
  const [errors, setErrors] = useState<string[]>([]);
  const [savedId, setSavedId] = useState<string>();
  const [dirty, setDirty] = useState(false);

  const save = useMutation({
    mutationFn: async (payload: ApplicationInput) => {
      const path = applicationPath(tenantId, entry?.id);
      if (!entry)
        return (
          await api(path, {
            method: "POST",
            body: payload,
            schema: applicationCreated,
          })
        ).id;
      const patch = Object.fromEntries(
        Object.entries(payload).filter(
          ([key, value]) =>
            JSON.stringify(value) !==
            JSON.stringify(entry[key as keyof ApplicationInput]),
        ),
      );
      if (!Object.keys(patch).length) return entry.id;
      const updated = await api(path, {
        method: "PATCH",
        body: patch,
        schema: applicationDetail,
      });
      queryClient.setQueryData(
        applicationQuery(tenantId, entry.id).queryKey,
        updated,
      );
      return updated.id;
    },
    onSuccess: (id) => {
      setDirty(false);
      setSavedId(id);
      void queryClient.invalidateQueries({
        queryKey: keys.applications(tenantId),
      });
    },
  });
  useEffect(() => {
    if (savedId) void navigate(`${list}/${savedId}`);
  }, [savedId, list, navigate]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) return;
    const keys = tags.map((tag) => tag.key.trim());
    if (keys.some((key) => !key) || new Set(keys).size !== tags.length) {
      setErrors(["Enter a distinct, non-empty key for every tag."]);
      return;
    }
    const result = applicationInput.safeParse({
      name,
      description,
      tags: Object.fromEntries(
        tags.map(({ key, value }) => [key.trim(), value]),
      ),
    });
    setErrors(
      result.success ? [] : result.error.issues.map((issue) => issue.message),
    );
    if (result.success) save.mutate(result.data);
  }

  return (
    <>
      <UnsavedChangesGuard dirty={dirty} />
      <PageHeader
        title={entry ? `Edit ${entry.name}` : "Add application"}
        crumbs={[
          { label: "Applications", to: list },
          ...(entry ? [{ label: entry.name, to: cancel }] : []),
          { label: entry ? "Edit" : "Add" },
        ]}
      />
      <form
        className="max-w-3xl space-y-4"
        onSubmit={submit}
        onChange={() => setDirty(true)}
      >
        <MutationError error={save.error} />
        {errors.length > 0 && (
          <ul role="alert" className="space-y-1 text-sm text-destructive">
            {errors.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field id="application-name" label="Name" required>
              <Input
                id="application-name"
                required
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field id="application-description" label="Description">
              <Textarea
                id="application-description"
                value={description}
                maxLength={2000}
                onChange={(event) => setDescription(event.target.value)}
              />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tags</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {tags.map((tag, index) => (
              <div
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2"
                key={tag.id}
              >
                <Input
                  aria-label={`Tag ${index + 1} key`}
                  placeholder="Key"
                  value={tag.key}
                  onChange={(event) =>
                    setTags(
                      tags.map((row) =>
                        row.id === tag.id
                          ? { ...row, key: event.target.value }
                          : row,
                      ),
                    )
                  }
                />
                <Input
                  aria-label={`Tag ${index + 1} value`}
                  placeholder="Value"
                  value={tag.value}
                  onChange={(event) =>
                    setTags(
                      tags.map((row) =>
                        row.id === tag.id
                          ? { ...row, value: event.target.value }
                          : row,
                      ),
                    )
                  }
                />
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label={`Remove tag ${index + 1}`}
                  onClick={() => {
                    setTags(tags.filter((row) => row.id !== tag.id));
                    setDirty(true);
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              type="button"
              disabled={tags.length >= 50}
              onClick={() => {
                setTags([...tags, { id: nextId, key: "", value: "" }]);
                setNextId(nextId + 1);
                setDirty(true);
              }}
            >
              Add tag
            </Button>
          </CardContent>
        </Card>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>
            {entry ? "Save changes" : "Add application"}
          </Button>
          <Button asChild variant="outline">
            <Link to={cancel}>Cancel</Link>
          </Button>
        </div>
      </form>
    </>
  );
}
