import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A styled native <select>: accessible and keyboard-friendly by default. */
export function NativeSelect({
  className,
  ...props
}: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-(--control) w-full min-w-0 max-w-full rounded-sm border border-input bg-paper px-2 text-[13px] font-[550] transition-[color,box-shadow] focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20",
        className,
      )}
      {...props}
    />
  );
}
