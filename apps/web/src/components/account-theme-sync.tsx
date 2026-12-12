"use client";

import { useEffect } from "react";
import { useAuth } from "@clerk/nextjs";
import { createClient } from "@/lib/supabase/client";
import { useThemePreference } from "@/components/theme-provider";

export function AccountThemeSync() {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const { setTheme } = useThemePreference();

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) return;
    let active = true;
    void (async () => {
      try {
        const supabase = createClient(getToken);
        const { data, error } = await supabase.from("profiles")
          .select("theme_preference").eq("id", userId).maybeSingle();
        if (error) throw error;
        if (active && (data?.theme_preference === "light" || data?.theme_preference === "dark" || data?.theme_preference === "system")) {
          setTheme(data.theme_preference);
        }
      } catch (error) {
        console.warn("Truck Desk theme preference could not be synced:", error);
      }
    })();
    return () => { active = false; };
  }, [isLoaded, isSignedIn, userId, getToken, setTheme]);

  return null;
}
