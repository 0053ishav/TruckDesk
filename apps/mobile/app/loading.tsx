import { ActivityIndicator, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";

export default function LoadingScreen() {
  const { isConfigured } = useAuth();
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.brand}>TRUCK DESK</Text>
      {!isConfigured
        ? <Text style={styles.message}>Clerk is not configured. Check apps/mobile/.env and restart Expo.</Text>
        : <><ActivityIndicator size="large" color="#173B5E" /><Text style={styles.message}>Securing your Truck Desk session…</Text></>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F7FA", alignItems: "center", justifyContent: "center", padding: 28 },
  brand: { color: "#173B5E", fontSize: 13, fontWeight: "900", letterSpacing: 2, marginBottom: 20 },
  message: { color: "#647588", fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 14 },
});
