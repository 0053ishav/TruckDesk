import { AuthView } from "@clerk/expo/native-components";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type AuthScreenProps = {
  mode: "signIn" | "signUp";
};

function TruckDeskHeader() {
  return (
    <View style={styles.header} accessibilityRole="header">
      <View style={styles.brandMark}>
        <View style={styles.markTrailer} />
        <View style={styles.markCab} />
        <View style={styles.markWheelLeft} />
        <View style={styles.markWheelRight} />
      </View>
      <View style={styles.brandCopy}>
        <Text style={styles.brandName}>TRUCK DESK</Text>
        <Text style={styles.brandCaption}>THE OWNER'S WORKSPACE</Text>
      </View>
    </View>
  );
}

export function AuthScreen({ mode }: AuthScreenProps) {
  const isSignUp = mode === "signUp";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={styles.container}>
        <View style={styles.authStage}>
          <AuthView
            mode={mode}
            isDismissible={false}
            logo={<TruckDeskHeader />}
          />
        </View>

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
    alignItems: "stretch",
  },
  authStage: {
    flex: 1,
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  header: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
  },
  brandMark: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#173B5E",
    justifyContent: "center",
    position: "relative",
    paddingHorizontal: 8,
  },
  markTrailer: {
    width: 17,
    height: 11,
    borderRadius: 2,
    backgroundColor: "#FFFFFF",
    marginLeft: 1,
  },
  markCab: {
    position: "absolute",
    right: 7,
    top: 11,
    width: 10,
    height: 12,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    backgroundColor: "#E5AD55",
  },
  markWheelLeft: {
    position: "absolute",
    left: 11,
    bottom: 9,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#E5AD55",
  },
  markWheelRight: {
    position: "absolute",
    right: 9,
    bottom: 9,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#E5AD55",
  },
  brandCopy: {
    marginLeft: 10,
    justifyContent: "center",
  },
  brandName: {
    color: "#172D40",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  brandCaption: {
    color: "#647789",
    fontSize: 8,
    fontWeight: "700",
    letterSpacing: 1.05,
    marginTop: 2,
  },
  accountLink: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    paddingVertical: 14,
    paddingHorizontal: 12,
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
