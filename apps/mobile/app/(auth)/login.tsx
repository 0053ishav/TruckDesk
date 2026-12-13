import { StyleSheet, Text, View } from "react-native";
import { AuthView } from "@clerk/expo/native-components";
export default function LoginScreen() {
  return <View style={styles.screen}><Text style={styles.brand}>TRUCK DESK</Text><AuthView /></View>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F7FA", paddingHorizontal: 18, paddingTop: 28, paddingBottom: 12 },
  brand: { color: "#173B5E", fontSize: 12, fontWeight: "900", letterSpacing: 2, textAlign: "center", marginBottom: 16 },
});
