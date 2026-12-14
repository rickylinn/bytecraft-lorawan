import { devEui, uuid } from "@bytecraft/shared";
import { z } from "zod";

export const widgetLabels = {
  number: "Number",
  line: "Line chart",
  status: "Status",
  table: "Table",
} as const;

const linkKey = z.enum(["rxPackets", "gwRssi", "gwSnr", "errors"]);

export const linkFields = {
  rxPackets: "Received uplinks",
  gwRssi: "RSSI (dBm)",
  gwSnr: "SNR (dB)",
  errors: "Uplink errors",
} as const satisfies Record<z.infer<typeof linkKey>, string>;

export const MAX_WIDGETS = 16;
export const MAX_TABLE_ROWS = 6;

const widgetKind = z.enum(["number", "line", "status", "table"]);
export type WidgetKind = z.infer<typeof widgetKind>;
export const dashboardRange = z.enum(["24h", "31d", "1y"]);

const upstreamKey = z.string().min(1).max(100);
export const metricField = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("measurement"), key: upstreamKey }).strict(),
  z.object({ kind: z.literal("state"), key: upstreamKey }).strict(),
  z.object({ kind: z.literal("link"), key: linkKey }).strict(),
]);

const source = z
  .object({ applicationId: uuid, devEui, field: metricField })
  .strict();

export const widgetSchema = z
  .object({
    id: uuid,
    title: z.string().trim().min(1).max(60),
    kind: widgetKind,
    range: dashboardRange,
    sources: z.array(source).min(1).max(MAX_TABLE_ROWS),
  })
  .strict()
  .refine((widget) => {
    if (widget.kind === "table") {
      return (
        new Set(widget.sources.map((entry) => JSON.stringify(entry))).size ===
        widget.sources.length
      );
    }
    const field = widget.sources[0]?.field;
    return (
      widget.sources.length === 1 &&
      (widget.kind === "status"
        ? field?.kind === "state"
        : field?.kind !== "state")
    );
  });

const layoutSchema = z
  .object({
    version: z.literal(1),
    widgets: z.array(widgetSchema).max(MAX_WIDGETS),
  })
  .strict()
  .refine(
    (layout) =>
      new Set(layout.widgets.map(({ id }) => id)).size ===
      layout.widgets.length,
  );

export type DashboardWidget = z.infer<typeof widgetSchema>;
export type DashboardSource = z.infer<typeof source>;
export type MetricField = z.infer<typeof metricField>;

export function dashboardStorageKey(userId: string, tenantId: string) {
  return `bytecraft.dashboard.v1.${userId}.${tenantId}`;
}

export function readDashboard(
  storage: Pick<Storage, "getItem">,
  key: string,
): DashboardWidget[] {
  try {
    const layout = layoutSchema.safeParse(
      JSON.parse(storage.getItem(key) ?? "null"),
    );
    return layout.success ? layout.data.widgets : [];
  } catch {
    return [];
  }
}

export function saveDashboard(
  storage: Pick<Storage, "setItem">,
  key: string,
  widgets: DashboardWidget[],
) {
  const layout = layoutSchema.parse({ version: 1, widgets });
  storage.setItem(key, JSON.stringify(layout));
}

/** Move a widget to the target's original position. */
export function moveWidget(
  widgets: DashboardWidget[],
  sourceId: string,
  targetId: string,
) {
  const from = widgets.findIndex(({ id }) => id === sourceId);
  const to = widgets.findIndex(({ id }) => id === targetId);
  if (from < 0 || to < 0 || from === to) return widgets;
  const updated = [...widgets];
  const [widget] = updated.splice(from, 1);
  if (widget) updated.splice(to, 0, widget);
  return updated;
}
