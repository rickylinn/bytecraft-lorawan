import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** "Showing a–b of n" with previous/next for offset-paged upstream lists. */
export function Pager({
  offset,
  limit,
  shown,
  total,
  fetching,
  onPage,
  onRefresh,
}: {
  offset: number;
  limit: number;
  shown: number;
  total: number;
  fetching: boolean;
  onPage: (offset: number) => void;
  onRefresh: () => void;
}) {
  if (total === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>
        Showing {Math.min(offset + 1, total)}–{Math.min(offset + shown, total)}{" "}
        of {total}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={fetching}
          onClick={onRefresh}
        >
          <RefreshCw
            className={fetching ? "motion-safe:animate-spin" : undefined}
          />{" "}
          Refresh
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={offset === 0}
          onClick={() => onPage(Math.max(0, offset - limit))}
        >
          <ChevronLeft /> Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={offset + limit >= total}
          onClick={() => onPage(offset + limit)}
        >
          Next <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

/** Reads a non-negative offset from the URL so paging survives reloads. */
export function offsetParam(params: URLSearchParams) {
  return Math.max(0, Number.parseInt(params.get("offset") ?? "0", 10) || 0);
}
