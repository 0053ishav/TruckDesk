import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { formatMoney as formatCurrency, type CurrencyCode } from '@truck-desk/domain';
import { useAppTheme } from '@/lib/theme';
import { TruckDeskMark } from '@/components/brand/TruckDeskMark';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { useWorkspaceSync } from '@/lib/workspace-sync';
import { useWorkspace } from '@/lib/workspace';
import { useSQLiteQuery } from '@/lib/sqlite-query';

import {
  getDashboardSummary,
  type DashboardActivityRecord,
  type DashboardSummary,
  type DashboardCurrencyTotal,
} from '@/lib/database';

const DASHBOARD_TABLES = ['trucks', 'drivers', 'trips', 'trip_collections', 'trip_expenses', 'driver_settlements', 'driver_settlement_payments'] as const;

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
  const styles = createStyles(theme);
  return (
    <View style={styles.sectionHeading}>
      <Text style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
      {detail ? <Text style={[styles.sectionDetail, { color: theme.muted }]}>{detail}</Text> : null}
    </View>
  );
}

function ActivityIcon({ type, currencyCode }: { type: DashboardActivityRecord['type']; currencyCode: CurrencyCode }) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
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
  const styles = createStyles(theme);
  return (
    <View style={[styles.metricCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
      <Text style={[styles.metricLabel, { color: theme.muted }]}>{label}</Text>
      <Text style={[styles.metricValue, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[styles.metricNote, { color: theme.muted }]}>{note}</Text>
    </View>
  );
}

export default function HomeScreen() {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [refreshing, setRefreshing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const syncNow = useWorkspaceSync();
  const { workspace } = useWorkspace();
  const dashboardQuery = useCallback((database: Parameters<typeof getDashboardSummary>[0]) => (
    getDashboardSummary(database)
  ), []);
  const {
    data: summary,
    loading,
    error: queryError,
    refresh,
  } = useSQLiteQuery<DashboardSummary>(dashboardQuery, DASHBOARD_TABLES);
  const loadError = queryError || syncError;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await refresh();
      setSyncError('');
    } catch {
      await refresh();
      setSyncError('Could not check for cloud updates. Showing the latest saved information on this device.');
    } finally {
      setRefreshing(false);
    }
  }, [refresh, syncNow]);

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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}
      >
      <ScreenHeader eyebrow="TRUCK DESK" title="Home" subtitle={workspace?.name || "OWNER WORKSPACE"}
        rightContent={<Link href="/truck-profile" asChild><Pressable accessibilityRole="button" accessibilityLabel="Open truck profile" hitSlop={10}><TruckDeskMark size={42} /></Pressable></Link>}
      />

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
          <View style={[styles.setupIcon, { backgroundColor: theme.subtle }]}>
            <Text style={styles.setupEmoji}>🚚</Text>
          </View>
          <View style={[
            styles.statusPill,
            { backgroundColor: profile ? theme.success : theme.subtle },
          ]}>
            <View style={[
              styles.statusDot,
              { backgroundColor: profile ? theme.primaryText : theme.warning },
            ]} />
            <Text style={[
              styles.statusText,
              { color: profile ? theme.primaryText : theme.muted },
            ]}>{profile ? 'PROFILE SAVED' : 'SETUP PENDING'}</Text>
          </View>
        </View>
        <Text style={[styles.setupTitle, { color: theme.heading }]}>
          {profile ? (profile.nickname || profile.registrationNumber) : "Let's set up your truck"}
        </Text>
        <Text style={[styles.setupDescription, { color: theme.muted }]}>
          {profile
            ? `Truck ${profile.registrationNumber} · Driver ${profile.driverName}`
            : "Add your truck and assigned driver's details to get your workspace ready."}
        </Text>
        <Link href="/truck-profile" asChild>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={profile ? 'Edit truck and driver details' : 'Set up truck and driver details'}
            hitSlop={6}
            style={({ pressed }) => [
              styles.setupLinkButton,
              { backgroundColor: theme.subtle, borderColor: theme.line, opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <Text style={[styles.setupLink, { color: theme.primary }]}>
              {profile ? 'Edit truck & driver' : 'Set up truck'} <Text style={[styles.linkArrow, { color: theme.primary }]}>→</Text>
            </Text>
          </Pressable>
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

      <SectionHeading title="Fleet earnings" detail="All trucks · since first trip recorded" />
      {loading && !summary ? (
        <View style={[styles.loadingCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <ActivityIndicator color={theme.primary} />
          <Text style={[styles.loadingText, { color: theme.muted }]}>Loading earnings…</Text>
        </View>
      ) : summary?.earningsTotals.length ? (
        <Link href="/earnings" asChild>
          <Pressable accessibilityRole="button" style={StyleSheet.flatten([styles.earningsCard, { backgroundColor: theme.surface, borderColor: theme.line }])}>
            {summary.earningsTotals.map((item) => (
              <View key={item.currencyCode} style={styles.earningsCurrency}>
                <View style={styles.earningsTopRow}>
                  <Text style={[styles.earningsCurrencyCode, { color: theme.primary }]}>{item.currencyCode}</Text>
                  <Text style={[styles.earningsContribution, { color: !item.tripsWithDriverPaymentRecorded ? theme.muted : item.estimatedContributionPaise < 0 ? theme.danger : theme.success }]}>
                    {item.tripsWithDriverPaymentRecorded
                      ? formatMoney(item.estimatedContributionPaise, item.currencyCode)
                      : 'Not calculated'}
                  </Text>
                </View>
                <Text style={[styles.earningsDetail, { color: theme.muted }]}>
                  {item.tripsWithDriverPaymentRecorded
                    ? `Contribution for ${item.tripsWithDriverPaymentRecorded} trips${item.tripsMissingDriverPayment ? ` · ${item.tripsMissingDriverPayment} missing driver payment` : ''}`
                    : 'Record driver payment due to calculate contribution'}
                </Text>
                <View style={styles.earningsTopRow}>
                  <Text style={[styles.earningsCashLabel, { color: theme.muted }]}>Recorded cash position</Text>
                  <Text style={[styles.earningsCashValue, { color: item.recordedCashPositionPaise < 0 ? theme.danger : theme.text }]}>
                    {formatMoney(item.recordedCashPositionPaise, item.currencyCode)}
                  </Text>
                </View>
              </View>
            ))}
            <View style={[styles.earningsFooter, { borderTopColor: theme.line }]}>
              <Text style={[styles.earningsFooterText, { color: theme.primary }]}>View fleet financial dashboard</Text>
              <Text style={[styles.earningsFooterArrow, { color: theme.primary }]}>→</Text>
            </View>
          </Pressable>
        </Link>
      ) : (
        <View style={[styles.earningsEmptyCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <Text style={[styles.earningsEmptyTitle, { color: theme.text }]}>Your earnings will appear here</Text>
          <Text style={[styles.earningsDetail, { color: theme.muted }]}>Record trip freight, expenses and driver payment details to see estimated contribution and cash position.</Text>
          <Link href="/earnings" style={[styles.textLink, { color: theme.primary }]}>Open earnings overview →</Link>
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


      <Text style={styles.footerNote}>
        Recorded operational figures only. This is not audited profit or live vehicle tracking.
      </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) { return StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.page },
  scrollView: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 28, gap: 13 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { color: theme.heading, fontSize: 16, fontWeight: '900', letterSpacing: 1.6 },
  headerSubtitle: { color: theme.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1.5, marginTop: 3 },
  welcome: { gap: 3, marginTop: 0 }, 
  pageTitle: { color: theme.heading, fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.4 },
  pageSubtitle: { color: theme.muted, fontSize: 11, lineHeight: 16 },
  setupCard: { backgroundColor: theme.surface, borderRadius: 16, padding: 14, gap: 9, borderWidth: 1, borderColor: theme.line }, 
  setupTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  setupIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  setupEmoji: { fontSize: 18 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: theme.subtle, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 5 }, 
  statusPillComplete: { backgroundColor: theme.success },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.warning },
  statusDotComplete: { backgroundColor: theme.success },
  statusText: { fontSize: 8, fontWeight: '800', letterSpacing: 0.5 },
  setupTitle: { color: theme.heading, fontSize: 15, lineHeight: 20, fontWeight: '800', marginTop: 1 },
  setupDescription: { color: theme.muted, fontSize: 11, lineHeight: 16 },
  setupLinkButton: { alignSelf: 'flex-start', minHeight: 38, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, marginTop: 2 },
  setupLink: { fontSize: 11, fontWeight: '900' },
  linkArrow: { fontSize: 16 },
  sectionHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2 },
  sectionTitle: { color: theme.heading, fontSize: 16, fontWeight: '800' },
  sectionDetail: { color: theme.faint, fontSize: 10, fontWeight: '600' },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { width: '48%', flexGrow: 1, minHeight: 112, backgroundColor: theme.surface, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: theme.line, gap: 7 },
  metricLabel: { color: theme.muted, fontSize: 11, fontWeight: '700' },
  metricValue: { color: theme.heading, fontSize: 23, fontWeight: '800', letterSpacing: -0.5 },
  metricNote: { color: theme.faint, fontSize: 10, lineHeight: 14 },
  emptyCard: { backgroundColor: theme.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 15, gap: 12 },
  emptyIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
  emptyEmoji: { fontSize: 18 },
  emptyTextWrap: { gap: 4 },
  emptyTitle: { color: theme.text, fontSize: 14, fontWeight: '800' },
  emptyDescription: { color: theme.muted, fontSize: 12, lineHeight: 18 },
  textLink: { color: theme.primary, fontSize: 12, fontWeight: '800' },
  earningsCard: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8, gap: 0 },
  earningsCurrency: { paddingVertical: 9, gap: 5 },
  earningsTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  earningsCurrencyCode: { fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  earningsContribution: { fontSize: 16, fontWeight: '900' },
  earningsDetail: { fontSize: 10, lineHeight: 15 },
  earningsCashLabel: { fontSize: 10, fontWeight: '700' },
  earningsCashValue: { fontSize: 11, fontWeight: '900' },
  earningsFooter: { borderTopWidth: 1, paddingTop: 11, paddingBottom: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  earningsFooterText: { fontSize: 11, fontWeight: '900' },
  earningsFooterArrow: { fontSize: 17, fontWeight: '900' },
  earningsEmptyCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 7 },
  earningsEmptyTitle: { fontSize: 12, fontWeight: '900' },
  currentTripCard: { backgroundColor: theme.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 15, gap: 12 },
  tripStatusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tripStatus: { color: theme.success, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  tripDate: { color: theme.muted, fontSize: 10, fontWeight: '700' },
  routeTitle: { color: theme.text, fontSize: 17, fontWeight: '800' },
  tripMoneyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tripMoneyCell: { flex: 1, minWidth: '28%', gap: 4 },
  tripMoneyLabel: { color: theme.muted, fontSize: 8, fontWeight: '800' },
  tripMoneyValue: { color: theme.text, fontSize: 12, fontWeight: '800' },
  tripMoneyOutstanding: { color: theme.warning, fontSize: 12, fontWeight: '900' },
  loadingCard: { minHeight: 74, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 16, borderWidth: 1, padding: 15 },
  loadingText: { color: theme.muted, fontSize: 11 },
  errorCard: { backgroundColor: theme.subtle, borderColor: theme.line, borderWidth: 1, borderRadius: 14, padding: 13, gap: 5 },
  errorTitle: { color: theme.warning, fontSize: 12, fontWeight: '800' },
  errorText: { color: theme.warning, fontSize: 11, lineHeight: 16 },
  activityList: { backgroundColor: theme.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 14 },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: theme.line, paddingVertical: 12 },
  activityIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
  activityEmoji: { color: theme.primary, fontSize: 15, fontWeight: '900' },
  activityTextWrap: { flex: 1, gap: 3 },
  activityTitle: { color: theme.text, fontSize: 12, fontWeight: '800' },
  activityDescription: { color: theme.muted, fontSize: 10, lineHeight: 15 },
  activityDate: { color: theme.faint, fontSize: 9 },
  activityAmount: { color: theme.text, fontSize: 11, fontWeight: '800' },
  activityCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: theme.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 15 },
  footerNote: { color: theme.faint, fontSize: 10, textAlign: 'center', marginTop: 2 },
});
}
