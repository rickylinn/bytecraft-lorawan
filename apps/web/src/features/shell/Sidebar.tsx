import {
  Building2,
  KeyRound,
  LayoutDashboard,
  PanelsTopLeft,
  Network,
  Radio,
  Library,
  SlidersHorizontal,
  Users,
  AppWindow,
  Gauge,
  Globe,
  Waypoints,
} from "lucide-react";
import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { visibleNavigation } from "@/lib/access";
import type { NavSection } from "@/lib/access";
import { useMe } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";
import { TenantSwitcher } from "./TenantSwitcher";

const icons: Record<string, ReactNode> = {
  dashboard: <Gauge />,
  regions: <Globe />,
  tenants: <Building2 />,
  overview: <LayoutDashboard />,
  "tenant-dashboard": <PanelsTopLeft />,
  gateways: <Radio />,
  "relay-gateways": <Waypoints />,
  "device-profiles": <SlidersHorizontal />,
  "profile-library": <Library />,
  applications: <AppWindow />,
  "tenant-users": <Users />,
  "tenant-api-keys": <KeyRound />,
  "admin-users": <Users />,
  "admin-api-keys": <KeyRound />,
};

const sections: { id: NavSection; label: string }[] = [
  { id: "workspace", label: "Workspace" },
  { id: "tenant", label: "Tenant" },
  { id: "administration", label: "Administration" },
];

export function Sidebar({
  tenantId,
  onNavigate,
}: {
  tenantId: string | undefined;
  onNavigate?: () => void;
}) {
  const { data: me } = useMe();
  if (!me) return null;
  const items = visibleNavigation(me, tenantId);
  return (
    <div className="flex h-full flex-col gap-4 px-3 pb-3">
      <div className="-mx-3 flex h-(--bar) shrink-0 items-center border-b px-5">
        <Brand />
      </div>
      <TenantSwitcher tenantId={tenantId} {...(onNavigate && { onNavigate })} />
      <nav
        aria-label="Main"
        className="flex flex-1 flex-col gap-4 overflow-y-auto"
      >
        {sections.map((section) => {
          const entries = items.filter((item) => item.section === section.id);
          if (entries.length === 0) return null;
          return (
            <div key={section.id}>
              <p className="px-2 pb-1.5 text-xs font-semibold text-muted-foreground">
                {section.label}
              </p>
              <ul className="space-y-0.5">
                {entries.map((item) => (
                  <li key={item.id}>
                    <NavLink
                      to={item.href}
                      end
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          "flex items-center gap-2.5 min-h-(--control) rounded-md px-2 py-1.5 text-[13px] font-medium text-sidebar-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4 [&_svg]:text-muted-foreground",
                          isActive &&
                            "bg-sidebar-active font-semibold text-primary-text [&_svg]:text-primary",
                        )
                      }
                    >
                      {icons[item.id] ?? <Network />}
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
    </div>
  );
}
