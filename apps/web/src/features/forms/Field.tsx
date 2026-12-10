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
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {required && (
          <span className="text-destructive" aria-hidden="true">
            *
          </span>
        )}
      </Label>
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
    <div className="flex items-start justify-between gap-4 rounded-lg border px-3 py-2.5">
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
