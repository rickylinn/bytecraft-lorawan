import type { Metric } from "@bytecraft/shared";
type Bucket = { timestamp: string; value: number | null };

/** v4.20.2 represents absent metric buckets as zero with no presence flag. */
export function reportedBuckets(metric: Metric): Bucket[] {
  return metric.timestamps.map((timestamp, index) => {
    const points = metric.datasets.flatMap(({ data }) => {
      const value = data[index];
      return value !== undefined && Number.isFinite(value) && value !== 0
        ? [value]
        : [];
    });
    const value =
      points.length === 0
        ? null
        : metric.kind === "gauge"
          ? Math.max(...points)
          : points.reduce((total, point) => total + point, 0);
    return { timestamp, value };
  });
}

export function bucketLabel(kind: Metric["kind"], aggregation: string) {
  const period = { hour: "Hourly", day: "Daily", month: "Monthly" }[
    aggregation
  ];
  return `${period ?? "Period"} ${kind === "gauge" ? "average" : "total"}`;
}
