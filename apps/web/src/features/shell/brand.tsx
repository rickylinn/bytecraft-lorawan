import { cn } from "@/lib/utils";

/** Simple geometric wordmark; not a registered logo. */
export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-7 shrink-0 text-primary"
      >
        <rect
          x="2"
          y="2"
          width="20"
          height="20"
          rx="6"
          fill="currentColor"
          opacity="0.14"
        />
        <path
          d="M7 16.5a7 7 0 0 1 10 0M9.5 13.5a3.5 3.5 0 0 1 5 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="12" cy="10" r="1.4" fill="currentColor" />
      </svg>
      <span className="flex flex-col leading-none">
        <span className="text-sm font-semibold tracking-tight">Bytecraft</span>
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          LoRaWAN
        </span>
      </span>
    </span>
  );
}
