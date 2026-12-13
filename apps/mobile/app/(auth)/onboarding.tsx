import { useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { getSupabaseClient } from "@/lib/supabase";
import { getSupabaseFunctionErrorMessage } from "@/lib/supabase-function-error";
import { useAuth } from "@/lib/auth";
import { useAppTheme } from "@/lib/theme";

export default function OwnerOnboardingScreen() {
  const theme = useAppTheme();
  const colorScheme = useColorScheme();
  const { session, refreshWorkspace } = useAuth();
  const workspaceInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [displayName, setDisplayName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function createWorkspace() {
    if (busy) return;
    setError("");
    if (!session) {
      setError("Your session could not be verified. Please sign in again.");
      return;
    }

    const cleanName = displayName.trim();
    const cleanWorkspace = workspaceName.trim();
    if (cleanName.length < 2 || cleanWorkspace.length < 2) {
      setError("Enter your name and business name using at least 2 characters each.");
      return;
    }

    setBusy(true);
    try {
      const { error: invokeError } = await getSupabaseClient().functions.invoke(
        "bootstrap-owner",
        { body: { displayName: cleanName, workspaceName: cleanWorkspace } },
      );
      if (invokeError) {
        throw new Error(await getSupabaseFunctionErrorMessage(
          invokeError, "We couldn’t finish setting up your workspace. Please try again.",
        ));
      }
      await refreshWorkspace();
      router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn’t finish setting up your workspace. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.page }]} edges={["top", "bottom"]}>
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <View style={styles.markTrailer} />
              <View style={styles.markCab} />
              <View style={styles.markWheelLeft} />
              <View style={styles.markWheelRight} />
            </View>
            <View>
              <Text style={[styles.brand, { color: theme.heading }]}>TRUCK DESK</Text>
              <Text style={[styles.brandCaption, { color: theme.muted }]}>TRANSPORT OPERATIONS</Text>
            </View>
          </View>

          <View style={styles.intro}>
            <View style={styles.stepRow}>
              <Text style={[styles.stepLabel, { color: theme.primary }]}>OWNER SETUP</Text>
              <Text style={[styles.stepCount, { color: theme.faint }]}>STEP 01 / 01</Text>
            </View>
            <Text style={[styles.title, { color: theme.heading }]}>Let’s set up your desk.</Text>
            <Text style={[styles.subtitle, { color: theme.muted }]}>
              Add your details to create the workspace where you’ll manage your transport operations.
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.cardTitle, { color: theme.heading }]}>Business details</Text>
              <Text style={[styles.cardHint, { color: theme.faint }]}>You can update these later.</Text>
            </View>

            <Text style={[styles.label, { color: theme.muted }]}>YOUR NAME</Text>
            <TextInput
              value={displayName}
              onChangeText={value => { setDisplayName(value); if (error) setError(""); }}
              placeholder="Enter your full name"
              placeholderTextColor={theme.faint}
              style={[styles.input, { color: theme.heading, backgroundColor: theme.input, borderColor: theme.line }]}
              editable={!busy}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="next"
              textContentType="name"
              accessibilityLabel="Your name"
              onSubmitEditing={() => workspaceInput.current?.focus()}
              maxLength={80}
            />

            <Text style={[styles.label, styles.secondLabel, { color: theme.muted }]}>BUSINESS / FLEET NAME</Text>
            <TextInput
              ref={workspaceInput}
              value={workspaceName}
              onChangeText={value => { setWorkspaceName(value); if (error) setError(""); }}
              placeholder="e.g. Sharma Transport"
              placeholderTextColor={theme.faint}
              style={[styles.input, { color: theme.heading, backgroundColor: theme.input, borderColor: theme.line }]}
              editable={!busy}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="done"
              accessibilityLabel="Business or fleet name"
              onSubmitEditing={() => { void createWorkspace(); }}
              maxLength={100}
            />

            {!!error && (
              <View style={[styles.errorBox, { backgroundColor: theme.danger + "14" }]}>
                <Text accessibilityRole="alert" style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy, busy }}
              onPress={() => { void createWorkspace(); }}
              disabled={busy}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: theme.primary, opacity: busy ? 0.65 : pressed ? 0.88 : 1 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={theme.primaryText} />
              ) : (
                <>
                  <Text style={[styles.buttonText, { color: theme.primaryText }]}>Create my workspace</Text>
                  <Text style={[styles.buttonArrow, { color: theme.primaryText }]}>→</Text>
                </>
              )}
            </Pressable>

            <View style={styles.securityRow}>
              <View style={[styles.securityDot, { backgroundColor: theme.success }]} />
              <Text style={[styles.securityText, { color: theme.faint }]}>
                Your account permissions are verified securely.
              </Text>
            </View>
          </View>

          <Text style={[styles.footer, { color: theme.faint }]}>
            This is a private pilot. Only the configured owner account can create the first workspace.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 28 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 11, width: "100%", maxWidth: 520, alignSelf: "center" },
  brandMark: { width: 42, height: 42, borderRadius: 13, backgroundColor: "#173B5E", justifyContent: "center", position: "relative", paddingHorizontal: 8 },
  markTrailer: { width: 17, height: 11, borderRadius: 2, backgroundColor: "#FFFFFF", marginLeft: 1 },
  markCab: { position: "absolute", right: 7, top: 11, width: 10, height: 12, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: "#E5AD55" },
  markWheelLeft: { position: "absolute", left: 11, bottom: 9, width: 5, height: 5, borderRadius: 3, backgroundColor: "#E5AD55" },
  markWheelRight: { position: "absolute", right: 9, bottom: 9, width: 5, height: 5, borderRadius: 3, backgroundColor: "#E5AD55" },
  brand: { fontSize: 13, fontWeight: "900", letterSpacing: 2.1 },
  brandCaption: { fontSize: 8, fontWeight: "800", letterSpacing: 1.35, marginTop: 3 },
  intro: { width: "100%", maxWidth: 520, alignSelf: "center", marginTop: 34, marginBottom: 22 },
  stepRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  stepLabel: { fontSize: 9, fontWeight: "900", letterSpacing: 1.6 },
  stepCount: { fontSize: 9, fontWeight: "800", letterSpacing: 1.1 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "900", letterSpacing: -0.6 },
  subtitle: { fontSize: 13, lineHeight: 20, marginTop: 9, maxWidth: 410 },
  card: { width: "100%", maxWidth: 520, alignSelf: "center", borderRadius: 20, borderWidth: 1, padding: 21 },
  cardHeader: { marginBottom: 18 },
  cardTitle: { fontSize: 16, fontWeight: "800" },
  cardHint: { fontSize: 11, marginTop: 4 },
  label: { fontSize: 9, fontWeight: "900", letterSpacing: 1.2, marginBottom: 8 },
  secondLabel: { marginTop: 18 },
  input: { height: 53, borderWidth: 1, borderRadius: 11, paddingHorizontal: 14, fontSize: 14 },
  errorBox: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginTop: 15 },
  errorText: { fontSize: 12, lineHeight: 18, fontWeight: "600" },
  button: { minHeight: 54, borderRadius: 12, marginTop: 20, paddingHorizontal: 17, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  buttonText: { fontSize: 14, fontWeight: "800" },
  buttonArrow: { fontSize: 20, lineHeight: 22, fontWeight: "600" },
  securityRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 17 },
  securityDot: { width: 6, height: 6, borderRadius: 3 },
  securityText: { fontSize: 10, lineHeight: 15 },
  footer: { width: "100%", maxWidth: 520, alignSelf: "center", marginTop: 19, fontSize: 10, lineHeight: 16, textAlign: "center" },
});
