import { AuthView } from "@clerk/expo/native-components";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type AuthScreenProps = {
  mode: "signIn" | "signUp";
};

export function AuthScreen({ mode }: AuthScreenProps) {
  const isSignUp = mode === "signUp";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={styles.container}>
        <View style={styles.authContent}>
          <AuthView mode={mode} isDismissible={false} />
          <Pressable
            accessibilityRole="link"
            onPress={() =>
              isSignUp ? router.replace("/login") : router.push("/sign-up")
            }
            style={styles.accountLink}
          >
            <Text style={styles.linkPrompt}>
              {isSignUp ? "Already have an account? " : "New to Truck Desk? "}
            </Text>
            <Text style={styles.linkAction}>
              {isSignUp ? "Sign in" : "Create account"}
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F3F5F7",
  },
  container: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  authContent: {
    width: "100%",
    maxWidth: 480,
    alignItems: "center",
    justifyContent: "center",
  },
  accountLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    paddingHorizontal: 12,
    marginTop: 4,
  },
  linkPrompt: {
    color: "#52697D",
    fontSize: 14,
  },
  linkAction: {
    color: "#244C75",
    fontSize: 14,
    fontWeight: "800",
  },
});
