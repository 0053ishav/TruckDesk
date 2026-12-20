import { Redirect } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/lib/auth";

export default function IndexRoute() {
  const {
    isLoading,
    isSignedIn,
    session,
    workspaceStatus,
    workspaceError,
    refreshWorkspace,
  } = useAuth();

  if (isLoading || (isSignedIn && !session) || (isSignedIn && workspaceStatus === "loading")) {
    return <Redirect href="/loading" />;
  }

  if (!isSignedIn) {
    return <Redirect href="/login" />;
  }

  if (workspaceStatus === "missing") {
    return <Redirect href="/onboarding" />;
  }

  if (workspaceStatus === "ready") {
    return <Redirect href="/(tabs)" />;
  }

  if (workspaceStatus === "error") {
    return (
      <View style={styles.screen}>
        <Text style={styles.title}>We couldn’t confirm your workspace.</Text>
        <Text style={styles.message}>
          {workspaceError ?? "Check your connection and try again. Your account is still signed in."}
        </Text>
        <Pressable accessibilityRole="button" onPress={() => { void refreshWorkspace(); }} style={styles.button}>
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  return <Redirect href="/loading" />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", padding: 28, backgroundColor: "#F4F7FA" },
  title: { color: "#173B5E", fontSize: 20, fontWeight: "800", textAlign: "center" },
  message: { color: "#647588", fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 12 },
  button: { alignSelf: "center", marginTop: 22, paddingHorizontal: 22, paddingVertical: 13, borderRadius: 10, backgroundColor: "#173B5E" },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
});
