"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import type { ThemePreference } from "@truck-desk/domain";

type ThemeContextValue = { theme: ThemePreference; setTheme: (value: ThemePreference) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ initialTheme = "system", children }: PropsWithChildren<{ initialTheme?: ThemePreference }>) {
  const [theme, setThemeState] = useState<ThemePreference>(initialTheme);
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = theme === "system" ? (media.matches ? "dark" : "light") : theme;
      root.dataset.theme = resolved;
      root.style.colorScheme = resolved;
    };
    apply();
    if (theme === "system") media.addEventListener("change", apply);
    try {
      document.cookie = "truckdesk-theme=" + theme + "; path=/; max-age=31536000; samesite=lax";
    } catch { /* The server-side preference remains authoritative. */ }
    return () => { if (theme === "system") media.removeEventListener("change", apply); };
  }, [theme]);
  const setTheme = useCallback((value: ThemePreference) => setThemeState(value), []);
  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
export function useThemePreference() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useThemePreference must be used within ThemeProvider.");
  return value;
}
