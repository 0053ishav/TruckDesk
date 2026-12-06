import { ScrollView, StyleSheet, Text, View } from 'react-native';

export default function ExpensesScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>MONEY MANAGEMENT</Text>
      <Text style={styles.title}>Expenses</Text>
      <Text style={styles.subtitle}>Keep trip costs visible and properly categorized.</Text>
      <View style={styles.categoryWrap}>
        {['Diesel', 'Toll', 'Driver allowance', 'Food', 'Loading / unloading', 'Repair / maintenance', 'Other'].map((item) => (
          <View key={item} style={styles.category}><Text style={styles.categoryText}>{item}</Text></View>
        ))}
      </View>
      <View style={styles.card}>
        <Text style={styles.icon}>🧾</Text>
        <Text style={styles.cardTitle}>No expenses recorded</Text>
        <Text style={styles.cardDescription}>
          Expenses will be listed here after they are entered against a trip. General vehicle costs will remain separate from trip expenses.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  content: { padding: 20, paddingTop: 24, gap: 8 },
  eyebrow: { color: '#8290A3', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#14243A', fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: '#718096', fontSize: 13, lineHeight: 20, marginBottom: 10 },
  categoryWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 8 },
  category: { backgroundColor: '#E9EEF4', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  categoryText: { color: '#52647A', fontSize: 10, fontWeight: '700' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E9EDF2', padding: 22, alignItems: 'center', gap: 10, marginTop: 8 },
  icon: { fontSize: 30, marginBottom: 4 },
  cardTitle: { color: '#24364D', fontSize: 16, fontWeight: '800' },
  cardDescription: { color: '#7D8999', fontSize: 12, lineHeight: 19, textAlign: 'center' },
});
