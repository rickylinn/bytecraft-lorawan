import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createdResponse } from "@bytecraft/shared";
import type { DeviceProfileSummary } from "@bytecraft/shared";
import { CopyPlus, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { keys, profilePath, profileRoute } from "@/lib/queries";
import { Field, describedBy } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";

/**
 * Copies a global profile into a tenant, as ChirpStack's own "Copy device
 * profile" does: the copy is an independent tenant profile (ADR 050).
 */
export function CopyProfileButton({
  tenantId,
  profile,
  size = "sm",
}: {
  tenantId: string;
  profile: Pick<DeviceProfileSummary, "id" | "name">;
  size?: "sm" | "default";
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(profile.name);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const trimmed = name.trim();
  const copy = useMutation({
    mutationFn: () =>
      api(`${profilePath(tenantId)}/copy`, {
        method: "POST",
        body: { globalProfileId: profile.id, name: trimmed },
        schema: createdResponse,
      }),
    onSuccess: ({ id }) => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: keys.profiles(tenantId) });
      void navigate(profileRoute(tenantId, id));
    },
  });
  const error = trimmed.length === 0 ? "Enter a name." : undefined;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (copy.isPending) return;
        if (next) {
          setName(profile.name);
          copy.reset();
        }
        setOpen(next);
      }}
    >
      <Button
        type="button"
        variant="outline"
        size={size}
        onClick={() => setOpen(true)}
      >
        <CopyPlus /> Copy to tenant
        <span className="sr-only"> ({profile.name})</span>
      </Button>
      <DialogContent
        title="Copy to this tenant"
        description="The tenant gets its own editable profile with every setting of the library profile. Later library changes do not affect the copy."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!error) copy.mutate();
          }}
        >
          <MutationError error={copy.error} />
          <Field id="copy-name" label="Name" required error={error}>
            <Input
              id="copy-name"
              value={name}
              maxLength={100}
              autoFocus
              {...describedBy("copy-name", error)}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={copy.isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={copy.isPending || Boolean(error)}>
              {copy.isPending && <LoaderCircle className="animate-spin" />}
              Copy profile
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
