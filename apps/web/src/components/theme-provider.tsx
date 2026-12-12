"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import type { ThemePreference } from "@truck-desk/domain";

type ThemeContextValue = { theme: ThemePreference; setTheme: (value: ThemePreference) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = "truckdesk.theme.v1";

export function ThemeProvider({ initialTheme = "system", children }: PropsWithChildren<{ initialTheme?: ThemePreference }>) {
  const [theme, setThemeState] = useState<ThemePreference>(initialTheme);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "light" || stored === "dark" || stored === "system") setThemeState(stored);
    } catch { /* Storage may be unavailable; use the server preference. */ }
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    const resolved = theme === "system"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : theme;
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
      document.cookie = "truckdesk-theme=" + theme + "; path=/; max-age=31536000; samesite=lax";
    } catch { /* The server-side preference remains authoritative. */ }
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
