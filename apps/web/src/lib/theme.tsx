import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

export const themes = ["light", "dark", "system"] as const;
export const accents = ["teal", "indigo", "green"] as const;
export const motions = ["system", "reduced"] as const;

function usePreference<T extends string>(
  key: string,
  choices: readonly [T, ...T[]],
) {
  const [current, setCurrent] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return choices.find((choice) => choice === saved) ?? choices[0];
    } catch {
      return choices[0];
    }
  });

  function select(value: T) {
    setCurrent(value);
    try {
      localStorage.setItem(key, value);
    } catch {
      // The setting still applies until this page is reloaded.
    }
  }
  return [current, select] as const;
}

function useAppearance() {
  const [theme, setTheme] = usePreference("bytecraft.theme", themes);
  const [accent, setAccent] = usePreference("bytecraft.accent", accents);
  const [motion, setMotion] = usePreference("bytecraft.motion", motions);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && media.matches),
      );
    apply();
    if (theme !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;
    document.documentElement.dataset.motion = motion;
  }, [accent, motion]);

  return { theme, setTheme, accent, setAccent, motion, setMotion };
}

const ThemeContext = createContext<ReturnType<typeof useAppearance> | null>(
  null,
);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const appearance = useAppearance();
  return <ThemeContext value={appearance}>{children}</ThemeContext>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme requires ThemeProvider.");
  return context;
}
