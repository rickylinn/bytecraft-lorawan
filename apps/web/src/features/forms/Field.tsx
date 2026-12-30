import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";

/** Label, control, help and error, wired for assistive technology. */
export function Field({
  id,
  label,
  required,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  help?: ReactNode;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="@container min-w-0">
      <div className="grid items-start gap-1.5 @min-[420px]:grid-cols-[minmax(115px,30%)_minmax(0,1fr)] @min-[420px]:gap-3">
        <Label
          className="@min-[420px]:flex @min-[420px]:min-h-(--control) @min-[420px]:items-center"
          htmlFor={id}
        >
          {label}
          {required && (
            <span className="text-destructive" aria-hidden="true">
              *
            </span>
          )}
        </Label>
        <div className="min-w-0 space-y-1.5">
          {children}
          {help && (
            <p id={`${id}-help`} className="text-xs text-muted-foreground">
              {help}
            </p>
          )}
          {error && (
            <p id={`${id}-error`} className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** aria props for a control rendered inside <Field>. */
export function describedBy(id: string, error?: string, help?: boolean) {
  const ids = [help && `${id}-help`, error && `${id}-error`].filter(Boolean);
  return {
    "aria-invalid": Boolean(error),
    ...(ids.length && { "aria-describedby": ids.join(" ") }),
  };
}

/** A switch or checkbox with its label and explanation on one row. */
export function ToggleRow({
  id,
  label,
  description,
  control,
}: {
  id: string;
  label: string;
  description?: ReactNode;
  control: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-2 last:border-0">
      <div className="space-y-0.5">
        <Label htmlFor={id}>{label}</Label>
        {description && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      {control}
    </div>
  );
}
