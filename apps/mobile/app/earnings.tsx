import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatMoney as formatCurrency, type CurrencyCode } from '@truck-desk/domain';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { FinancialInfoButton } from '@/components/FinancialInfoButton';
import { useAppTheme } from '@/lib/theme';
import { useSQLiteQuery } from '@/lib/sqlite-query';
import { useWorkspaceSync } from '@/lib/workspace-sync';
import { getEarningsSummary, type EarningsCurrencyTotal } from '@/lib/database';

const EARNINGS_TABLES = [
  'trips',
  'trip_collections',
  'trip_expenses',
  'driver_settlements',
  'driver_settlement_payments',
] as const;

function formatMoney(amountMinorUnits: number, currency: CurrencyCode): string {
  return formatCurrency(amountMinorUnits, currency);
}

function SummaryRow({ label, value, emphasis = false, negative = false }: {
  label: string;
  value: string;
  emphasis?: boolean;
  negative?: boolean;
}) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  return (
    <View style={styles.summaryRow}>
      <Text style={[styles.summaryLabel, emphasis && styles.summaryEmphasisLabel, { color: emphasis ? theme.text : theme.muted }]}>{label}</Text>
      <Text style={[styles.summaryValue, emphasis && styles.summaryEmphasisValue, { color: negative ? theme.danger : emphasis ? theme.heading : theme.text }]}>{value}</Text>
    </View>
  );
}

