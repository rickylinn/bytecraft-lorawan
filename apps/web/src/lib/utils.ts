import { clsx } from "clsx";
import type { ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Local time for display, with the exact UTC instant available as a title. */
export function formatTimestamp(value: string | null) {
  if (!value) return { label: "—", title: "Unknown" };
  const date = new Date(value);
  return {
    label: new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date),
    title: date.toISOString(),
  };
}

/** Accepts only same-app relative paths as post-login destinations. */
export function safeNext(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.includes("\\") || value.startsWith("/login")) return "/";
  return value;
}
