import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { getSupabaseClient } from "@/lib/supabase";
import { getSupabaseFunctionErrorMessage } from "@/lib/supabase-function-error";
import { useAuth } from "@/lib/auth";

export default function OwnerOnboardingScreen() {
  const { session, refreshWorkspace } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function createWorkspace() {
    setError("");
    if (!session) return;
    if (displayName.trim().length < 2 || workspaceName.trim().length < 2) {
      setError("Enter your name and a business or fleet name (at least 2 characters each).");
      return;
    }

    setBusy(true);
    try {
      const { error: invokeError } = await getSupabaseClient().functions.invoke(
        "bootstrap-owner",
        { body: { displayName: displayName.trim(), workspaceName: workspaceName.trim() } },
      );
      if (invokeError) {
        throw new Error(await getSupabaseFunctionErrorMessage(
          invokeError, "Owner setup failed. Please try again.",
        ));
      }
      await refreshWorkspace();
      router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Owner setup failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>FIRST-TIME SETUP</Text>
        <Text style={styles.title}>Set up your workspace.</Text>
        <Text style={styles.subtitle}>This creates the first owner workspace for the private Truck Desk pilot.</Text>
        <Text style={styles.label}>YOUR NAME</Text>
        <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Owner name" placeholderTextColor="#8995A5" style={styles.input} editable={!busy} />
        <Text style={styles.label}>BUSINESS / FLEET NAME</Text>
        <TextInput value={workspaceName} onChangeText={setWorkspaceName} placeholder="e.g. Sharma Transport" placeholderTextColor="#8995A5" style={styles.input} editable={!busy} />
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Pressable onPress={createWorkspace} disabled={busy} style={[styles.button, busy && { opacity: 0.65 }]}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Create owner workspace</Text>}
        </Pressable>
        <Text style={styles.note}>Only the configured pilot owner email can complete this step. Workspace roles are assigned on the server, never by this device.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F7FA", justifyContent: "center", padding: 22 },
  card: { width: "100%", maxWidth: 500, alignSelf: "center", backgroundColor: "#FFFFFF", borderRadius: 20, padding: 24, borderWidth: 1, borderColor: "#E1E8EF" },
  eyebrow: { color: "#52718E", fontSize: 10, fontWeight: "900", letterSpacing: 1.8, marginBottom: 10 },
  title: { color: "#142B40", fontSize: 27, lineHeight: 33, fontWeight: "800" },
  subtitle: { color: "#68798A", fontSize: 13, lineHeight: 20, marginTop: 9, marginBottom: 22 },
  label: { color: "#526579", fontSize: 10, fontWeight: "900", letterSpacing: 1.1, marginBottom: 7, marginTop: 9 },
  input: { height: 50, backgroundColor: "#F9FBFC", borderColor: "#DCE4EB", borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, color: "#142B40", fontSize: 14, marginBottom: 9 },
  error: { color: "#B42318", backgroundColor: "#FEECEB", padding: 10, borderRadius: 8, fontSize: 12, marginTop: 8 },
  button: { height: 52, backgroundColor: "#173B5E", borderRadius: 11, alignItems: "center", justifyContent: "center", marginTop: 14 },
  buttonText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  note: { color: "#8794A2", fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 17 },
});
