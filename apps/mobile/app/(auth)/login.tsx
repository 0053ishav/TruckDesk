import { Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { AuthView } from "@clerk/expo/native-components";
import { router } from "expo-router";
import { useAppTheme } from "@/lib/theme";

export default function LoginScreen() {
  const theme = useAppTheme();
  const colorScheme = useColorScheme();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.page }]}>
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Text style={[styles.brand, { color: theme.heading }]}>Truck Desk</Text>
          <Text style={[styles.title, { color: theme.heading }]}>Welcome back</Text>
          <Text style={[styles.subtitle, { color: theme.muted }]}>
            Sign in to continue to your account.
          </Text>
        </View>

        <View style={styles.auth}>
          <AuthView mode="signIn" isDismissible={false} />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Create a Truck Desk account"
          onPress={() => router.push("/sign-up")}
          style={styles.switchLink}
        >
          <Text style={[styles.switchText, { color: theme.muted }]}>New to Truck Desk? </Text>
          <Text style={[styles.switchAction, { color: theme.primary }]}>Create account</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 28,
  },
  header: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    marginBottom: 24,
  },
  brand: {
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.3,
    marginBottom: 32,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },
  auth: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
  },
  switchLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginTop: 20,
    paddingVertical: 10,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  switchText: { fontSize: 13 },
  switchAction: { fontSize: 13, fontWeight: "700" },
});
