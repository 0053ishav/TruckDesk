import { AuthView } from "@clerk/expo/native-components";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/lib/theme";

type AuthScreenProps = {
  mode: "signIn" | "signUp";
};

export function AuthScreen({ mode }: AuthScreenProps) {
  const theme = useAppTheme();
  const colorScheme = useColorScheme();
  const isSignUp = mode === "signUp";

  const switchScreen = () => {
    if (isSignUp) {
      router.replace("/login");
    } else {
      router.push("/sign-up");
    }
  };

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[styles.safeArea, { backgroundColor: theme.page }]}
    >
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          <View style={styles.brandRow}>
            <View style={[styles.brandMark, { backgroundColor: theme.primary }]}>
              <Text style={[styles.brandMarkText, { color: theme.primaryText }]}>TD</Text>
            </View>
            <View style={styles.brandCopy}>
              <Text style={[styles.brandName, { color: theme.heading }]}>TRUCK DESK</Text>
              <Text style={[styles.brandCaption, { color: theme.muted }]}>
                THE OWNER'S WORKSPACE
              </Text>
            </View>
            <View style={[styles.brandDot, { backgroundColor: theme.success }]} />
          </View>

          <View style={styles.intro}>
            <Text style={[styles.kicker, { color: theme.primary }]}>
              {isSignUp ? "GET STARTED" : "GOOD TO SEE YOU"}
            </Text>
            <Text style={[styles.title, { color: theme.heading }]}>
              {isSignUp ? "Bring your fleet into focus." : "Your business, in view."}
            </Text>
            <Text style={[styles.subtitle, { color: theme.muted }]}>
              {isSignUp
                ? "Create your account to keep your trucks, records and important dates organised."
                : "Sign in to pick up where you left off and keep your records close."}
            </Text>
          </View>

          <View
            style={[
              styles.authCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.line,
                shadowColor: colorScheme === "dark" ? "#000000" : "#18344D",
              },
            ]}
          >
            <View style={styles.cardTopline}>
              <View style={[styles.cardIndicator, { backgroundColor: theme.primary }]} />
              <Text style={[styles.cardLabel, { color: theme.muted }]}>
                {isSignUp ? "NEW ACCOUNT" : "SECURE SIGN IN"}
              </Text>
            </View>
            <View style={styles.authView}>
              <AuthView mode={mode} isDismissible={false} />
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isSignUp ? "Sign in to your Truck Desk account" : "Create a Truck Desk account"
            }
            onPress={switchScreen}
            style={styles.switchLink}
          >
            <Text style={[styles.switchText, { color: theme.muted }]}>
              {isSignUp ? "Already have an account?" : "New to Truck Desk?"}
            </Text>
            <Text style={[styles.switchAction, { color: theme.primary }]}>
              {isSignUp ? " Sign in" : " Create account"}
            </Text>
          </Pressable>

          <Text style={[styles.footer, { color: theme.faint }]}>
            INDEPENDENT TOOLS FOR TRUCK OWNERS
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
  },
  container: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  brandRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
  },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkText: {
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: -0.6,
  },
  brandCopy: {
    marginLeft: 11,
    flex: 1,
  },
  brandName: {
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  brandCaption: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.35,
    marginTop: 3,
  },
  brandDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 2,
  },
  intro: {
    marginTop: 30,
    marginBottom: 22,
  },
  kicker: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.8,
    marginBottom: 9,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "900",
    letterSpacing: -0.9,
    maxWidth: 390,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    marginTop: 9,
    maxWidth: 390,
  },
  authCard: {
    width: "100%",
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 15,
    paddingBottom: 10,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 20,
    elevation: 2,
  },
  cardTopline: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 7,
    paddingHorizontal: 3,
  },
  cardIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 8,
  },
  cardLabel: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  authView: {
    minHeight: 430,
    width: "100%",
  },
  switchLink: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  switchText: {
    fontSize: 13,
    lineHeight: 19,
  },
  switchAction: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "800",
  },
  footer: {
    textAlign: "center",
    fontSize: 9,
    lineHeight: 14,
    fontWeight: "800",
    letterSpacing: 1.35,
    marginTop: 3,
  },
});
