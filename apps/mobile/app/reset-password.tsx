import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { getSupabaseClient } from "@/lib/supabase";

export default function ResetPasswordScreen() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function updatePassword() {
    setError("");
    setSuccess("");
    if (password.length < 8) { setError("Use at least 8 characters."); return; }
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      const { error: updateError } = await getSupabaseClient().auth.updateUser({ password });
      if (updateError) throw updateError;
      setSuccess("Password updated. You are signed in.");
      router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.title}>Choose a new password.</Text>
        <Text style={styles.subtitle}>Use at least 8 characters and keep it unique to Truck Desk.</Text>
        <TextInput value={password} onChangeText={setPassword} placeholder="New password" secureTextEntry autoCapitalize="none" style={styles.input} editable={!busy} />
        <TextInput value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Confirm new password" secureTextEntry autoCapitalize="none" style={styles.input} editable={!busy} />
        {!!error && <Text style={styles.error}>{error}</Text>}
        {!!success && <Text style={styles.success}>{success}</Text>}
        <Pressable onPress={updatePassword} disabled={busy} style={styles.button}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Update password</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F7FA", justifyContent: "center", padding: 22 },
  card: { maxWidth: 500, width: "100%", alignSelf: "center", backgroundColor: "#FFFFFF", borderRadius: 18, padding: 24, borderColor: "#E1E8EF", borderWidth: 1 },
  title: { color: "#142B40", fontSize: 26, fontWeight: "800" },
  subtitle: { color: "#68798A", fontSize: 13, lineHeight: 20, marginTop: 9, marginBottom: 20 },
  input: { height: 50, backgroundColor: "#F9FBFC", borderColor: "#DCE4EB", borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, color: "#142B40", marginBottom: 12 },
  error: { color: "#B42318", fontSize: 12, marginBottom: 10 },
  success: { color: "#176044", fontSize: 12, marginBottom: 10 },
  button: { height: 52, backgroundColor: "#173B5E", borderRadius: 11, alignItems: "center", justifyContent: "center", marginTop: 5 },
  buttonText: { color: "#FFFFFF", fontWeight: "800" },
});
