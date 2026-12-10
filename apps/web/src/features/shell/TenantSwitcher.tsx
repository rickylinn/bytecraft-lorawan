import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronsUpDown, List } from "lucide-react";
import { useNavigate } from "react-router";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { tenantQuery, tenantsQuery } from "@/lib/queries";

/** Lists tenants ChirpStack returns for this user (upstream-filtered). */
export function TenantSwitcher({
  tenantId,
  onNavigate,
}: {
  tenantId: string | undefined;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const tenants = useQuery(tenantsQuery("", 0, 25));
  const current = useQuery({
    ...tenantQuery(tenantId ?? ""),
    enabled: Boolean(tenantId),
  });
  const go = (path: string) => {
    onNavigate?.();
    void navigate(path);
  };
  const label = tenantId
    ? (current.data?.name ??
      (current.isError ? "Unavailable tenant" : "Loading…"))
    : "Select a tenant";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-2 rounded-lg border bg-card px-2.5 py-2 text-left text-sm shadow-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <Building2 className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] text-muted-foreground">
            Tenant
          </span>
          <span className="block truncate font-medium">{label}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Switch tenant</DropdownMenuLabel>
        {tenants.isPending && (
          <DropdownMenuItem disabled>Loading…</DropdownMenuItem>
        )}
        {tenants.isError && (
          <DropdownMenuItem disabled>
            Tenants could not be loaded
          </DropdownMenuItem>
        )}
        {tenants.data?.items.length === 0 && (
          <DropdownMenuItem disabled>No tenants available</DropdownMenuItem>
        )}
        {tenants.data?.items.map((tenant) => (
          <DropdownMenuItem
            key={tenant.id}
            onSelect={() => go(`/tenants/${tenant.id}`)}
            aria-current={tenant.id === tenantId ? "true" : undefined}
          >
            <span className="truncate">{tenant.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => go("/tenants")}>
          <List />
          {tenants.data && tenants.data.totalCount > tenants.data.items.length
            ? `All ${tenants.data.totalCount} tenants`
            : "Browse tenants"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
