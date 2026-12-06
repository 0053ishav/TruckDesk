import { Link } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

function ProfileCard({ title, description, icon }: { title: string; description: string; icon: string }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardIcon}><Text style={styles.icon}>{icon}</Text></View>
      <View style={styles.cardText}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardDescription}>{description}</Text>
      </View>
      <Text style={styles.pending}>NOT ADDED</Text>
    </View>
  );
}

export default function TruckScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>YOUR FLEET</Text>
      <Text style={styles.title}>Truck & driver</Text>
      <Text style={styles.subtitle}>Keep the vehicle and assigned driver details together.</Text>

      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>First-time setup</Text>
        <Text style={styles.noticeText}>
          Add the truck registration number and the assigned driver's basic details. You can update them later.
        </Text>
      </View>

      <ProfileCard title="Truck profile" description="Registration number, nickname and notes." icon="🚚" />
      <ProfileCard title="Assigned driver" description="Driver name, optional phone number and notes." icon="👤" />

      <View style={styles.privacyNote}>
        <Text style={styles.privacyTitle}>Keep it simple</Text>
        <Text style={styles.privacyText}>
          The first version only needs basic operational details. Do not add identity documents or other sensitive driver information.
        </Text>
      </View>

      <Text style={styles.nextStep}>
        Profile editing and local saving are the next implementation step.
      </Text>
      <Link href="/(tabs)" style={styles.homeLink}>Back to dashboard →</Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  content: { padding: 20, paddingTop: 24, paddingBottom: 30, gap: 12 },
  eyebrow: { color: '#8290A3', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#14243A', fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: '#718096', fontSize: 13, lineHeight: 20, marginBottom: 5 },
  notice: { backgroundColor: '#EAF0F7', borderRadius: 15, padding: 15, gap: 5, marginBottom: 3 },
  noticeTitle: { color: '#294767', fontSize: 13, fontWeight: '800' },
  noticeText: { color: '#5F7187', fontSize: 12, lineHeight: 18 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 14, flexDirection: 'row', alignItems: 'center', gap: 11 },
  cardIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#F0F4F8', alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 21 },
  cardText: { flex: 1, gap: 4 },
  cardTitle: { color: '#24364D', fontSize: 13, fontWeight: '800' },
  cardDescription: { color: '#7D8999', fontSize: 11, lineHeight: 16 },
  pending: { color: '#9A7B43', fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  privacyNote: { backgroundColor: '#FFFFFF', borderRadius: 15, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, gap: 5, marginTop: 4 },
  privacyTitle: { color: '#24364D', fontSize: 12, fontWeight: '800' },
  privacyText: { color: '#7D8999', fontSize: 11, lineHeight: 17 },
  nextStep: { color: '#8A97A8', fontSize: 10, lineHeight: 16, textAlign: 'center', marginTop: 4 },
  homeLink: { color: '#315F91', fontSize: 12, fontWeight: '800', textAlign: 'center', marginTop: 2 },
});
