import { useCallback, useState } from 'react';
import { Link, useFocusEffect } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { getTruckDriverProfile } from '@/lib/database';

const metrics = [
  { label: 'Trips recorded', value: '—', note: 'No trip records yet' },
  { label: 'Freight recorded', value: '—', note: 'Agreed freight totals' },
  { label: 'Balance to collect', value: '—', note: 'Based on recorded collections' },
  { label: 'Expenses recorded', value: '—', note: 'Manually entered expenses' },
];

function SectionHeading({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}
    </View>
  );
}

export default function HomeScreen() {
  const database = useSQLiteContext();
  const [profile, setProfile] = useState<{
    registrationNumber: string;
    nickname: string | null;
    driverName: string;
  } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getTruckDriverProfile(database)
        .then((result) => {
          if (active) {
            setProfile(result ? {
              registrationNumber: result.registrationNumber,
              nickname: result.nickname,
              driverName: result.driverName,
            } : null);
          }
        })
        .catch(() => {
          if (active) setProfile(null);
        });
      return () => {
        active = false;
      };
    }, [database]),
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>TRUCK DESK</Text>
          <Text style={styles.headerSubtitle}>OWNER WORKSPACE</Text>
        </View>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>TD</Text>
        </View>
      </View>

      <View style={styles.welcome}>
        <Text style={styles.pageTitle}>Your business, at a glance.</Text>
        <Text style={styles.pageSubtitle}>
          Keep track of your truck, trips and money in one place.
        </Text>
      </View>

      <View style={styles.setupCard}>
        <View style={styles.setupTopline}>
          <View style={styles.setupIcon}>
            <Text style={styles.setupEmoji}>🚚</Text>
          </View>
          <View style={[styles.statusPill, profile && styles.statusPillComplete]}>
            <View style={[styles.statusDot, profile && styles.statusDotComplete]} />
            <Text style={styles.statusText}>{profile ? 'PROFILE SAVED' : 'SETUP PENDING'}</Text>
          </View>
        </View>
        <Text style={styles.setupTitle}>
          {profile ? (profile.nickname || profile.registrationNumber) : "Let's set up your truck"}
        </Text>
        <Text style={styles.setupDescription}>
          {profile
            ? `Truck ${profile.registrationNumber} · Driver ${profile.driverName}`
            : "Add your truck and assigned driver's details to get your workspace ready."}
        </Text>
        <Link href="/(tabs)/truck" style={styles.setupLink}>
          {profile ? 'Edit truck & driver' : 'Open truck profile'} <Text style={styles.linkArrow}>→</Text>
        </Link>
      </View>

      <SectionHeading title="Business overview" detail="Recorded figures only" />
      <View style={styles.metricsGrid}>
        {metrics.map((metric) => (
          <View key={metric.label} style={styles.metricCard}>
            <Text style={styles.metricLabel}>{metric.label}</Text>
            <Text style={styles.metricValue}>{metric.value}</Text>
            <Text style={styles.metricNote}>{metric.note}</Text>
          </View>
        ))}
      </View>

      <SectionHeading title="Current trip" detail="Live operational status" />
      <View style={styles.emptyCard}>
        <View style={styles.emptyIcon}>
          <Text style={styles.emptyEmoji}>🛣️</Text>
        </View>
        <View style={styles.emptyTextWrap}>
          <Text style={styles.emptyTitle}>No active trip</Text>
          <Text style={styles.emptyDescription}>
            When you record a trip, its route and progress will appear here.
          </Text>
        </View>
        <Link href="/(tabs)/trips" style={styles.textLink}>
          View trips <Text style={styles.linkArrow}>→</Text>
        </Link>
      </View>

      <SectionHeading title="Recent activity" detail="Your latest entries" />
      <View style={styles.activityCard}>
        <View style={styles.activityIcon}>
          <Text style={styles.activityEmoji}>📋</Text>
        </View>
        <View style={styles.activityTextWrap}>
          <Text style={styles.activityTitle}>Nothing recorded yet</Text>
          <Text style={styles.activityDescription}>
            Trips, collections and expenses will show up here as you use Truck Desk.
          </Text>
        </View>
      </View>

      <Text style={styles.footerNote}>
        Your figures will update when you add real business records.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 32, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { color: '#14243A', fontSize: 16, fontWeight: '900', letterSpacing: 1.6 },
  headerSubtitle: { color: '#8290A3', fontSize: 9, fontWeight: '800', letterSpacing: 1.5, marginTop: 3 },
  avatar: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#E5EBF3', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#263D5A', fontSize: 13, fontWeight: '900' },
  welcome: { gap: 6, marginTop: 4 },
  pageTitle: { color: '#14243A', fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.7 },
  pageSubtitle: { color: '#718096', fontSize: 14, lineHeight: 21 },
  setupCard: { backgroundColor: '#172B45', borderRadius: 20, padding: 19, gap: 10 },
  setupTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  setupIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#29415F', alignItems: 'center', justifyContent: 'center' },
  setupEmoji: { fontSize: 21 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#29415F', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 },
  statusPillComplete: { backgroundColor: '#244D45' },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#F3B65D' },
  statusDotComplete: { backgroundColor: '#79C7A3' },
  statusText: { color: '#D9E2EF', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  setupTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '800', marginTop: 4 },
  setupDescription: { color: '#C2CDDB', fontSize: 13, lineHeight: 20 },
  setupLink: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', marginTop: 3 },
  linkArrow: { fontSize: 16 },
  sectionHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2 },
  sectionTitle: { color: '#1C2E45', fontSize: 16, fontWeight: '800' },
  sectionDetail: { color: '#8A97A8', fontSize: 10, fontWeight: '600' },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { width: '48%', flexGrow: 1, minHeight: 112, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#E9EDF2', gap: 7 },
  metricLabel: { color: '#68788D', fontSize: 11, fontWeight: '700' },
  metricValue: { color: '#182B43', fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  metricNote: { color: '#98A3B1', fontSize: 10, lineHeight: 14 },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, gap: 12 },
  emptyIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#F0F4F8', alignItems: 'center', justifyContent: 'center' },
  emptyEmoji: { fontSize: 18 },
  emptyTextWrap: { gap: 4 },
  emptyTitle: { color: '#24364D', fontSize: 14, fontWeight: '800' },
  emptyDescription: { color: '#7D8999', fontSize: 12, lineHeight: 18 },
  textLink: { color: '#315F91', fontSize: 12, fontWeight: '800' },
  activityCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 15 },
  activityIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#F0F4F8', alignItems: 'center', justifyContent: 'center' },
  activityEmoji: { fontSize: 17 },
  activityTextWrap: { flex: 1, gap: 4 },
  activityTitle: { color: '#24364D', fontSize: 13, fontWeight: '800' },
  activityDescription: { color: '#7D8999', fontSize: 11, lineHeight: 17 },
  footerNote: { color: '#98A3B1', fontSize: 10, textAlign: 'center', marginTop: 2 },
});
