import { AlertDialog as Primitive } from "radix-ui";
import { LoaderCircle } from "lucide-react";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "./button";
import { Input } from "./input";
import { Label } from "./label";
import { useReturnFocus } from "@/lib/returnFocus";

/**
 * Confirmation for destructive or irreversible actions. With `confirmText`
 * the user must type it (for example the tenant name) before confirming.
 * The dialog stays open while the action runs and shows its error.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  confirmText,
  pending = false,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  confirmText?: string;
  pending?: boolean;
  error?: ReactNode;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  const inputId = useId();
  const focus = useReturnFocus();
  const ready = !confirmText || typed === confirmText;
  return (
    <Primitive.Root
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) setTyped("");
        onOpenChange(next);
      }}
    >
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-[#08152a61]" />
        <Primitive.Content {...focus} className="modal max-w-[440px]">
          <Primitive.Title className="modal-header [overflow-wrap:anywhere]">
            {title}
          </Primitive.Title>
          <div className="modal-body">
            <Primitive.Description asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                {description}
              </div>
            </Primitive.Description>
            {confirmText && (
              <div className="space-y-2">
                <Label htmlFor={inputId}>
                  Type{" "}
                  <span className="font-mono font-semibold">{confirmText}</span>{" "}
                  to confirm
                </Label>
                <Input
                  id={inputId}
                  value={typed}
                  autoComplete="off"
                  onChange={(event) => setTyped(event.target.value)}
                />
              </div>
            )}
            {error}
            <div className="flex flex-wrap justify-end gap-2.5">
              <Primitive.Cancel asChild>
                <Button variant="outline" disabled={pending}>
                  Cancel
                </Button>
              </Primitive.Cancel>
              <Button
                variant="destructive"
                disabled={!ready || pending}
                onClick={onConfirm}
              >
                {pending && <LoaderCircle className="animate-spin" />}
                {confirmLabel}
              </Button>
            </div>
          </div>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
