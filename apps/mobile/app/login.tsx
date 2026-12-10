import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as Linking from "expo-linking";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

type Mode = "signin" | "signup";

export default function LoginScreen() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!isSupabaseConfigured()) {
      setError("Supabase is not configured. Add the EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY values to apps/mobile/.env.");
      return;
    }
    if (!normalizedEmail || !/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      if (mode === "signin") {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
        if (authError) throw authError;
      } else {
        const emailRedirectTo = Linking.createURL("auth/callback", { queryParams: { next: "/onboarding" } });
        const { data, error: authError } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { emailRedirectTo },
        });
        if (authError) throw authError;
        setMessage(data.session
          ? "Account created. Continue with the owner setup."
          : "Check your inbox and open the verification link on this device. It will return you to Truck Desk.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendPasswordReset() {
    setError("");
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!isSupabaseConfigured()) {
      setError("Supabase is not configured. Add the mobile Supabase environment variables first.");
      return;
    }
    if (!normalizedEmail || !/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setError("Enter your account email first.");
      return;
    }
    setBusy(true);
    try {
      const redirectTo = Linking.createURL("auth/callback", { queryParams: { next: "/reset-password" } });
      const { error: resetError } = await getSupabaseClient().auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
      if (resetError) throw resetError;
      setMessage("If an account exists for that address, a password reset link has been sent.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the reset email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.brandMark}><Text style={styles.brandMarkText}>TD</Text></View>
        <Text style={styles.eyebrow}>TRUCK DESK</Text>
        <Text style={styles.title}>{mode === "signin" ? "Welcome back." : "Create your owner account."}</Text>
        <Text style={styles.subtitle}>One place to manage your trucks, trips, money and documents.</Text>

        <View style={styles.tabs}>
          <Pressable onPress={() => { setMode("signin"); setError(""); setMessage(""); }} style={[styles.tab, mode === "signin" && styles.activeTab]}>
            <Text style={[styles.tabText, mode === "signin" && styles.activeTabText]}>Sign in</Text>
          </Pressable>
          <Pressable onPress={() => { setMode("signup"); setError(""); setMessage(""); }} style={[styles.tab, mode === "signup" && styles.activeTab]}>
            <Text style={[styles.tabText, mode === "signup" && styles.activeTabText]}>Create account</Text>
          </Pressable>
        </View>

        <Text style={styles.label}>EMAIL ADDRESS</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor="#8995A5" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" style={styles.input} editable={!busy} />
        <Text style={styles.label}>PASSWORD</Text>
        <TextInput value={password} onChangeText={setPassword} placeholder="At least 8 characters" placeholderTextColor="#8995A5" secureTextEntry autoCapitalize="none" autoComplete={mode === "signin" ? "current-password" : "new-password"} style={styles.input} editable={!busy} onSubmitEditing={submit} />

        {mode === "signin" ? (
          <Pressable onPress={sendPasswordReset} disabled={busy} style={styles.forgot}><Text style={styles.forgotText}>Forgot password?</Text></Pressable>
        ) : (
          <Text style={styles.helper}>The private pilot is restricted to the configured owner email. New accounts cannot access fleet data until owner setup is approved.</Text>
        )}

        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {!!message && <Text accessibilityRole="status" style={styles.success}>{message}</Text>}

        <Pressable onPress={submit} disabled={busy} style={[styles.primaryButton, busy && styles.disabled]}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>{mode === "signin" ? "Sign in" : "Create account"}</Text>}
        </Pressable>
        <Text style={styles.footer}>Secure access for the business owner. Driver accounts are not part of this pilot.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F7FA" },
  content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 26, paddingVertical: 42, maxWidth: 520, width: "100%", alignSelf: "center" },
  brandMark: { width: 54, height: 54, borderRadius: 16, backgroundColor: "#173B5E", alignItems: "center", justifyContent: "center", marginBottom: 18 },
  brandMarkText: { color: "#FFFFFF", fontSize: 18, fontWeight: "900", letterSpacing: -1 },
  eyebrow: { color: "#52718E", fontSize: 11, fontWeight: "900", letterSpacing: 2.2, marginBottom: 10 },
  title: { color: "#142B40", fontSize: 30, lineHeight: 36, fontWeight: "800", letterSpacing: -0.8 },
  subtitle: { color: "#647588", fontSize: 14, lineHeight: 21, marginTop: 10, marginBottom: 28 },
  tabs: { flexDirection: "row", backgroundColor: "#E8EDF2", borderRadius: 12, padding: 4, marginBottom: 24 },
  tab: { flex: 1, paddingVertical: 11, alignItems: "center", borderRadius: 9 },
  activeTab: { backgroundColor: "#FFFFFF" },
  tabText: { color: "#68798A", fontWeight: "700", fontSize: 13 },
  activeTabText: { color: "#173B5E" },
  label: { color: "#526579", fontSize: 10, fontWeight: "900", letterSpacing: 1.2, marginBottom: 8, marginTop: 8 },
  input: { height: 52, backgroundColor: "#FFFFFF", borderColor: "#DCE4EB", borderWidth: 1, borderRadius: 11, paddingHorizontal: 15, color: "#142B40", fontSize: 15, marginBottom: 14 },
  forgot: { alignSelf: "flex-end", paddingVertical: 6, marginBottom: 10 },
  forgotText: { color: "#285D88", fontWeight: "700", fontSize: 12 },
  helper: { color: "#718092", fontSize: 12, lineHeight: 18, marginBottom: 12 },
  error: { color: "#B42318", backgroundColor: "#FEECEB", padding: 11, borderRadius: 9, fontSize: 12, marginBottom: 12 },
  success: { color: "#176044", backgroundColor: "#E7F5EE", padding: 11, borderRadius: 9, fontSize: 12, marginBottom: 12 },
  primaryButton: { height: 54, backgroundColor: "#173B5E", borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 8 },
  disabled: { opacity: 0.65 },
  primaryButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  footer: { color: "#8794A2", fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 22 },
});
