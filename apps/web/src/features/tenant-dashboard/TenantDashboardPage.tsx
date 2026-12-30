import { uuid } from "@bytecraft/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import { useParams } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import { PageHeader } from "@/features/shell/PageHeader";
import {
  AccessDenied,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";
import { tenantAccess } from "@/lib/access";
import { tenantQuery, useMe } from "@/lib/queries";
import { cn } from "@/lib/utils";
import {
  MAX_WIDGETS,
  dashboardStorageKey,
  moveWidget,
  readDashboard,
  saveDashboard,
  widgetLabels,
} from "./layout";
import type { DashboardWidget } from "./layout";
import { WidgetContent } from "./WidgetContent";
import { WidgetEditor } from "./WidgetEditor";

export function TenantDashboardPage() {
  const { tenantId = "" } = useParams();
  const { data: me } = useMe();
  const validId = uuid.safeParse(tenantId);
  const authorized = Boolean(
    me &&
    validId.success &&
    (me.user.isAdmin || tenantAccess(me, tenantId).member),
  );
  const tenant = useQuery({ ...tenantQuery(tenantId), enabled: authorized });
  if (!me) return <PageSkeleton />;
  if (!authorized) return <AccessDenied />;
  if (tenant.isPending) return <PageSkeleton />;
  if (tenant.isError)
    return (
      <QueryFailure
        error={tenant.error}
        onRetry={() => void tenant.refetch()}
      />
    );
  const storageKey = dashboardStorageKey(me.user.id, tenantId);
  return (
    <TenantDashboard
      key={storageKey}
      tenantId={tenantId}
      tenantName={tenant.data.name}
      storageKey={storageKey}
    />
  );
}

function TenantDashboard({
  tenantId,
  tenantName,
  storageKey,
}: {
  tenantId: string;
  tenantName: string;
  storageKey: string;
}) {
  const [saved, setSaved] = useState(() => {
    try {
      return readDashboard(window.localStorage, storageKey);
    } catch {
      return [];
    }
  });
  const [draft, setDraft] = useState<DashboardWidget[] | null>(null);
  const [editor, setEditor] = useState<{ widget?: DashboardWidget }>();
  const [reset, setReset] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [over, setOver] = useState("");
  const drag = useRef<{ id: string; pointer: number } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const editing = draft !== null;
  const widgets = draft ?? saved;

  function save() {
    if (!draft) return;
    try {
      saveDashboard(window.localStorage, storageKey, draft);
    } catch {
      setStorageError(true);
      return;
    }
    setSaved(draft);
    setDraft(null);
    setStorageError(false);
    setAnnouncement("Layout saved in this browser.");
  }

  function move(id: string, target: string) {
    if (!draft) return;
    const reordered = moveWidget(draft, id, target);
    if (reordered === draft) return;
    const position = reordered.findIndex((widget) => widget.id === id);
    setDraft(reordered);
    setAnnouncement(
      `${reordered[position]?.title} moved to position ${position + 1}.`,
    );
  }

  function dropTarget(event: PointerEvent<HTMLButtonElement>) {
    const element = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-dashboard-widget]");
    return element && grid.current?.contains(element)
      ? (element.dataset.dashboardWidget ?? "")
      : "";
  }

  function endDrag() {
    drag.current = null;
    setOver("");
  }

  return (
    <>
      <UnsavedChangesGuard dirty={editing && draft !== saved} />
      <PageHeader
        title="Dashboard"
        crumbs={[
          { label: tenantName, to: `/tenants/${tenantId}` },
          { label: "Dashboard" },
        ]}
        actions={
          editing ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={widgets.length >= MAX_WIDGETS}
                onClick={() => setEditor({})}
              >
                <Plus /> Add widget
              </Button>
              <Button
                variant="outline"
                disabled={!widgets.length}
                onClick={() => setReset(true)}
              >
                Reset layout
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setDraft(null);
                  setStorageError(false);
                  setAnnouncement("Layout changes canceled.");
                }}
              >
                Cancel
              </Button>
              <Button onClick={save}>Save layout</Button>
            </div>
          ) : (
            <Button
              variant="outline"
              onClick={() => {
                setDraft(saved);
                setAnnouncement("");
              }}
            >
              <Pencil /> Edit layout
            </Button>
          )
        }
      />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {storageError && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive p-3 text-sm text-destructive"
        >
          The layout could not be saved in this browser. Your edits are still
          open.
        </p>
      )}
      {editing && widgets.length > 0 && (
        <p className="mb-4 text-sm text-muted-foreground">
          Drag widgets by their handles or use the move buttons. Save the layout
          to keep your changes.
        </p>
      )}
      {widgets.length === 0 ? (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>No widgets yet</CardTitle>
            <CardDescription>
              Add a widget to follow a device measurement or state.
            </CardDescription>
          </CardHeader>
          {!editing && (
            <CardContent>
              <Button
                onClick={() => {
                  setDraft(saved);
                  setEditor({});
                }}
              >
                <Plus /> Add widget
              </Button>
            </CardContent>
          )}
        </Card>
      ) : (
        <div ref={grid} className="grid items-start gap-(--gap) md:grid-cols-2">
          {widgets.map((widget, index) => (
            <Card
              data-dashboard-widget={widget.id}
              key={widget.id}
              className={cn(
                widget.kind === "table" && "md:col-span-2",
                over === widget.id &&
                  drag.current?.id !== widget.id &&
                  "ring-2 ring-primary",
              )}
            >
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle className="break-words">{widget.title}</CardTitle>
                  <CardDescription>{widgetLabels[widget.kind]}</CardDescription>
                </div>
                {editing && (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Drag ${widget.title}`}
                      className="size-8 touch-none cursor-grab active:cursor-grabbing"
                      onPointerDown={(event) => {
                        if (!event.isPrimary || event.button !== 0) return;
                        drag.current = {
                          id: widget.id,
                          pointer: event.pointerId,
                        };
                        event.currentTarget.setPointerCapture(event.pointerId);
                      }}
                      onPointerMove={(event) => {
                        if (drag.current?.pointer === event.pointerId)
                          setOver(dropTarget(event));
                      }}
                      onPointerUp={(event) => {
                        if (drag.current?.pointer !== event.pointerId) return;
                        move(widget.id, dropTarget(event));
                        endDrag();
                      }}
                      onLostPointerCapture={endDrag}
                      onKeyDown={(event) => {
                        if (
                          event.key !== "ArrowUp" &&
                          event.key !== "ArrowDown"
                        )
                          return;
                        event.preventDefault();
                        const adjacent =
                          widgets[index + (event.key === "ArrowUp" ? -1 : 1)];
                        if (adjacent) move(widget.id, adjacent.id);
                      }}
                    >
                      <GripVertical />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Move ${widget.title} up`}
                      disabled={index === 0}
                      onClick={() => move(widget.id, widgets[index - 1]!.id)}
                    >
                      <ChevronUp />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Move ${widget.title} down`}
                      disabled={index === widgets.length - 1}
                      onClick={() => move(widget.id, widgets[index + 1]!.id)}
                    >
                      <ChevronDown />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Edit ${widget.title}`}
                      onClick={() => setEditor({ widget })}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Remove ${widget.title}`}
                      onClick={() => {
                        setDraft(widgets.filter(({ id }) => id !== widget.id));
                        setAnnouncement(
                          `${widget.title} removed from the draft.`,
                        );
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                )}
              </CardHeader>
              <CardContent>
                <WidgetContent tenantId={tenantId} widget={widget} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {editor && (
        <WidgetEditor
          tenantId={tenantId}
          widget={editor.widget}
          onClose={() => setEditor(undefined)}
          onApply={(widget) => {
            setDraft(
              editor.widget
                ? widgets.map((item) => (item.id === widget.id ? widget : item))
                : [...widgets, widget],
            );
            setEditor(undefined);
            setAnnouncement(`${widget.title} added to the draft layout.`);
          }}
        />
      )}
      <ConfirmDialog
        open={reset}
        onOpenChange={setReset}
        title="Reset layout?"
        description="Remove all widgets from the current draft. Choose Save layout to keep the reset."
        confirmLabel="Reset draft"
        onConfirm={() => {
          setDraft([]);
          setReset(false);
          setAnnouncement("Draft layout reset.");
        }}
      />
    </>
  );
}
