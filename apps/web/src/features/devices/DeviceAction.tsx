import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { MutationError } from "@/features/forms/MutationError";
import { ApiError } from "@/lib/api";

type Action = {
  label: string;
  description: ReactNode;
  confirmText?: string;
  run: () => Promise<void>;
};

const isUncertain = (error: unknown) =>
  error instanceof ApiError && [0, 499, 502, 503, 504].includes(error.status);

export const confirmed = { confirm: true } as const;

/** Keep sensitive action inputs out of the query and mutation caches. */
export function useDeviceAction() {
  const [action, setAction] = useState<Action>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const pending = useRef(false);

  async function run(call: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await call();
      setAction(undefined);
    } catch (error) {
      setError(error);
      // Close destructive confirmation on uncertain outcome. The operator
      // can refresh the resource before starting a new action.
      if (isUncertain(error)) {
        setAction(undefined);
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return {
    busy,
    run,
    ask: (next: Action) => {
      if (pending.current) return;
      setError(undefined);
      setAction(next);
    },
    feedback: (
      <>
        {!action && (
          <MutationError error={error} uncertain={isUncertain(error)} />
        )}
        {action && (
          <ConfirmDialog
            open
            onOpenChange={(open) => {
              if (!open) setAction(undefined);
            }}
            title={action.label}
            description={action.description}
            confirmLabel={action.label}
            {...(action.confirmText && { confirmText: action.confirmText })}
            pending={busy}
            onConfirm={() => void run(action.run)}
            error={
              <MutationError error={error} uncertain={isUncertain(error)} />
            }
          />
        )}
      </>
    ),
  };
}
