import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { accents, motions, themes, useTheme } from "@/lib/theme";

function Options<T extends string>({
  label,
  choices,
  selected,
  onChange,
}: {
  label: string;
  choices: readonly T[];
  selected: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span>{label}</span>
      <div className="options" role="group" aria-label={label}>
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={choice === selected}
            onClick={() => onChange(choice)}
          >
            {choice[0]?.toUpperCase()}
            {choice.slice(1)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AppearanceSettings() {
  const { theme, setTheme, accent, setAccent, motion, setMotion } = useTheme();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Application settings"
          title="Application settings"
        >
          <Settings />
        </Button>
      </DialogTrigger>
      <DialogContent title="Application settings" className="max-w-[560px]">
        <section className="space-y-2">
          <h3>Appearance</h3>
          <Options
            label="Theme"
            choices={themes}
            selected={theme}
            onChange={setTheme}
          />
          <Options
            label="Accent color"
            choices={accents}
            selected={accent}
            onChange={setAccent}
          />
          <Options
            label="Motion"
            choices={motions}
            selected={motion}
            onChange={setMotion}
          />
          <p className="text-xs leading-relaxed text-soft">
            These settings apply across ByteCraft in this browser. Readings keep
            updating with reduced motion.
          </p>
        </section>
        <DialogFooter>
          <DialogClose asChild>
            <Button>Done</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
