import type { GatewayLocation, GatewayState } from "@bytecraft/shared";
import { Circle, CircleCheck, CircleDashed } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatTimestamp } from "@/lib/utils";

const STATES: Record<
  GatewayState,
  {
    label: string;
    variant: "success" | "outline" | "muted";
    icon: typeof Circle;
  }
> = {
  online: { label: "Online", variant: "success", icon: CircleCheck },
  offline: { label: "Offline", variant: "outline", icon: Circle },
  neverSeen: { label: "Never seen", variant: "muted", icon: CircleDashed },
};

/**
 * ChirpStack's own state: online when the last status report is newer than
 * twice the stats interval. ByteCraft does not compute it.
 */
export function GatewayStateBadge({ state }: { state: GatewayState }) {
  const { label, variant, icon: Icon } = STATES[state];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
}

export function Timestamp({ value }: { value: string | null }) {
  const { label, title } = formatTimestamp(value);
  return value ? (
    <time dateTime={value} title={title}>
      {label}
    </time>
  ) : (
    <span title={title}>{label}</span>
  );
}

const coordinate = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 6,
});

export function formatLocation(location: GatewayLocation | null) {
  if (!location) return "Not set";
  return `${coordinate.format(location.latitude)}, ${coordinate.format(location.longitude)} · ${coordinate.format(location.altitude)} m`;
}
