import { Menu } from "lucide-react";
import { useState } from "react";
import { Outlet, useMatch } from "react-router";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Sidebar } from "./Sidebar";
import { AppearanceSettings } from "./AppearanceSettings";
import { GlobalSearch } from "@/features/monitoring/GlobalSearch";
import { UserMenu } from "./UserMenu";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function AppShell() {
  const tenantMatch = useMatch("/tenants/:tenantId/*");
  // "/tenants/new" is a page, not a tenant: only UUIDs select a tenant.
  const matched = tenantMatch?.params.tenantId;
  const tenantId = matched && UUID.test(matched) ? matched : undefined;
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-svh">
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
        <Sidebar tenantId={tenantId} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-(--bar) items-center gap-1.5 border-b bg-card px-(--gutter)">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                aria-label="Open navigation"
              >
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent title="Navigation">
              <Sidebar tenantId={tenantId} onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <div className="flex min-w-0 flex-1 pr-2">
            <GlobalSearch />
          </div>
          <AppearanceSettings />
          <UserMenu />
        </header>
        <main
          id="content"
          tabIndex={-1}
          className="mx-auto w-full max-w-(--max-width) flex-1 px-(--gutter) py-5 focus:outline-none"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
