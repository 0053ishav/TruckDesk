import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { formatMoney as formatCurrency, type CurrencyCode } from '@truck-desk/domain';
import { useAppTheme } from '@/lib/theme';
import { TruckDeskMark } from '@/components/brand/TruckDeskMark';

import {
  getDashboardSummary,
  type DashboardActivityRecord,
  type DashboardSummary,
  type DashboardCurrencyTotal,
} from '@/lib/database';

function formatMoney(amountMinorUnits: number, currency: CurrencyCode): string {
  return formatCurrency(amountMinorUnits, currency);
}

function formatGroupedMoney(totals: DashboardCurrencyTotal[], field: 'freightRecordedMinorUnits' | 'expensesRecordedMinorUnits' | 'outstandingFreightMinorUnits'): string {
  const populated = totals.filter((item) => item[field] !== 0);
  return populated.length
    ? populated.map((item) => formatMoney(item[field], item.currencyCode)).join(' · ')
    : formatMoney(0, 'INR');
}

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function SectionHeading({ title, detail }: { title: string; detail?: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.sectionHeading}>
      <Text style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
      {detail ? <Text style={[styles.sectionDetail, { color: theme.muted }]}>{detail}</Text> : null}
    </View>
  );
}

function ActivityIcon({ type, currencyCode }: { type: DashboardActivityRecord['type']; currencyCode: CurrencyCode }) {
  const theme = useAppTheme();
  const icon = type === 'trip_created' || type === 'trip_completed'
    ? '🛣️'
    : type === 'freight_collection'
      ? currencyCode
      : type === 'trip_expense'
        ? '↗'
        : '🤝';
  return (
    <View style={[styles.activityIcon, { backgroundColor: theme.subtle }]} >
      <Text style={[styles.activityEmoji, { color: theme.primary }]}>{icon}</Text>
    </View>
  );
}

