import {
  httpHeaderName,
  integrationCreate,
  integrationDetail,
  integrationKind,
  integrationPatch,
} from "@bytecraft/shared";
import type { IntegrationDetail, IntegrationKind } from "@bytecraft/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Field, describedBy } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import { PageHeader } from "@/features/shell/PageHeader";
import { IntegrationIcon, integrationMeta } from "./integrationMeta";
import {
  AccessDenied,
  NotFound,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";
import { api, isApiError } from "@/lib/api";
import {
  applicationPath,
  applicationQuery,
  integrationQuery,
  keys,
  meQuery,
  useMe,
} from "@/lib/queries";
import {
  credentials,
  defaults,
  integrationNames,
  settings,
} from "./integrationFields";
import { applicationRights } from "./rights";

export function IntegrationPage({ create = false }: { create?: boolean }) {
  const { tenantId = "", applicationId = "", kind: parameter } = useParams();
  const kind = integrationKind.safeParse(parameter);
  const me = useMe();
  const application = useQuery(applicationQuery(tenantId, applicationId));
  const integration = useQuery({
    ...integrationQuery(tenantId, applicationId, kind.data ?? "http"),
    enabled: application.isSuccess && kind.success && !create,
  });
  if (!kind.success) return <NotFound />;
  if (
    me.isPending ||
    application.isPending ||
    (!create && integration.isPending)
  )
    return <PageSkeleton />;
  if (me.isError)
    return <QueryFailure error={me.error} onRetry={() => void me.refetch()} />;
  if (application.isError)
    return (
      <QueryFailure
        error={application.error}
        onRetry={() => void application.refetch()}
      />
    );
  if (!create && integration.isError)
    return (
      <QueryFailure
        error={integration.error}
        onRetry={() => void integration.refetch()}
      />
    );
  const editable = applicationRights(me.data, tenantId, applicationId).edit;
  if (create && !editable) return <AccessDenied />;
  return (
    <IntegrationEditor
      key={`${tenantId}/${applicationId}/${kind.data}/${create}`}
      tenantId={tenantId}
      applicationId={applicationId}
      applicationName={application.data.name}
      kind={kind.data}
      editable={editable}
      stored={create ? undefined : integration.data}
    />
  );
}

const myDevicesPresets = {
  "https://lora.mydevices.com/v1/networks/chirpstackio/uplink": "Cayenne",
  "https://lora.iotinabox.com/v1/networks/iotinabox.chirpstackio/uplink":
    "IoT in a Box",
};
type SecretEdit = { action: "replace"; value: string } | { action: "remove" };
type Header = { id: number; name: string; stored: boolean; value?: string };

function IntegrationEditor({
  tenantId,
  applicationId,
  applicationName,
  kind,
  editable,
  stored,
}: {
  tenantId: string;
  applicationId: string;
  applicationName: string;
  kind: IntegrationKind;
  editable: boolean;
  stored: IntegrationDetail | undefined;
}) {
  const href = `/tenants/${tenantId}/applications/${applicationId}`;
  const back = `${href}/integrations`;
  const path = `${applicationPath(tenantId, applicationId)}/integrations/${kind}`;
  const name = integrationNames[kind];
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [config, setConfig] = useState<Record<string, unknown>>(() => ({
    ...defaults(kind),
    ...stored?.config,
  }));
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [secretEdits, setSecretEdits] = useState<Record<string, SecretEdit>>(
    {},
  );
  const [headers, setHeaders] = useState<Header[]>(() =>
    kind === "http"
      ? Object.keys(stored?.secrets ?? {}).map((name, id) => ({
          id,
          name,
          stored: true,
        }))
      : [],
  );
  const nextHeader = useRef(headers.length);
  const [changedHeaders, setChangedHeaders] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [finished, setFinished] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [validation, setValidation] = useState<string[]>([]);
  const [error, setError] = useState<unknown>();
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (finished) void navigate(back);
  }, [finished, navigate, back]);

  function setValue(key: string, value: unknown) {
    setConfig((previous) => ({ ...previous, [key]: value }));
    setDirty(true);
  }

  function editSecret(key: string, value?: SecretEdit) {
    setSecretEdits((previous) => {
      const next = { ...previous };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
    setDirty(true);
  }

  function editHeader(id: number, patch: Partial<Header>) {
    setHeaders((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
    setChangedHeaders(true);
    setDirty(true);
  }

  async function send(method: "POST" | "PATCH" | "DELETE", body?: unknown) {
    if (request.current || !editable) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError(undefined);
    try {
      if (method === "DELETE") {
        await api(path, { method, signal: controller.signal });
        queryClient.removeQueries({
          queryKey: integrationQuery(tenantId, applicationId, kind).queryKey,
        });
      } else {
        await api(path, {
          method,
          body,
          schema: integrationDetail,
          signal: controller.signal,
        });
      }
      setConfirm(false);
      setSecretEdits({});
      setHeaders([]);
      setDirty(false);
      setFinished(true);
      void queryClient.invalidateQueries({
        queryKey: keys.integrations(tenantId, applicationId),
      });
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure);
        if (isApiError(failure, 401)) {
          setDirty(false);
          setSecretEdits({});
          setHeaders([]);
          void queryClient.invalidateQueries({ queryKey: meQuery.queryKey });
        }
      }
    } finally {
      request.current = null;
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editable || pending) return;
    if (
      stored &&
      Object.values(secretEdits).some(
        (edit) => edit.action === "replace" && edit.value === "",
      )
    ) {
      setValidation([
        "Enter each replacement credential or cancel the replacement.",
      ]);
      return;
    }
    const secrets: Record<string, unknown> = Object.fromEntries(
      Object.entries(secretEdits).map(([key, edit]) => [
        key,
        edit.action === "remove" ? "" : edit.value,
      ]),
    );
    if (kind === "http" && changedHeaders) {
      const names = headers.map((header) => header.name.trim());
      if (
        names.some((key) => !httpHeaderName.safeParse(key).success) ||
        new Set(names.map((header) => header.toLowerCase())).size !==
          names.length
      ) {
        setValidation(["Enter a valid, distinct name for every HTTP header."]);
        return;
      }
      if (
        headers.some(
          (header) =>
            header.value === "" ||
            (!header.stored && header.value === undefined),
        )
      ) {
        setValidation(["Enter a value for each new or replacement header."]);
        return;
      }
      secrets.headers = Object.fromEntries(
        headers.map(({ name, stored, value }) => [
          name.trim(),
          stored && value === undefined ? null : value,
        ]),
      );
    } else if (kind === "http" && !stored) secrets.headers = {};
    const configuration = stored
      ? Object.fromEntries(
          Object.entries(config).filter(
            ([key, value]) =>
              JSON.stringify(value) !== JSON.stringify(stored.config[key]),
          ),
        )
      : config;
    const schema = stored ? integrationPatch(kind) : integrationCreate(kind);
    const parsed = schema.safeParse({ config: configuration, secrets });
    setValidation(
      parsed.success ? [] : parsed.error.issues.map((issue) => issue.message),
    );
    if (parsed.success) void send(stored ? "PATCH" : "POST", parsed.data);
  }

  return (
    <>
      <UnsavedChangesGuard dirty={dirty} />
      <PageHeader
        title={stored ? name : `Configure ${name}`}
        description={integrationMeta[kind].summary}
        icon={<IntegrationIcon kind={kind} />}
        crumbs={[
          { label: applicationName, to: href },
          { label: "Integrations", to: back },
          { label: name },
        ]}
        actions={
          editable &&
          stored && (
            <Button
              variant="destructive"
              onClick={() => {
                setError(undefined);
                setConfirm(true);
              }}
            >
              Remove integration
            </Button>
          )
        }
      />
      <form className="max-w-3xl space-y-4" onSubmit={submit}>
        {!confirm && <MutationError error={error} />}
        {validation.length > 0 && (
          <ul role="alert" className="space-y-1 text-sm text-destructive">
            {validation.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        )}
        {settings[kind].length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Settings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {settings[kind]
                .filter(
                  (field) =>
                    !field.versions ||
                    field.versions.includes(String(config.version)),
                )
                .map((field) => {
                  const value = config[field.key];
                  if (field.type === "payloadSlots") {
                    const slots: string[] = Array.isArray(value) ? value : [];
                    return [0, 1].map((index) => (
                      <Field
                        key={index}
                        id={`payload-${index}`}
                        label={`${field.label} ${index + 1}`}
                      >
                        <Input
                          id={`payload-${index}`}
                          disabled={!editable || pending}
                          value={slots[index] ?? ""}
                          onChange={(event) => {
                            const next = [slots[0] ?? "", slots[1] ?? ""];
                            next[index] = event.target.value;
                            while (next.length && !next.at(-1)) next.pop();
                            setValue(field.key, next);
                          }}
                        />
                      </Field>
                    ));
                  }
                  if (kind === "mydevices" && field.key === "endpoint") {
                    const preset =
                      typeof value === "string" &&
                      Object.hasOwn(myDevicesPresets, value)
                        ? value
                        : "";
                    return (
                      <div key={field.key} className="space-y-3">
                        <Field id="endpoint-preset" label="Endpoint preset">
                          <NativeSelect
                            id="endpoint-preset"
                            disabled={!editable || pending}
                            value={preset}
                            onChange={(event) =>
                              setValue(field.key, event.target.value)
                            }
                          >
                            <option value="">Custom endpoint</option>
                            {Object.entries(myDevicesPresets).map(
                              ([url, label]) => (
                                <option key={url} value={url}>
                                  {label}
                                </option>
                              ),
                            )}
                          </NativeSelect>
                        </Field>
                        {!preset && (
                          <Field id={field.key} label={field.label}>
                            <Input
                              id={field.key}
                              disabled={!editable || pending}
                              value={typeof value === "string" ? value : ""}
                              onChange={(event) =>
                                setValue(field.key, event.target.value)
                              }
                            />
                          </Field>
                        )}
                      </div>
                    );
                  }
                  const multiple =
                    kind === "http" && field.key === "eventEndpointUrl";
                  return (
                    <Field
                      key={field.key}
                      id={field.key}
                      label={field.label}
                      help={
                        multiple
                          ? "Separate endpoints with commas. Existing URL query values are hidden and kept unless you replace this field."
                          : undefined
                      }
                    >
                      {field.type === "toggle" ? (
                        <Switch
                          id={field.key}
                          disabled={!editable || pending}
                          checked={value === true}
                          onCheckedChange={(checked) =>
                            setValue(field.key, checked)
                          }
                        />
                      ) : field.options ? (
                        <NativeSelect
                          id={field.key}
                          disabled={!editable || pending}
                          value={String(value ?? "")}
                          onChange={(event) =>
                            setValue(field.key, event.target.value)
                          }
                        >
                          {field.options.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </NativeSelect>
                      ) : (
                        <Input
                          id={field.key}
                          disabled={!editable || pending}
                          value={typeof value === "string" ? value : ""}
                          {...describedBy(field.key, undefined, multiple)}
                          onChange={(event) =>
                            setValue(field.key, event.target.value)
                          }
                        />
                      )}
                    </Field>
                  );
                })}
            </CardContent>
          </Card>
        )}
        {credentials[kind].length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Credentials</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {credentials[kind].map(({ key, label, removable }) => {
                const edit = secretEdits[key];
                const present = stored?.secrets[key];
                return (
                  <div key={key} className="space-y-2">
                    {stored && (
                      <p className="text-sm">
                        {label}:{" "}
                        {edit?.action === "remove"
                          ? "Marked for removal"
                          : present
                            ? "Configured"
                            : "Not configured"}
                      </p>
                    )}
                    {editable && (!stored || edit?.action === "replace") && (
                      <Field
                        id={`secret-${key}`}
                        label={stored ? `New ${label.toLowerCase()}` : label}
                      >
                        <Input
                          id={`secret-${key}`}
                          type="password"
                          autoComplete="new-password"
                          spellCheck={false}
                          disabled={pending}
                          value={edit?.action === "replace" ? edit.value : ""}
                          onChange={(event) =>
                            editSecret(key, {
                              action: "replace",
                              value: event.target.value,
                            })
                          }
                        />
                      </Field>
                    )}
                    {editable && stored && (
                      <div className="flex flex-wrap gap-2">
                        {edit ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={pending}
                            onClick={() => editSecret(key)}
                          >
                            Keep {label.toLowerCase()}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={pending}
                            onClick={() =>
                              editSecret(key, { action: "replace", value: "" })
                            }
                          >
                            {present ? "Replace" : "Set"} {label.toLowerCase()}
                          </Button>
                        )}
                        {removable && present && edit?.action !== "remove" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={pending}
                            onClick={() =>
                              editSecret(key, { action: "remove" })
                            }
                          >
                            Remove {label.toLowerCase()}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}
        {kind === "http" && (
          <Card>
            <CardHeader>
              <CardTitle>HTTP headers</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {headers.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No custom headers.
                </p>
              )}
              {headers.map((header, index) => (
                <div
                  key={header.id}
                  className="space-y-2 rounded-lg border p-3"
                >
                  {header.stored ? (
                    <p className="break-all text-sm">
                      {header.name} · Configured
                    </p>
                  ) : (
                    <Field
                      id={`header-${header.id}`}
                      label={`Header ${index + 1} name`}
                    >
                      <Input
                        id={`header-${header.id}`}
                        disabled={pending}
                        value={header.name}
                        onChange={(event) =>
                          editHeader(header.id, { name: event.target.value })
                        }
                      />
                    </Field>
                  )}
                  {editable &&
                    (!header.stored || header.value !== undefined) && (
                      <Field
                        id={`header-value-${header.id}`}
                        label={`Header ${index + 1} value`}
                      >
                        <Input
                          id={`header-value-${header.id}`}
                          type="password"
                          autoComplete="new-password"
                          disabled={pending}
                          value={header.value ?? ""}
                          onChange={(event) =>
                            editHeader(header.id, { value: event.target.value })
                          }
                        />
                      </Field>
                    )}
                  {editable && (
                    <div className="flex flex-wrap gap-2">
                      {header.stored && header.value === undefined && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={pending}
                          onClick={() => editHeader(header.id, { value: "" })}
                        >
                          Replace {header.name} value
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={() => {
                          setHeaders(
                            headers.filter((row) => row.id !== header.id),
                          );
                          setChangedHeaders(true);
                          setDirty(true);
                        }}
                      >
                        Remove {header.name || `header ${index + 1}`}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              {editable && (
                <Button
                  variant="outline"
                  type="button"
                  disabled={pending || headers.length >= 32}
                  onClick={() => {
                    setHeaders([
                      ...headers,
                      { id: nextHeader.current++, name: "", stored: false },
                    ]);
                    setChangedHeaders(true);
                    setDirty(true);
                  }}
                >
                  Add header
                </Button>
              )}
            </CardContent>
          </Card>
        )}
        <div className="flex flex-wrap gap-2">
          {editable && (
            <Button
              type="submit"
              disabled={pending || Boolean(stored && !dirty)}
            >
              {stored ? "Save changes" : "Configure integration"}
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to={back}>
              {editable ? "Cancel" : "Back to integrations"}
            </Link>
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Remove ${name}?`}
        description="ChirpStack removes the configuration and its stored credentials."
        confirmLabel="Remove integration"
        pending={pending}
        error={<MutationError error={error} />}
        onConfirm={() => void send("DELETE")}
      />
    </>
  );
}
