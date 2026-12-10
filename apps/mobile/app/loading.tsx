import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/lib/auth";

export default function LoadingScreen() {
  const { isConfigured, workspaceError } = useAuth();
  return (
    <View style={styles.screen}>
      <Text style={styles.brand}>TRUCK DESK</Text>
      {!isConfigured ? (
        <Text style={styles.message}>Supabase is not configured. Add the mobile project URL and publishable key to apps/mobile/.env, then restart Expo.</Text>
      ) : workspaceError ? (
        <Text style={styles.message}>{workspaceError}</Text>
      ) : (
        <><ActivityIndicator size="large" color="#173B5E" /><Text style={styles.message}>Securing your session…</Text></>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F7FA", alignItems: "center", justifyContent: "center", padding: 28 },
  brand: { color: "#173B5E", fontSize: 13, fontWeight: "900", letterSpacing: 2, marginBottom: 20 },
  message: { color: "#647588", fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 14 },
});
