import { expect, test } from "vitest";
import {
  dashboardStorageKey,
  moveWidget,
  readDashboard,
  saveDashboard,
  widgetSchema,
} from "./layout";
import { bucketLabel, reportedBuckets } from "./metrics";

const applicationId = "99999999-9999-4999-8999-999999999999";
const user = "00000000-0000-4000-8000-000000000000";
const tenant = "11111111-1111-4111-8111-111111111111";
const otherTenant = "22222222-2222-4222-8222-222222222222";
const number = widgetSchema.parse({
  id: "33333333-3333-4333-8333-333333333333",
  title: "Temperature",
  kind: "number",
  range: "24h",
  sources: [
    {
      applicationId,
      devEui: "0011223344556677",
      field: { kind: "measurement", key: "temperature" },
    },
  ],
});
const chart = {
  ...number,
  id: "44444444-4444-4444-8444-444444444444",
  title: "Trend",
  kind: "line" as const,
};

test("layout persists independently for each identity and tenant", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  const key = dashboardStorageKey(user, tenant);
  const widgets = [number, chart];
  saveDashboard(storage, key, moveWidget(widgets, chart.id, number.id));
  expect(readDashboard(storage, key)).toEqual([chart, number]);
  expect(
    readDashboard(storage, dashboardStorageKey(user, otherTenant)),
  ).toEqual([]);
  expect(
    readDashboard(storage, dashboardStorageKey(otherTenant, tenant)),
  ).toEqual([]);
  expect(widgets).toEqual([number, chart]);
  expect(moveWidget(widgets, number.id, "unknown")).toBe(widgets);
});

test("invalid or unavailable storage loads an empty layout", () => {
  const key = dashboardStorageKey(user, tenant);
  const saved = { version: 1, widgets: [{ ...number, readings: [21] }] };
  expect(readDashboard({ getItem: () => JSON.stringify(saved) }, key)).toEqual(
    [],
  );
  expect(readDashboard({ getItem: () => "broken" }, key)).toEqual([]);
  expect(
    readDashboard(
      {
        getItem: () => {
          throw new Error();
        },
      },
      key,
    ),
  ).toEqual([]);
  expect(widgetSchema.safeParse({ ...number, kind: "status" }).success).toBe(
    false,
  );
});

test("upstream zero placeholders stay gaps and negative signal values remain valid", () => {
  const timestamps = [
    "2026-12-14T01:00:00.000Z",
    "2026-12-14T02:00:00.000Z",
    "2026-12-14T03:00:00.000Z",
  ];
  expect(
    reportedBuckets({
      name: "RSSI",
      kind: "gauge",
      timestamps,
      datasets: [{ label: "RSSI", data: [-90, 0, -104] }],
    }).map(({ value }) => value),
  ).toEqual([-90, null, -104]);
  expect(bucketLabel("gauge", "hour")).toBe("Hourly average");
  expect(bucketLabel("counter", "day")).toBe("Daily total");
});
