import { Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { AuthView } from "@clerk/expo/native-components";
import { router } from "expo-router";
import { useAppTheme } from "@/lib/theme";

export default function SignUpScreen() {
  const theme = useAppTheme();
  const colorScheme = useColorScheme();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.page }]} edges={["top", "bottom"]}>
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={[styles.brand, { color: theme.heading }]}>TRUCK DESK</Text>
          <Text style={[styles.eyebrow, { color: theme.primary }]}>GET STARTED</Text>
          <Text style={[styles.title, { color: theme.heading }]}>Create your account</Text>
          <Text style={[styles.subtitle, { color: theme.muted }]}>
            Set up your login. You’ll add your business details next.
          </Text>
        </View>

        <View style={[styles.authPanel, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <AuthView mode="signUp" isDismissible={false} />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign in to your Truck Desk account"
          onPress={() => router.replace("/login")}
          style={styles.switchLink}
        >
          <Text style={[styles.switchText, { color: theme.muted }]}>Already have an account? </Text>
          <Text style={[styles.switchAction, { color: theme.primary }]}>Sign in</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flex: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  header: { width: "100%", maxWidth: 520, alignSelf: "center", marginBottom: 6 },
  brand: { fontSize: 11, fontWeight: "900", letterSpacing: 1.8, marginBottom: 8 },
  eyebrow: { fontSize: 8, fontWeight: "900", letterSpacing: 1.5, marginBottom: 3 },
  title: { fontSize: 23, lineHeight: 28, fontWeight: "900", letterSpacing: -0.4 },
  subtitle: { fontSize: 11, lineHeight: 15, marginTop: 4, maxWidth: 390 },
  authPanel: {
    flex: 1,
    width: "100%",
    maxWidth: 520,
    minHeight: 420,
    alignSelf: "center",
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  switchLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginTop: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    minHeight: 36,
  },
  switchText: { fontSize: 11 },
  switchAction: { fontSize: 11, fontWeight: "800" },
});