function CurrencyEarningsCard({ item }: { item: EarningsCurrencyTotal }) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const hasContribution = item.tripsWithDriverPaymentRecorded > 0;
  return (
    <View style={[styles.currencyCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
      <View style={styles.currencyHeader}>
        <Text style={[styles.currencyCode, { color: theme.primary }]}>{item.currencyCode}</Text>
        <Text style={[styles.tripCount, { color: theme.muted }]}>{item.tripCount} {item.tripCount === 1 ? 'trip' : 'trips'}</Text>
      </View>

      <View style={[styles.contributionPanel, { backgroundColor: theme.subtle }]}>
        <View style={styles.infoHeadingRow}>
          <Text style={[styles.heroLabel, { color: theme.muted }]}>ESTIMATED CONTRIBUTION</Text>
          <FinancialInfoButton
            accessibilityLabel="How earnings are calculated"
            title="How earnings are calculated"
            sections={[
              {
                title: 'Estimated contribution',
                description: 'What your trips are expected to contribute after their recorded costs and agreed driver payments.',
                formula: [
                  { label: 'Agreed freight', tone: 'positive' },
                  { label: 'Operating expenses', operator: '−', tone: 'cost' },
                  { label: 'Agreed driver payment', operator: '−', tone: 'cost' },
                  { label: 'Estimated contribution', operator: '=', tone: 'result' },
                ],
                note: 'Only trips with driver payment details recorded are included.',
              },
              {
                title: 'Recorded cash position',
                description: 'The money actually received and paid so far.',
                formula: [
                  { label: 'Collections received', tone: 'positive' },
                  { label: 'Operating expenses recorded', operator: '−', tone: 'cost' },
                  { label: 'Driver payments made', operator: '−', tone: 'cost' },
                  { label: 'Recorded cash position', operator: '=', tone: 'result' },
                ],
              },
            ]}
            reminder="These are trip-level estimates, not net business profit. Vehicle costs, overheads and taxes may be missing. Keep driver allowance separate from the agreed driver payment, and never record the same payment twice."
          />
        </View>
        <Text style={[styles.heroValue, { color: !hasContribution ? theme.muted : item.estimatedContributionPaise < 0 ? theme.danger : theme.success }]}>
          {hasContribution ? formatMoney(item.estimatedContributionPaise, item.currencyCode) : 'Not available yet'}
        </Text>
        <Text style={[styles.heroHint, { color: theme.muted }]}>
          {hasContribution
            ? `Calculated for ${item.tripsWithDriverPaymentRecorded} trips with driver payment recorded.`
            : 'Record the agreed driver payment for a trip to calculate its contribution.'}
        </Text>
      </View>

      <Text style={[styles.sectionLabel, { color: theme.muted }]}>FREIGHT</Text>
      <SummaryRow label="Agreed freight" value={formatMoney(item.freightRecordedPaise, item.currencyCode)} />
      <SummaryRow label="Freight collected" value={formatMoney(item.freightCollectedPaise, item.currencyCode)} />
      <SummaryRow label="Still to collect" value={formatMoney(item.outstandingFreightPaise, item.currencyCode)} />

      <View style={[styles.rule, { backgroundColor: theme.line }]} />
      <Text style={[styles.sectionLabel, { color: theme.muted }]}>TRIP COSTS & DRIVER</Text>
      <SummaryRow label="Operating expenses" value={formatMoney(item.operatingExpensesPaise, item.currencyCode)} />
      <SummaryRow label="Driver payment agreed" value={formatMoney(item.driverPaymentDuePaise, item.currencyCode)} />
      <SummaryRow label="Driver payment made" value={formatMoney(item.driverPaidPaise, item.currencyCode)} />
      <SummaryRow label="Driver payment remaining" value={formatMoney(item.outstandingDriverPaymentPaise, item.currencyCode)} />

      <View style={[styles.rule, { backgroundColor: theme.line }]} />
      <SummaryRow
        label="Recorded cash position"
        value={formatMoney(item.recordedCashPositionPaise, item.currencyCode)}
        emphasis
        negative={item.recordedCashPositionPaise < 0}
      />
      <Text style={[styles.heroHint, { color: theme.muted }]}>
        Collections received minus recorded operating expenses and actual driver payments.
      </Text>

      {item.tripsMissingDriverPayment > 0 ? (
        <View style={[styles.warningPanel, { backgroundColor: theme.subtle, borderColor: theme.line }]}>
          <Text style={[styles.warningTitle, { color: theme.warning }]}>
            {item.tripsMissingDriverPayment} {item.tripsMissingDriverPayment === 1 ? 'trip needs' : 'trips need'} driver payment details
          </Text>
          <Text style={[styles.warningText, { color: theme.muted }]}>
            Contribution excludes these trips until the agreed driver payment is recorded. This prevents incomplete records from overstating earnings.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export default function EarningsScreen() {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [refreshing, setRefreshing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const syncNow = useWorkspaceSync();
  const query = useCallback((database: Parameters<typeof getEarningsSummary>[0]) => getEarningsSummary(database), []);
  const { data, loading, error, refresh } = useSQLiteQuery<EarningsCurrencyTotal[]>(query, EARNINGS_TABLES);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await refresh();
      setSyncError('');
    } catch {
      await refresh();
      setSyncError('Could not check for cloud updates. Showing the latest saved figures on this device.');
    } finally {
      setRefreshing(false);
    }
  }, [refresh, syncNow]);

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader backHref="/(tabs)" backLabel="Home" eyebrow="BUSINESS PERFORMANCE" title="Earnings" subtitle="Since first trip recorded · grouped by currency" />
        <View style={[styles.introCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <Text style={[styles.introTitle, { color: theme.text }]}>Know what the truck is generating.</Text>
          <Text style={[styles.introText, { color: theme.muted }]}>
            These are operational estimates from the trips and money movements recorded in Truck Desk. Different currencies are never added together.
          </Text>
        </View>

        {syncError ? <Text style={[styles.errorText, { color: theme.warning }]}>{syncError}</Text> : null}
        {loading && !data ? (
          <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <ActivityIndicator color={theme.primary} />
            <Text style={[styles.stateText, { color: theme.muted }]}>Calculating your recorded earnings…</Text>
          </View>
        ) : error ? (
          <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          </View>
        ) : data?.length ? (
          <>
            {data.map((item) => <CurrencyEarningsCard key={item.currencyCode} item={item} />)}
          </>
        ) : (
          <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No trip earnings yet</Text>
            <Text style={[styles.stateText, { color: theme.muted }]}>Create a trip and record freight, collections and expenses to see your business figures here.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) { return StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.page },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 32, gap: 14 },
  introCard: { borderRadius: 15, borderWidth: 1, padding: 15, gap: 6 },
  introTitle: { fontSize: 14, fontWeight: '900' },
  introText: { fontSize: 11, lineHeight: 17 },
  currencyCard: { borderRadius: 17, borderWidth: 1, padding: 15, gap: 10 },
  currencyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  currencyCode: { fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  tripCount: { fontSize: 10, fontWeight: '700' },
  contributionPanel: { borderRadius: 13, padding: 13, gap: 5 },
  heroLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  infoHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroValue: { fontSize: 25, fontWeight: '900', letterSpacing: -0.5 },
  heroHint: { fontSize: 10, lineHeight: 15 },
  sectionLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 0.8, marginTop: 3 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  summaryLabel: { flex: 1, fontSize: 11, lineHeight: 16 },
  summaryValue: { fontSize: 11, fontWeight: '800', textAlign: 'right' },
  summaryEmphasisLabel: { fontWeight: '900' },
  summaryEmphasisValue: { fontSize: 14, fontWeight: '900' },
  rule: { height: 1, marginVertical: 2 },
  warningPanel: { borderRadius: 11, borderWidth: 1, padding: 11, gap: 4, marginTop: 2 },
  warningTitle: { fontSize: 11, fontWeight: '900' },
  warningText: { fontSize: 10, lineHeight: 15 },
  stateCard: { borderRadius: 15, borderWidth: 1, padding: 22, alignItems: 'center', gap: 10 },
  stateText: { fontSize: 11, lineHeight: 17, textAlign: 'center' },
  errorText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  emptyTitle: { fontSize: 14, fontWeight: '900' },
}); }
