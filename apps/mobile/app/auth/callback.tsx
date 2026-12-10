import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { getSupabaseClient } from "@/lib/supabase";

function safeNext(value: string | string[] | undefined) {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate === "/reset-password" || candidate === "/onboarding" ? candidate : "/";
}

export default function AuthCallbackScreen() {
  const { code, next } = useLocalSearchParams<{ code?: string; next?: string }>();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function complete() {
      if (!code) {
        if (active) setError("This sign-in link is missing its authorization code. Request a fresh email and try again.");
        return;
      }
      const { error: exchangeError } = await getSupabaseClient().auth.exchangeCodeForSession(code);
      if (!active) return;
      if (exchangeError) {
        setError(exchangeError.message);
        return;
      }
      router.replace(safeNext(next) as never);
    }
    void complete();
    return () => { active = false; };
  }, [code, next]);

  return (
    <View style={styles.screen}>
      {error ? <Text style={styles.error}>{error}</Text> : <><ActivityIndicator size="large" color="#173B5E" /><Text style={styles.text}>Verifying your email…</Text></>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F7FA", alignItems: "center", justifyContent: "center", padding: 28 },
  text: { color: "#526579", marginTop: 14, fontSize: 14 },
  error: { color: "#B42318", textAlign: "center", lineHeight: 22, fontSize: 14 },
});
