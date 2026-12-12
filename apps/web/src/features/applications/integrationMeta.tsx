// Presentation of ChirpStack's application integrations: a generic icon, a
// one-line purpose and a group. Icons are generic (lucide), not vendor logos.
import type { IntegrationKind } from "@bytecraft/shared";
import {
  BellRing,
  Boxes,
  Cloud,
  Database,
  Gauge,
  LayoutDashboard,
  Smartphone,
  Webhook,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type IntegrationGroup = "webhooks" | "data" | "platforms" | "cloud";

export const integrationGroups: {
  id: IntegrationGroup;
  title: string;
  description: string;
}[] = [
  {
    id: "webhooks",
    title: "Webhooks and automation",
    description: "Push device events to your own endpoints and workflows.",
  },
  {
    id: "data",
    title: "Time-series data",
    description: "Store decoded measurements for charts and analysis.",
  },
  {
    id: "platforms",
    title: "IoT platforms",
    description: "Forward telemetry to dashboards and device platforms.",
  },
  {
    id: "cloud",
    title: "Cloud messaging",
    description: "Publish events to a cloud provider's messaging service.",
  },
];

export const integrationMeta: Record<
  IntegrationKind,
  {
    icon: LucideIcon;
    group: IntegrationGroup;
    summary: string;
    /** Tailwind classes for the icon tile. */
    tone: string;
  }
> = {
  http: {
    icon: Webhook,
    group: "webhooks",
    summary: "POST events as JSON or Protobuf to one or more URLs.",
    tone: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  },
  ifttt: {
    icon: Zap,
    group: "webhooks",
    summary: "Trigger IFTTT applets from uplink values.",
    tone: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  },
  influxdb: {
    icon: Database,
    group: "data",
    summary: "Write decoded measurements to an InfluxDB database.",
    tone: "bg-violet-500/12 text-violet-700 dark:text-violet-300",
  },
  thingsboard: {
    icon: LayoutDashboard,
    group: "platforms",
    summary: "Send telemetry and attributes to a ThingsBoard server.",
    tone: "bg-teal-500/12 text-teal-700 dark:text-teal-300",
  },
  mydevices: {
    icon: Gauge,
    group: "platforms",
    summary: "Forward uplinks to the myDevices dashboard.",
    tone: "bg-teal-500/12 text-teal-700 dark:text-teal-300",
  },
  "pilot-things": {
    icon: Boxes,
    group: "platforms",
    summary: "Forward uplinks to a Pilot Things server.",
    tone: "bg-teal-500/12 text-teal-700 dark:text-teal-300",
  },
  blynk: {
    icon: Smartphone,
    group: "platforms",
    summary: "Send decoded values to Blynk apps.",
    tone: "bg-teal-500/12 text-teal-700 dark:text-teal-300",
  },
  "gcp-pub-sub": {
    icon: Cloud,
    group: "cloud",
    summary: "Publish events to a Google Cloud Pub/Sub topic.",
    tone: "bg-amber-500/14 text-amber-700 dark:text-amber-300",
  },
  "aws-sns": {
    icon: BellRing,
    group: "cloud",
    summary: "Publish events to an Amazon SNS topic.",
    tone: "bg-amber-500/14 text-amber-700 dark:text-amber-300",
  },
  "azure-service-bus": {
    icon: Workflow,
    group: "cloud",
    summary: "Send events to an Azure Service Bus queue or topic.",
    tone: "bg-amber-500/14 text-amber-700 dark:text-amber-300",
  },
};

/** The integration's icon on its tinted tile (decorative). */
export function IntegrationIcon({ kind }: { kind: IntegrationKind }) {
  const { icon: Icon, tone } = integrationMeta[kind];
  return (
    <span
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-xl",
        tone,
      )}
      aria-hidden="true"
    >
      <Icon className="size-5" />
    </span>
  );
}
