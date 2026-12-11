import { useMutation } from "@tanstack/react-query";
import { gatewayCertificate } from "@bytecraft/shared";
import type { GatewayCertificate as Certificate } from "@bytecraft/shared";
import { Download, KeyRound, LoaderCircle, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { SecretField } from "@/components/ui/secret-field";
import { api } from "@/lib/api";
import { gatewayPath } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { MutationError } from "@/features/forms/MutationError";

/** Saves text as a file without keeping a URL around. */
function save(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/x-pem-file" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Issues a client certificate for MQTT/TLS gateway authentication. The key
 * exists only in this dialog's state: it is not cached, stored or logged,
 * and ChirpStack cannot show it again (ADR 046).
 */
export function GatewayCertificateDialog({
  tenantId,
  gatewayId,
}: {
  tenantId: string;
  gatewayId: string;
}) {
  return (
    <ClientCertificateDialog
      path={`${gatewayPath(tenantId, gatewayId)}/certificate`}
      fileName={gatewayId}
      description="For gateway bridges that authenticate to the MQTT broker with TLS client certificates."
      intro={
        <>
          ChirpStack signs a new certificate for gateway{" "}
          <span className="font-mono text-foreground">{gatewayId}</span> with
          its gateway CA. The private key is shown once.
        </>
      }
    />
  );
}

/**
 * One-time client certificate dialog (gateways, ADR 046; MQTT integration,
 * ADR 056). The key lives only in dialog state and is dropped on close.
 */
export function ClientCertificateDialog({
  path,
  fileName,
  description,
  intro,
  triggerLabel = "Client certificate",
}: {
  path: string;
  fileName: string;
  description: string;
  intro: ReactNode;
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [issued, setIssued] = useState<Certificate | null>(null);
  const issue = useMutation({
    mutationFn: async () => {
      const result = await api(path, {
        method: "POST",
        body: {},
        schema: gatewayCertificate,
      });
      setIssued(result);
    },
    // Keep nothing in the mutation cache once the dialog lets go of it.
    gcTime: 0,
  });
  const close = () => {
    setOpen(false);
    setIssued(null);
    issue.reset();
  };
  const expires = formatTimestamp(issued?.expiresAt ?? null);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (issue.isPending) return;
        if (next) setOpen(true);
        else close();
      }}
    >
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <KeyRound /> {triggerLabel}
      </Button>
      <DialogContent
        title={issued ? "Certificate issued" : "Issue a client certificate?"}
        {...(!issued && {
          description,
        })}
        onInteractOutside={(event) => issued && event.preventDefault()}
      >
        {issued ? (
          <div className="space-y-4">
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertTitle>Save the private key now.</AlertTitle>
              <AlertDescription>
                ChirpStack returns it only once and ByteCraft does not store it.
                If it is lost, issue a new certificate.
              </AlertDescription>
            </Alert>
            <p className="text-sm">
              Expires{" "}
              <time
                dateTime={issued.expiresAt ?? undefined}
                title={expires.title}
              >
                {expires.label}
              </time>
              .
            </p>
            <SecretField label="Private key" value={issued.tlsKey} />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => save(`${fileName}.key`, issued.tlsKey)}
              >
                <Download /> Private key
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => save(`${fileName}.crt`, issued.tlsCert)}
              >
                <Download /> Certificate
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => save("ca.crt", issued.caCert)}
              >
                <Download /> CA certificate
              </Button>
            </div>
            <DialogFooter>
              <Button onClick={close}>I have saved the key</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <MutationError error={issue.error} />
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>{intro}</p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={issue.isPending}
                onClick={() => issue.mutate()}
              >
                {issue.isPending && <LoaderCircle className="animate-spin" />}
                Issue certificate
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
