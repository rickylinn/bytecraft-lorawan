import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * One-click light/dark switch. Until the user picks, the system theme is
 * shown; the first click stores the opposite of what is on screen.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, setPreference } = useTheme();
  const dark = resolved === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark theme"
      title={dark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={() => setPreference(dark ? "light" : "dark")}
      className={cn(
        "relative inline-flex h-8 w-[3.75rem] shrink-0 items-center rounded-full border bg-muted p-0.5 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-0.5 left-0.5 size-[1.625rem] rounded-full bg-background shadow-sm ring-1 ring-border transition-transform duration-200 motion-reduce:transition-none",
          dark && "translate-x-7",
        )}
      />
      <Sun
        aria-hidden="true"
        className={cn(
          "relative z-10 mx-[0.3125rem] size-4 transition-colors",
          dark ? "text-muted-foreground" : "text-amber-600",
        )}
      />
      <Moon
        aria-hidden="true"
        className={cn(
          "relative z-10 ml-auto mr-[0.3125rem] size-4 transition-colors",
          dark ? "text-sky-300" : "text-muted-foreground",
        )}
      />
    </button>
  );
}
