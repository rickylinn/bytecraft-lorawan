import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { deviceListQuery } from "@/features/devices/deviceQueries";
import { Field } from "@/features/forms/Field";
import { RANGES } from "@/features/gateways/GatewayMetrics";
import {
  applicationPath,
  applicationsQuery,
  deviceMetricsQuery,
} from "@/lib/queries";
import type { MetricsRange } from "@/lib/queries";
import {
  MAX_TABLE_ROWS,
  dashboardRange,
  linkFields,
  widgetLabels,
  widgetSchema,
} from "./layout";
import type { DashboardWidget, MetricField, WidgetKind } from "./layout";
import { dashboardDevicePath } from "./dashboardQueries";

type Row = {
  id: string;
  applicationId: string;
  devEui: string;
  field?: MetricField;
};

function emptyRow(): Row {
  return { id: crypto.randomUUID(), applicationId: "", devEui: "" };
}

function fieldId(field: MetricField | undefined) {
  return field ? `${field.kind}:${field.key}` : "";
}

type Option = { label: string; field: MetricField };

function SourceEditor({
  tenantId,
  row,
  kind,
  onChange,
}: {
  tenantId: string;
  row: Row;
  kind: WidgetKind;
  onChange: (row: Row) => void;
}) {
  const id = useId();
  const [applicationSearch, setApplicationSearch] = useState("");
  const [deviceSearch, setDeviceSearch] = useState("");
  const applications = useQuery(
    applicationsQuery(tenantId, {
      search: applicationSearch.trim(),
      offset: 0,
    }),
  );
  const devices = useQuery({
    ...deviceListQuery(
      `${applicationPath(tenantId, row.applicationId)}/devices`,
      new URLSearchParams({ limit: "25", search: deviceSearch.trim() }),
    ),
    enabled: Boolean(row.applicationId),
  });
  const metrics = useQuery({
    ...deviceMetricsQuery(dashboardDevicePath(tenantId, row), "24h"),
    enabled: Boolean(row.applicationId && row.devEui),
    placeholderData: () => undefined,
  });

  const measurements: Option[] =
    kind === "status"
      ? []
      : (metrics.data?.measurements ?? []).map(({ key, name }) => ({
          label: name || key,
          field: { kind: "measurement", key },
        }));
  const states: Option[] =
    kind === "table" || kind === "status"
      ? (metrics.data?.states ?? []).map(({ key, name }) => ({
          label: name || key,
          field: { kind: "state", key },
        }))
      : [];
  const links: Option[] =
    kind === "status" || !metrics.isSuccess
      ? []
      : (Object.keys(linkFields) as (keyof typeof linkFields)[]).map((key) => ({
          label: linkFields[key],
          field: { kind: "link", key },
        }));
  const groups = [
    { label: "Device measurements", options: measurements },
    { label: "Device states", options: states },
    { label: "Link metrics", options: links },
  ];
  const available = groups.flatMap(({ options }) => options);
  const selected = fieldId(row.field);
  const missingField =
    selected && !available.some((entry) => fieldId(entry.field) === selected);

  return (
    <div className="grid gap-3">
      <Field id={`${id}-application`} label="Application" required>
        {applications.data &&
          (applications.data.totalCount > applications.data.limit ||
            applicationSearch) && (
            <Input
              aria-label="Find an application"
              placeholder="Search application names"
              maxLength={100}
              value={applicationSearch}
              onChange={(event) => setApplicationSearch(event.target.value)}
            />
          )}
        <NativeSelect
          id={`${id}-application`}
          required
          value={row.applicationId}
          disabled={applications.isPending || applications.isError}
          onChange={(event) => {
            setDeviceSearch("");
            onChange({
              id: row.id,
              applicationId: event.target.value,
              devEui: "",
            });
          }}
        >
          <option value="">
            {applications.isPending
              ? "Loading applications…"
              : "Choose an application"}
          </option>
          {row.applicationId &&
            !applications.data?.items.some(
              (app) => app.id === row.applicationId,
            ) && (
              <option value={row.applicationId}>Selected application</option>
            )}
          {applications.data?.items.map((app) => (
            <option key={app.id} value={app.id}>
              {app.name}
            </option>
          ))}
        </NativeSelect>
        {applications.isSuccess && applications.data.items.length === 0 && (
          <p className="text-xs text-muted-foreground">
            {applicationSearch
              ? "No matching applications."
              : "Your account has no applications in this tenant."}
          </p>
        )}
        {applications.isError && (
          <p role="alert" className="text-xs text-destructive">
            Applications could not be loaded.
          </p>
        )}
      </Field>
      <Field id={`${id}-device`} label="Device" required>
        {devices.data &&
          (devices.data.totalCount > devices.data.limit || deviceSearch) && (
            <Input
              aria-label="Find a device"
              placeholder="Search device names"
              maxLength={100}
              value={deviceSearch}
              onChange={(event) => setDeviceSearch(event.target.value)}
            />
          )}
        <NativeSelect
          id={`${id}-device`}
          required
          value={row.devEui}
          disabled={!row.applicationId || devices.isPending || devices.isError}
          onChange={(event) =>
            onChange({
              id: row.id,
              applicationId: row.applicationId,
              devEui: event.target.value,
            })
          }
        >
          <option value="">
            {row.applicationId && devices.isPending
              ? "Loading devices…"
              : "Choose a device"}
          </option>
          {row.devEui &&
            !devices.data?.items.some(
              (device) => device.devEui === row.devEui,
            ) && <option value={row.devEui}>{row.devEui}</option>}
          {devices.data?.items.map((device) => (
            <option key={device.devEui} value={device.devEui}>
              {device.name} ({device.devEui})
            </option>
          ))}
        </NativeSelect>
        {devices.isSuccess && devices.data.items.length === 0 && (
          <p className="text-xs text-muted-foreground">
            {deviceSearch
              ? "No matching devices."
              : "No devices in this application."}
          </p>
        )}
        {devices.isError && (
          <p role="alert" className="text-xs text-destructive">
            Devices could not be loaded for this application.
          </p>
        )}
      </Field>
      <Field
        id={`${id}-field`}
        label={kind === "status" ? "State" : "Measurement"}
        required
      >
        <NativeSelect
          id={`${id}-field`}
          required
          value={selected}
          disabled={!row.devEui || metrics.isPending || metrics.isError}
          onChange={(event) => {
            const field = available.find(
              (entry) => fieldId(entry.field) === event.target.value,
            )?.field;
            onChange({
              id: row.id,
              applicationId: row.applicationId,
              devEui: row.devEui,
              ...(field && { field }),
            });
          }}
        >
          <option value="">
            {row.devEui && metrics.isPending
              ? "Loading fields…"
              : "Choose a field"}
          </option>
          {missingField && (
            <option value={selected}>Selected field ({row.field?.key})</option>
          )}
          {groups
            .filter(({ options }) => options.length > 0)
            .map(({ label, options }) => (
              <optgroup key={label} label={label}>
                {options.map(({ label: name, field }) => (
                  <option key={fieldId(field)} value={fieldId(field)}>
                    {name}
                  </option>
                ))}
              </optgroup>
            ))}
        </NativeSelect>
        {metrics.isSuccess && available.length === 0 && (
          <p className="text-xs text-muted-foreground">
            The device profile has no fields for this widget type.
          </p>
        )}
        {metrics.isError && (
          <p role="alert" className="text-xs text-destructive">
            Could not read available fields for this device.
          </p>
        )}
      </Field>
    </div>
  );
}