function MetricCard({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  const theme = useAppTheme();
  return (
    <View style={[styles.metricCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
      <Text style={[styles.metricLabel, { color: theme.muted }]}>{label}</Text>
      <Text style={[styles.metricValue, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[styles.metricNote, { color: theme.muted }]}>{note}</Text>
    </View>
  );
}

export default function HomeScreen() {
  const database = useSQLiteContext();
  const theme = useAppTheme();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      getDashboardSummary(database)
        .then((result) => {
          if (!active) return;
          setSummary(result);
          setLoadError('');
        })
        .catch((error: unknown) => {
          if (!active) return;
          setLoadError(error instanceof Error ? error.message : 'Could not load dashboard records.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [database]),
  );

  const profile = summary?.profile;
  const currentTrip = summary?.currentTrip;
  const metrics = summary ? [
    {
      label: 'Trips recorded',
      value: String(summary.tripCount),
      note: 'All saved trips',
    },
    {
      label: 'Agreed freight',
      value: formatGroupedMoney(summary.currencyTotals, 'freightRecordedMinorUnits'),
      note: 'Totals grouped by currency',
    },
    {
      label: 'Outstanding freight',
      value: formatGroupedMoney(summary.currencyTotals, 'outstandingFreightMinorUnits'),
      note: 'Grouped by currency · no conversion',
    },
    {
      label: 'Expenses recorded',
      value: formatGroupedMoney(summary.currencyTotals, 'expensesRecordedMinorUnits'),
      note: 'Trip expenses grouped by currency',
    },
  ] : [];

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
      <View style={styles.header}>
        <View>
          <Text style={[styles.brand, { color: theme.primary }]}>TRUCK DESK</Text>
          <Text style={[styles.headerSubtitle, { color: theme.muted }]}>OWNER WORKSPACE</Text>
        </View>
        <TruckDeskMark size={42} />
      </View>

      <View style={styles.welcome}>
        <Text style={[styles.pageTitle, { color: theme.heading }]}>Your business, at a glance.</Text>
        <Text style={[styles.pageSubtitle, { color: theme.muted }]}>
          A clear view of your truck, trips and recorded money movements.
        </Text>
      </View>

      {loadError ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>Dashboard unavailable</Text>
          <Text style={styles.errorText}>{loadError}</Text>
        </View>
      ) : null}

      <View style={[styles.setupCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
        <View style={styles.setupTopline}>
          <View style={styles.setupIcon}>
            <Text style={styles.setupEmoji}>🚚</Text>
          </View>
          <View style={[styles.statusPill, profile && styles.statusPillComplete]}>
            <View style={[styles.statusDot, profile && styles.statusDotComplete]} />
            <Text style={styles.statusText}>{profile ? 'PROFILE SAVED' : 'SETUP PENDING'}</Text>
          </View>
        </View>
        <Text style={[styles.setupTitle, { color: theme.text }]}>
          {profile ? (profile.nickname || profile.registrationNumber) : "Let's set up your truck"}
        </Text>
        <Text style={[styles.setupDescription, { color: theme.muted }]}>
          {profile
            ? `Truck ${profile.registrationNumber} · Driver ${profile.driverName}`
            : "Add your truck and assigned driver's details to get your workspace ready."}
        </Text>
        <Link href="/(tabs)/truck" style={styles.setupLink}>
          {profile ? 'Edit truck & driver' : 'Open truck profile'} <Text style={styles.linkArrow}>→</Text>
        </Link>
      </View>

      <SectionHeading title="Business overview" detail="Recorded figures only" />
      {loading && !summary ? (
        <View style={[styles.loadingCard, { backgroundColor: theme.surface, borderColor: theme.line }]} >
          <ActivityIndicator color={theme.primary} />
          <Text style={[styles.loadingText, { color: theme.muted }]}>Loading your business figures…</Text>
        </View>
      ) : summary ? (
        <View style={styles.metricsGrid}>
          {metrics.map((metric) => (
            <MetricCard key={metric.label} {...metric} />
          ))}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Figures could not be loaded</Text>
          <Text style={styles.emptyDescription}>Open the Home tab again to retry.</Text>
        </View>
      )}

      <SectionHeading title="Current trip" detail="Saved trip status" />
      {loading && !summary ? (
        <View style={[styles.loadingCard, { backgroundColor: theme.surface, borderColor: theme.line }]} >
          <ActivityIndicator color={theme.primary} />
        </View>
      ) : currentTrip ? (
        <View style={[styles.currentTripCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <View style={styles.tripStatusRow}>
            <Text style={[styles.tripStatus, { color: theme.success }]}>IN PROGRESS</Text>
            <Text style={[styles.tripDate, { color: theme.muted }]}>{formatDate(currentTrip.tripDate)}</Text>
          </View>
          <Text style={[styles.routeTitle, { color: theme.text }]}>{currentTrip.origin} → {currentTrip.destination}</Text>
          <View style={styles.tripMoneyRow}>
            <View style={styles.tripMoneyCell}>
              <Text style={[styles.tripMoneyLabel, { color: theme.muted }]}>AGREED FREIGHT</Text>
              <Text style={[styles.tripMoneyValue, { color: theme.text }]}>{formatMoney(currentTrip.agreedFreightPaise, currentTrip.currencyCode)}</Text>
            </View>
            <View style={styles.tripMoneyCell}>
              <Text style={[styles.tripMoneyLabel, { color: theme.muted }]}>COLLECTED</Text>
              <Text style={[styles.tripMoneyValue, { color: theme.text }]}>{formatMoney(currentTrip.collectedFreightPaise, currentTrip.currencyCode)}</Text>
            </View>
            <View style={styles.tripMoneyCell}>
              <Text style={[styles.tripMoneyLabel, { color: theme.muted }]}>TO COLLECT</Text>
              <Text style={[styles.tripMoneyOutstanding, { color: theme.warning }]}>{formatMoney(currentTrip.outstandingFreightPaise, currentTrip.currencyCode)}</Text>
            </View>
          </View>
          <Link href="/(tabs)/trips" style={styles.textLink}>Open trip records <Text style={styles.linkArrow}>→</Text></Link>
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Text style={styles.emptyEmoji}>🛣️</Text>
          </View>
          <View style={styles.emptyTextWrap}>
            <Text style={styles.emptyTitle}>No active trip</Text>
            <Text style={styles.emptyDescription}>
              Create a trip to see its route and freight collection position here.
            </Text>
          </View>
          <Link href="/(tabs)/trips" style={styles.textLink}>
            View trips <Text style={styles.linkArrow}>→</Text>
          </Link>
        </View>
      )}

      <SectionHeading title="Recent activity" detail="Latest saved entries" />
      {loading && !summary ? (
        <View style={[styles.loadingCard, { backgroundColor: theme.surface, borderColor: theme.line }]} >
          <ActivityIndicator color={theme.primary} />
          <Text style={[styles.loadingText, { color: theme.muted }]}>Loading recent activity…</Text>
        </View>
      ) : summary && summary.recentActivity.length > 0 ? (
        <View style={[styles.activityList, { backgroundColor: theme.surface, borderColor: theme.line }]} >
          {summary.recentActivity.map((activity) => (
            <View key={activity.id} style={[styles.activityRow, { borderBottomColor: theme.line }]} >
              <ActivityIcon type={activity.type} currencyCode={activity.currencyCode} />
              <View style={styles.activityTextWrap}>
                <Text style={[styles.activityTitle, { color: theme.text }]}>{activity.title}</Text>
                <Text style={[styles.activityDescription, { color: theme.muted }]}>{activity.description}</Text>
                <Text style={[styles.activityDate, { color: theme.faint }]}>{formatDate(activity.activityDate)}</Text>
              </View>
              {activity.amountPaise !== null ? (
                <Text style={[styles.activityAmount, { color: theme.text }]}>{formatMoney(activity.amountPaise, activity.currencyCode)}</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <View style={[styles.activityCard, { backgroundColor: theme.surface, borderColor: theme.line }]} >
          <View style={[styles.activityIcon, { backgroundColor: theme.subtle }]}>
            <Text style={[styles.activityEmoji, { color: theme.primary }]}>📋</Text>
          </View>
          <View style={styles.activityTextWrap}>
            <Text style={[styles.activityTitle, { color: theme.text }]}>Nothing recorded yet</Text>
            <Text style={[styles.activityDescription, { color: theme.muted }]}>
              Trips, collections, expenses and driver payments will appear here.
            </Text>
          </View>
        </View>
      )}

      <View style={styles.quickLinks}>
        <Link href="/(tabs)/trips" style={styles.quickLink}>Trips <Text style={styles.linkArrow}>→</Text></Link>
        <Link href="/(tabs)/expenses" style={styles.quickLink}>Expenses <Text style={styles.linkArrow}>→</Text></Link>
        <Link href="/(tabs)/truck" style={styles.quickLink}>Truck profile <Text style={styles.linkArrow}>→</Text></Link>
      </View>

      <Text style={styles.footerNote}>
        Recorded operational figures only. This is not audited profit or live vehicle tracking.
      </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  scrollView: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 32, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { color: '#14243A', fontSize: 16, fontWeight: '900', letterSpacing: 1.6 },
  headerSubtitle: { color: '#8290A3', fontSize: 9, fontWeight: '800', letterSpacing: 1.5, marginTop: 3 },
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
  metricValue: { color: '#182B43', fontSize: 23, fontWeight: '800', letterSpacing: -0.5 },
  metricNote: { color: '#98A3B1', fontSize: 10, lineHeight: 14 },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, gap: 12 },
  emptyIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#F0F4F8', alignItems: 'center', justifyContent: 'center' },
  emptyEmoji: { fontSize: 18 },
  emptyTextWrap: { gap: 4 },
  emptyTitle: { color: '#24364D', fontSize: 14, fontWeight: '800' },
  emptyDescription: { color: '#7D8999', fontSize: 12, lineHeight: 18 },
  textLink: { color: '#315F91', fontSize: 12, fontWeight: '800' },
  currentTripCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, gap: 12 },
  tripStatusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tripStatus: { color: '#1D6A4B', fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  tripDate: { color: '#8290A3', fontSize: 10, fontWeight: '700' },
  routeTitle: { color: '#24364D', fontSize: 17, fontWeight: '800' },
  tripMoneyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tripMoneyCell: { flex: 1, minWidth: '28%', gap: 4 },
  tripMoneyLabel: { color: '#8290A3', fontSize: 8, fontWeight: '800' },
  tripMoneyValue: { color: '#24364D', fontSize: 12, fontWeight: '800' },
  tripMoneyOutstanding: { color: '#A14D25', fontSize: 12, fontWeight: '900' },
  loadingCard: { minHeight: 74, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 16, borderWidth: 1, padding: 15 },
  loadingText: { color: '#8290A3', fontSize: 11 },
  errorCard: { backgroundColor: '#FFF5F2', borderColor: '#F1D4C8', borderWidth: 1, borderRadius: 14, padding: 13, gap: 5 },
  errorTitle: { color: '#914A32', fontSize: 12, fontWeight: '800' },
  errorText: { color: '#914A32', fontSize: 11, lineHeight: 16 },
  activityList: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', paddingHorizontal: 14 },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: '#EEF1F5', paddingVertical: 12 },
  activityIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#F0F4F8', alignItems: 'center', justifyContent: 'center' },
  activityEmoji: { color: '#315F91', fontSize: 15, fontWeight: '900' },
  activityTextWrap: { flex: 1, gap: 3 },
  activityTitle: { color: '#24364D', fontSize: 12, fontWeight: '800' },
  activityDescription: { color: '#7D8999', fontSize: 10, lineHeight: 15 },
  activityDate: { color: '#9AA5B3', fontSize: 9 },
  activityAmount: { color: '#24364D', fontSize: 11, fontWeight: '800' },
  activityCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 15 },
  quickLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quickLink: { backgroundColor: '#E8EEF5', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: '#315F91', fontSize: 11, fontWeight: '800' },
  footerNote: { color: '#98A3B1', fontSize: 10, textAlign: 'center', marginTop: 2 },
});
