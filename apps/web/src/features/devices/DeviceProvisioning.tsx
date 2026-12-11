import { useState } from "react";
import { devEui, deviceProfileDetail } from "@bytecraft/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/features/forms/Field";
import { api, isApiError } from "@/lib/api";

type BarcodeDetectorConstructor = new (options: { formats: string[] }) => {
  detect: (bitmap: ImageBitmap) => Promise<{ rawValue: string }[]>;
};

type ScannedDevice = {
  devEui: string;
  joinEui: string;
  profile?: { id: string; name: string };
};

export function parseProvisioningCode(text: string) {
  const [type, version, join, device, ids] = text.trim().split(":");
  const joinEui = devEui.safeParse(join);
  const deviceEui = devEui.safeParse(device);
  if (
    type !== "LW" ||
    version !== "D0" ||
    !joinEui.success ||
    !deviceEui.success ||
    !ids ||
    !/^[0-9a-f]{8}$/i.test(ids)
  )
    return null;
  return {
    devEui: deviceEui.data,
    joinEui: joinEui.data,
    vendorId: parseInt(ids.slice(0, 4), 16),
    vendorProfileId: parseInt(ids.slice(4), 16),
  };
}

/** Decodes an image locally. Only catalog identifiers go to the server. */
export function DeviceProvisioning({
  onApply,
}: {
  onApply: (value: ScannedDevice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const Detector = (
    globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }
  ).BarcodeDetector;

  async function apply(text: string) {
    const parsed = parseProvisioningCode(text);
    if (!parsed) {
      setError("Enter a valid LoRaWAN LW:D0 provisioning code.");
      return;
    }
    setBusy(true);
    setError("");
    const { devEui, joinEui, vendorId, vendorProfileId } = parsed;
    let profile: ScannedDevice["profile"];
    try {
      const query = new URLSearchParams({
        vendorId: String(vendorId),
        vendorProfileId: String(vendorProfileId),
      });
      const result = await api(
        `/api/v1/global-device-profiles/by-vendor-profile?${query}`,
        { schema: deviceProfileDetail },
      );
      profile = { id: result.id, name: result.name };
    } catch (error) {
      if (!isApiError(error, 404)) {
        setError(
          "Could not look up the catalog profile. Check your connection and try again.",
        );
        return;
      }
    } finally {
      setBusy(false);
    }
    onApply({ devEui, joinEui, ...(profile && { profile }) });
    setCode("");
    setOpen(false);
  }

  async function readImage(file: File) {
    if (!Detector) return;
    setBusy(true);
    setError("");
    try {
      const bitmap = await createImageBitmap(file);
      let text: string | undefined;
      try {
        const [result] = await new Detector({ formats: ["qr_code"] }).detect(
          bitmap,
        );
        text = result?.rawValue;
      } finally {
        bitmap.close();
      }
      if (text) await apply(text);
      else setError("No QR code was found in this image.");
    } catch {
      setError(
        "Could not read this QR image. Paste the provisioning code instead.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Import provisioning code
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) {
            setOpen(next);
            if (!next) {
              setCode("");
              setError("");
            }
          }
        }}
      >
        <DialogContent
          title="Import provisioning code"
          description="Fill the device identifiers and find its profile using a LoRaWAN provisioning code."
        >
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {Detector && (
            <Field id="provisioning-image" label="Scan QR image">
              <Input
                id="provisioning-image"
                type="file"
                accept="image/*"
                capture="environment"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void readImage(file);
                }}
              />
            </Field>
          )}
          <Field id="provisioning-code" label="Provisioning code">
            <Input
              id="provisioning-code"
              value={code}
              maxLength={512}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Button
            type="button"
            disabled={busy || !code.trim()}
            onClick={() => void apply(code)}
          >
            Use provisioning code
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