export function WidgetEditor({
  tenantId,
  widget,
  onApply,
  onClose,
}: {
  tenantId: string;
  widget: DashboardWidget | undefined;
  onApply: (widget: DashboardWidget) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<WidgetKind>(widget?.kind ?? "number");
  const [title, setTitle] = useState(widget?.title ?? "");
  const [range, setRange] = useState<MetricsRange>(widget?.range ?? "24h");
  const [rows, setRows] = useState<Row[]>(() =>
    widget
      ? widget.sources.map((entry) => ({ ...entry, id: crypto.randomUUID() }))
      : [emptyRow()],
  );
  const [validation, setValidation] = useState("");

  function changeKind(next: WidgetKind) {
    setKind(next);
    setRows((current) =>
      (next === "table" ? current : current.slice(0, 1)).map((row) => {
        if (
          next === "table" ||
          !row.field ||
          (next === "status") === (row.field.kind === "state")
        )
          return row;
        return {
          id: row.id,
          applicationId: row.applicationId,
          devEui: row.devEui,
        };
      }),
    );
    setValidation("");
  }

  function apply(event: FormEvent) {
    event.preventDefault();
    const parsed = widgetSchema.safeParse({
      id: widget?.id ?? crypto.randomUUID(),
      kind,
      title: title.trim() || widgetLabels[kind],
      range,
      sources: rows.map(({ applicationId, devEui, field }) => ({
        applicationId,
        devEui,
        field,
      })),
    });
    if (!parsed.success) {
      setValidation(
        "Choose an application, device and field for each row. Table rows need distinct selections.",
      );
      return;
    }
    onApply(parsed.data);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        title={widget ? "Edit widget" : "Add widget"}
        description="Choose the device data this widget should display."
      >
        <form className="space-y-4" onSubmit={apply}>
          <Field id="dashboard-widget-type" label="Widget type">
            <NativeSelect
              id="dashboard-widget-type"
              value={kind}
              onChange={(event) => changeKind(event.target.value as WidgetKind)}
            >
              {(Object.keys(widgetLabels) as WidgetKind[]).map((key) => (
                <option key={key} value={key}>
                  {widgetLabels[key]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="dashboard-widget-title" label="Widget title">
            <Input
              id="dashboard-widget-title"
              maxLength={60}
              value={title}
              placeholder={widgetLabels[kind]}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>
          {kind !== "status" && (
            <Field id="dashboard-widget-range" label="Time range">
              <NativeSelect
                id="dashboard-widget-range"
                value={range}
                onChange={(event) =>
                  setRange(dashboardRange.parse(event.target.value))
                }
              >
                {RANGES.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          {rows.map((row, index) => (
            <fieldset
              key={row.id}
              className="min-w-0 space-y-3 rounded-lg border p-3"
            >
              <legend className="px-1 text-xs font-medium">
                {kind === "table" ? `Table row ${index + 1}` : "Data source"}
              </legend>
              <SourceEditor
                tenantId={tenantId}
                kind={kind}
                row={row}
                onChange={(next) =>
                  setRows((current) =>
                    current.map((entry) =>
                      entry.id === next.id ? next : entry,
                    ),
                  )
                }
              />
              {rows.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setRows((current) =>
                      current.filter((entry) => entry.id !== row.id),
                    )
                  }
                  aria-label={`Remove table row ${index + 1}`}
                >
                  Remove row
                </Button>
              )}
            </fieldset>
          ))}
          {kind === "table" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={rows.length >= MAX_TABLE_ROWS}
              onClick={() => setRows((current) => [...current, emptyRow()])}
            >
              Add table row
            </Button>
          )}
          {validation && (
            <p role="alert" className="text-sm text-destructive">
              {validation}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">
              {widget ? "Apply changes" : "Add to layout"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
