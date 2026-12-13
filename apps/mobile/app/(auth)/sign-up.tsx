import { Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from "react-native";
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
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <View style={styles.markCab} />
              <View style={styles.markTrailer} />
              <View style={styles.markWheelLeft} />
              <View style={styles.markWheelRight} />
            </View>
            <View>
              <Text style={[styles.brand, { color: theme.heading }]}>TRUCK DESK</Text>
              <Text style={[styles.brandCaption, { color: theme.muted }]}>TRANSPORT OPERATIONS</Text>
            </View>
          </View>
          <View style={styles.headingBlock}>
            <Text style={[styles.eyebrow, { color: theme.primary }]}>GET STARTED</Text>
            <Text style={[styles.title, { color: theme.heading }]}>Create your account.</Text>
            <Text style={[styles.subtitle, { color: theme.muted }]}>
              Set up your Truck Desk login. You’ll add your business details next.
            </Text>
          </View>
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

        <View style={styles.footer}>
          <View style={[styles.footerRule, { backgroundColor: theme.line }]} />
          <Text style={[styles.footerText, { color: theme.faint }]}>
            Your transport business, organised from day one.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 16 },
  header: { width: "100%", maxWidth: 520, alignSelf: "center" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 11 },
  brandMark: { width: 42, height: 42, borderRadius: 13, backgroundColor: "#173B5E", justifyContent: "center", position: "relative", paddingHorizontal: 8 },
  markCab: { position: "absolute", right: 7, top: 11, width: 10, height: 12, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: "#E5AD55" },
  markTrailer: { width: 17, height: 11, borderRadius: 2, backgroundColor: "#FFFFFF", marginLeft: 1 },
  markWheelLeft: { position: "absolute", left: 11, bottom: 9, width: 5, height: 5, borderRadius: 3, backgroundColor: "#E5AD55" },
  markWheelRight: { position: "absolute", right: 9, bottom: 9, width: 5, height: 5, borderRadius: 3, backgroundColor: "#E5AD55" },
  brand: { fontSize: 13, fontWeight: "900", letterSpacing: 2.1 },
  brandCaption: { fontSize: 8, fontWeight: "800", letterSpacing: 1.35, marginTop: 3 },
  headingBlock: { marginTop: 22, marginBottom: 12 },
  eyebrow: { fontSize: 9, fontWeight: "900", letterSpacing: 1.7, marginBottom: 8 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "900", letterSpacing: -0.7 },
  subtitle: { fontSize: 12, lineHeight: 18, marginTop: 8, maxWidth: 390 },
  authPanel: { flexGrow: 1, width: "100%", maxWidth: 520, alignSelf: "center", borderRadius: 20, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8 },
  switchLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", alignSelf: "center", marginTop: 10, marginBottom: 2, paddingVertical: 8, paddingHorizontal: 12, minHeight: 40 },
  switchText: { fontSize: 12 },
  switchAction: { fontSize: 12, fontWeight: "800" },
  footer: { width: "100%", maxWidth: 520, alignSelf: "center", marginTop: 8, alignItems: "center" },
  footerRule: { width: 36, height: 3, borderRadius: 2, marginBottom: 8 },
  footerText: { fontSize: 10, lineHeight: 15, textAlign: "center" },
});
