import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { Appearance } from "react-native";
import * as SecureStore from "expo-secure-store";
import { DEFAULT_USER_PREFERENCES, DEFAULT_WORKSPACE_PREFERENCES, SUPPORTED_CURRENCIES, type CurrencyCode, type ThemePreference } from "@truck-desk/domain";
import { useAuth } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase";

type PreferencesValue = {
  theme: ThemePreference;
  displayCurrency: CurrencyCode;
  businessCurrency: CurrencyCode;
  ready: boolean;
  setTheme: (value: ThemePreference) => Promise<void>;
  setDisplayCurrency: (value: CurrencyCode) => Promise<void>;
  setBusinessCurrency: (value: CurrencyCode) => Promise<void>;
};
const PreferencesContext = createContext<PreferencesValue | null>(null);
const STORAGE_KEY = "truckdesk.preferences.v1";
type StoredPreferences = { theme: ThemePreference; displayCurrency: CurrencyCode; businessCurrency: CurrencyCode };

export function PreferencesProvider({ children }: PropsWithChildren) {
  const { session, workspaceId } = useAuth();
  const userId = session?.user.id;
  const [theme, setThemeState] = useState<ThemePreference>(DEFAULT_USER_PREFERENCES.theme);
  const [displayCurrency, setDisplayCurrencyState] = useState<CurrencyCode>(DEFAULT_USER_PREFERENCES.displayCurrency);
  const [businessCurrency, setBusinessCurrencyState] = useState<CurrencyCode>(DEFAULT_WORKSPACE_PREFERENCES.businessCurrency);
  const [ready, setReady] = useState(false);

  const applyTheme = useCallback((value: ThemePreference) => {
    setThemeState(value);
    Appearance.setColorScheme(value === "system" ? "unspecified" : value);
  }, []);

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(STORAGE_KEY).then((raw) => {
      if (!active) return;
      if (raw) {
        try {
          const stored = JSON.parse(raw) as Partial<StoredPreferences>;
          if (stored.theme === "light" || stored.theme === "dark" || stored.theme === "system") applyTheme(stored.theme);
          if (stored.displayCurrency && (SUPPORTED_CURRENCIES as readonly string[]).includes(stored.displayCurrency)) setDisplayCurrencyState(stored.displayCurrency);
          if (stored.businessCurrency && (SUPPORTED_CURRENCIES as readonly string[]).includes(stored.businessCurrency)) setBusinessCurrencyState(stored.businessCurrency);
        } catch { /* Ignore an invalid local preference cache. */ }
      }
      setReady(true);
    }).catch(() => setReady(true));
    return () => { active = false; };
  }, [applyTheme]);

  useEffect(() => {
    if (!ready || !userId || !workspaceId) return;
    let active = true;
    void (async () => {
      try {
        const supabase = getSupabaseClient();
        const [{ data: profile }, { data: workspace }] = await Promise.all([
          supabase.from("profiles").select("theme_preference, display_currency").eq("id", userId).maybeSingle(),
          supabase.from("workspaces").select("business_currency").eq("id", workspaceId).maybeSingle(),
        ]);
        if (!active) return;
        if (profile?.theme_preference === "light" || profile?.theme_preference === "dark" || profile?.theme_preference === "system") applyTheme(profile.theme_preference);
        if (profile?.display_currency && (SUPPORTED_CURRENCIES as readonly string[]).includes(profile.display_currency)) setDisplayCurrencyState(profile.display_currency as CurrencyCode);
        if (workspace?.business_currency && (SUPPORTED_CURRENCIES as readonly string[]).includes(workspace.business_currency)) setBusinessCurrencyState(workspace.business_currency as CurrencyCode);
      } catch (error) {
        console.warn("Truck Desk preferences could not be synced:", error);
      }
    })();
    return () => { active = false; };
  }, [ready, userId, workspaceId, applyTheme]);

  const persist = useCallback(async (next: StoredPreferences) => {
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(next));
  }, []);

  const setTheme = useCallback(async (value: ThemePreference) => {
    applyTheme(value);
    const next = { theme: value, displayCurrency, businessCurrency };
    await persist(next);
    if (userId) {
      const { error } = await getSupabaseClient().from("profiles").update({ theme_preference: value, updated_at: new Date().toISOString() }).eq("id", userId);
      if (error) throw error;
    }
  }, [applyTheme, displayCurrency, businessCurrency, persist, userId]);

  const setDisplayCurrency = useCallback(async (value: CurrencyCode) => {
    setDisplayCurrencyState(value);
    await persist({ theme, displayCurrency: value, businessCurrency });
    if (userId) {
      const { error } = await getSupabaseClient().from("profiles").update({ display_currency: value, updated_at: new Date().toISOString() }).eq("id", userId);
      if (error) throw error;
    }
  }, [theme, businessCurrency, persist, userId]);

  const setBusinessCurrency = useCallback(async (value: CurrencyCode) => {
    setBusinessCurrencyState(value);
    await persist({ theme, displayCurrency, businessCurrency: value });
    if (workspaceId) {
      const { error } = await getSupabaseClient().from("workspaces").update({ business_currency: value, updated_at: new Date().toISOString() }).eq("id", workspaceId);
      if (error) throw error;
    }
  }, [theme, displayCurrency, persist, workspaceId]);

  const value = useMemo(() => ({ theme, displayCurrency, businessCurrency, ready, setTheme, setDisplayCurrency, setBusinessCurrency }), [theme, displayCurrency, businessCurrency, ready, setTheme, setDisplayCurrency, setBusinessCurrency]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("usePreferences must be used within PreferencesProvider.");
  return value;
}
