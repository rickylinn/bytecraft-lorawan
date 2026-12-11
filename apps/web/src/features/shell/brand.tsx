import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * ByteCraft mark: a byte of pixels sending radio waves, on a teal-to-blue
 * tile. The same artwork is served as /favicon.svg. Not a registered logo.
 */
export function BrandMark({ className }: { className?: string }) {
  const gradient = useId();
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("size-8 shrink-0", className)}
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#13a896" />
          <stop offset="1" stopColor="#1c5fc2" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${gradient})`} />
      <g fill="#fff">
        <rect x="6" y="15" width="5.25" height="5.25" rx="1.3" />
        <rect
          x="12.5"
          y="15"
          width="5.25"
          height="5.25"
          rx="1.3"
          opacity="0.6"
        />
        <rect x="6" y="21.5" width="5.25" height="5.25" rx="1.3" />
        <rect x="12.5" y="21.5" width="5.25" height="5.25" rx="1.3" />
      </g>
      <g fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round">
        <path d="M18.5 9a5 5 0 0 1 5 5" />
        <path d="M18.5 4a10 10 0 0 1 10 10" opacity="0.78" />
      </g>
    </svg>
  );
}

/** Mark plus wordmark; "Craft" takes the brand colour. */
export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <BrandMark />
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight">
          Byte<span className="text-primary-text">Craft</span>
        </span>
        <span className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          LoRaWAN
        </span>
      </span>
    </span>
  );
}
