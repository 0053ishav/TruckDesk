import { ScrollView, StyleSheet, Text, View } from 'react-native';

export default function TripsScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>OPERATIONS</Text>
      <Text style={styles.title}>Trips</Text>
      <Text style={styles.subtitle}>Manage journeys, freight and trip progress.</Text>
      <View style={styles.card}>
        <Text style={styles.icon}>🛣️</Text>
        <Text style={styles.cardTitle}>No trips recorded</Text>
        <Text style={styles.cardDescription}>
          Your active and completed trips will appear here. Each trip will keep its own freight, collections, expenses and driver settlement history.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  content: { padding: 20, paddingTop: 24, gap: 8, flexGrow: 1 },
  eyebrow: { color: '#8290A3', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#14243A', fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: '#718096', fontSize: 13, lineHeight: 20, marginBottom: 14 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E9EDF2', padding: 22, alignItems: 'center', gap: 10, marginTop: 8 },
  icon: { fontSize: 30, marginBottom: 4 },
  cardTitle: { color: '#24364D', fontSize: 16, fontWeight: '800' },
  cardDescription: { color: '#7D8999', fontSize: 12, lineHeight: 19, textAlign: 'center' },
});
