import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "./button";
import { Input } from "./input";
import { Label } from "./label";

/**
 * One-time display of a secret ChirpStack returns only once. The value lives
 * in component state only and disappears when the dialog closes.
 */
export function SecretField({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          readOnly
          type={shown ? "text" : "password"}
          value={value}
          autoComplete="off"
          spellCheck={false}
          onFocus={(event) => event.currentTarget.select()}
          className="font-mono text-xs"
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => setShown((value) => !value)}
          aria-pressed={shown}
        >
          {shown ? <EyeOff /> : <Eye />}
          <span className="sr-only">
            {shown ? "Hide" : "Show"} {label}
          </span>
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            });
          }}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}
