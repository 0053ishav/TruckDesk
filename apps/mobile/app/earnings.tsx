import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatMoney as formatCurrency, type CurrencyCode } from '@truck-desk/domain';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { FinancialInfoButton } from '@/components/FinancialInfoButton';
import { useAppTheme } from '@/lib/theme';
import { useSQLiteQuery } from '@/lib/sqlite-query';
import { useWorkspaceSync } from '@/lib/workspace-sync';
import { getEarningsSummary, type EarningsCurrencyTotal, type EarningsSummaryFilters } from '@/lib/database';

const EARNINGS_TABLES = [
  'trucks',
  'trips',
  'trip_collections',
  'trip_expenses',
  'driver_settlements',
  'driver_settlement_payments',
] as const;

type Period = 'all' | 'month' | 'year';
type ActivePicker = 'truck' | 'period' | null;
type TruckOption = { id: string; registrationNumber: string; nickname: string | null };
type TruckBreakdown = TruckOption & { totals: EarningsCurrencyTotal[] };
type EarningsScreenData = {
  trucks: TruckOption[];
  totals: EarningsCurrencyTotal[];
  truckBreakdown: TruckBreakdown[];
};

function formatMoney(amountMinorUnits: number, currency: CurrencyCode): string {
  return formatCurrency(amountMinorUnits, currency);
}

function getPeriodFilters(period: Period): Pick<EarningsSummaryFilters, 'fromDate' | 'toDate'> {
  if (period === 'all') return { fromDate: null, toDate: null };
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const today = `${year}-${month}-${String(now.getDate()).padStart(2, '0')}`;
  return {
    fromDate: period === 'month' ? `${year}-${month}-01` : `${year}-01-01`,
    toDate: today,
  };
}

function SummaryRow({ label, value, tone = 'default', emphasis = false }: {
  label: string;
  value: string;
  tone?: 'default' | 'positive' | 'cost' | 'warning';
  emphasis?: boolean;
}) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const color = tone === 'positive' ? theme.success
    : tone === 'cost' ? theme.danger
      : tone === 'warning' ? theme.warning
        : emphasis ? theme.heading : theme.text;
  return (
    <View style={styles.summaryRow}>
      <Text style={[styles.summaryLabel, { color: emphasis ? theme.text : theme.muted, fontWeight: emphasis ? '800' : '500' }]}>{label}</Text>
      <Text style={[styles.summaryValue, { color, fontSize: emphasis ? 14 : 12 }]}>{value}</Text>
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
          <Text style={[styles.heroLabel, { color: theme.muted }]}>ESTIMATED TRIP CONTRIBUTION</Text>
          <FinancialInfoButton
            accessibilityLabel="How fleet earnings are calculated"
            title="How these figures are calculated"
            sections={[
              {
                title: 'Estimated trip contribution',
                description: 'What recorded trips contribute after their trip costs and agreed driver payments.',
                formula: [
                  { label: 'Agreed freight', tone: 'positive' },
                  { label: 'Trip operating expenses', operator: '−', tone: 'cost' },
                  { label: 'Agreed driver payment', operator: '−', tone: 'cost' },
                  { label: 'Estimated trip contribution', operator: '=', tone: 'result' },
                ],
                note: 'Only trips with driver payment details recorded are included.',
              },
              {
                title: 'Recorded cash position',
                description: 'Money received, less money actually paid out.',
                formula: [
                  { label: 'Freight collections received', tone: 'positive' },
                  { label: 'Recorded trip expenses', operator: '−', tone: 'cost' },
                  { label: 'Driver payments made', operator: '−', tone: 'cost' },
                  { label: 'Recorded cash position', operator: '=', tone: 'result' },
                ],
              },
            ]}
            reminder="This is not net business profit. EMI, insurance, permits, non-trip maintenance and taxes are not included. Keep driver allowance separate from the agreed driver payment."
          />
        </View>
        <Text style={[styles.heroValue, { color: !hasContribution ? theme.muted : item.estimatedContributionPaise < 0 ? theme.danger : theme.success }]}>
          {hasContribution ? formatMoney(item.estimatedContributionPaise, item.currencyCode) : 'Not available yet'}
        </Text>
        <Text style={[styles.heroHint, { color: theme.muted }]}>
          {hasContribution
            ? `Calculated from ${item.tripsWithDriverPaymentRecorded} trips with driver payment details.`
            : 'Add agreed driver payment details to calculate contribution.'}
        </Text>
      </View>

      <Text style={[styles.sectionLabel, { color: theme.muted }]}>FREIGHT</Text>
      <SummaryRow label="Agreed freight" value={formatMoney(item.freightRecordedPaise, item.currencyCode)} />
      <SummaryRow label="Freight collected" value={formatMoney(item.freightCollectedPaise, item.currencyCode)} tone="positive" />
      <SummaryRow label="Outstanding freight" value={formatMoney(item.outstandingFreightPaise, item.currencyCode)} tone="warning" />

      <View style={[styles.rule, { backgroundColor: theme.line }]} />
      <Text style={[styles.sectionLabel, { color: theme.muted }]}>TRIP COSTS & DRIVER</Text>
      <SummaryRow label="Trip operating expenses" value={formatMoney(item.operatingExpensesPaise, item.currencyCode)} tone="cost" />
      <SummaryRow label="Driver payment agreed" value={formatMoney(item.driverPaymentDuePaise, item.currencyCode)} />
      <SummaryRow label="Driver payments made" value={formatMoney(item.driverPaidPaise, item.currencyCode)} tone="cost" />
      <SummaryRow label="Driver payment remaining" value={formatMoney(item.outstandingDriverPaymentPaise, item.currencyCode)} tone="warning" />

      <View style={[styles.cashPanel, { backgroundColor: theme.subtle }]}>
        <SummaryRow label="Recorded cash position" value={formatMoney(item.recordedCashPositionPaise, item.currencyCode)} emphasis tone={item.recordedCashPositionPaise < 0 ? 'cost' : 'default'} />
        <Text style={[styles.heroHint, { color: theme.muted }]}>Collections received − expenses recorded − driver payments made for these trips.</Text>
      </View>

      {item.tripsMissingDriverPayment > 0 ? (
        <View style={[styles.warningPanel, { backgroundColor: theme.subtle, borderColor: theme.line }]}>
          <Text style={[styles.warningTitle, { color: theme.warning }]}>
            {item.tripsMissingDriverPayment} {item.tripsMissingDriverPayment === 1 ? 'trip needs' : 'trips need'} driver payment details
          </Text>
          <Text style={[styles.warningText, { color: theme.muted }]}>
            Contribution excludes these trips until the agreed driver payment is recorded.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function TruckPerformanceRow({ item }: { item: TruckBreakdown }) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const title = item.nickname?.trim() || item.registrationNumber;
  return (
    <View style={[styles.truckRow, { borderBottomColor: theme.line }]}>
      <View style={styles.truckIdentity}>
        <Text style={[styles.truckName, { color: theme.text }]}>{title}</Text>
        {item.nickname ? <Text style={[styles.truckRegistration, { color: theme.muted }]}>{item.registrationNumber}</Text> : null}
        <Text style={[styles.truckRegistration, { color: theme.muted }]}>
          {item.totals.reduce((sum, total) => sum + total.tripCount, 0)} recorded trips
        </Text>
      </View>
      <View style={styles.truckAmounts}>
        {item.totals.map((total) => (
          <Text key={total.currencyCode} style={[styles.truckAmount, { color: total.tripsWithDriverPaymentRecorded ? (total.estimatedContributionPaise < 0 ? theme.danger : theme.success) : theme.muted }]}>
            {total.tripsWithDriverPaymentRecorded ? formatMoney(total.estimatedContributionPaise, total.currencyCode) : 'Not calculated'} · {total.currencyCode}
          </Text>
        ))}
      </View>
    </View>
  );
}

export default function EarningsScreen() {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [refreshing, setRefreshing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [selectedTruckId, setSelectedTruckId] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>('all');
  const [activePicker, setActivePicker] = useState<ActivePicker>(null);
  const syncNow = useWorkspaceSync();

  const query = useCallback(async (database: Parameters<typeof getEarningsSummary>[0]): Promise<EarningsScreenData> => {
    const trucks = await database.getAllAsync<TruckOption>(`
      SELECT id, registration_number AS registrationNumber, nickname
      FROM trucks
      ORDER BY is_active DESC, registration_number COLLATE NOCASE
    `);
    const periodFilters = getPeriodFilters(period);
    const filters = { ...periodFilters, truckId: selectedTruckId };
    const totals = await getEarningsSummary(database, filters);
    const truckBreakdown = selectedTruckId ? [] : await Promise.all(
      trucks.map(async (truck) => ({
        ...truck,
        totals: await getEarningsSummary(database, { ...periodFilters, truckId: truck.id }),
      })),
    );
    return { trucks, totals, truckBreakdown: truckBreakdown.filter((truck) => truck.totals.length > 0) };
  }, [period, selectedTruckId]);

  const { data, loading, error, refresh } = useSQLiteQuery<EarningsScreenData>(query, EARNINGS_TABLES);

  useEffect(() => {
    void refresh();
  }, [period, selectedTruckId, refresh]);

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

  const truckLabel = selectedTruckId
    ? data?.trucks.find((truck) => truck.id === selectedTruckId)?.nickname
      || data?.trucks.find((truck) => truck.id === selectedTruckId)?.registrationNumber
      || 'Selected truck'
    : 'All trucks';

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          backHref="/(tabs)"
          backLabel="Home"
          eyebrow="BUSINESS PERFORMANCE"
          title="Fleet Earnings"
          subtitle="Financial performance across your trucks"
          rightContent={
            <View style={styles.toolbar}>
              <IconAction
                label="Choose truck"
                symbol={{ ios: 'truck.box', android: 'local_shipping', web: 'local_shipping' }}
                onPress={() => setActivePicker('truck')}
              />
              <IconAction
                label="Choose time period"
                symbol={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }}
                onPress={() => setActivePicker('period')}
              />
              <IconAction
                label="Refresh earnings"
                symbol={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }}
                onPress={() => void onRefresh()}
                loading={refreshing}
              />
            </View>
          }
        />
        <Text style={[styles.filterContext, { color: theme.muted }]}>
          {truckLabel} · {period === 'all' ? 'All time' : period === 'month' ? 'This month' : 'This year'}
        </Text>

        <Modal
          visible={activePicker !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setActivePicker(null)}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setActivePicker(null)}>
            <Pressable
              style={[styles.pickerSheet, { backgroundColor: theme.surface, borderColor: theme.line }]}
              onPress={(event) => event.stopPropagation()}
            >
              <View style={styles.pickerHeader}>
                <Text style={[styles.pickerTitle, { color: theme.heading }]}>
                  {activePicker === 'truck' ? 'Choose truck' : 'Choose period'}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => setActivePicker(null)}>
                  <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} tintColor={theme.muted} size={19} />
                </Pressable>
              </View>
              {activePicker === 'truck' ? (
                <ScrollView style={styles.pickerOptions} showsVerticalScrollIndicator={false}>
                  <PickerOption label="All trucks" selected={!selectedTruckId} onPress={() => { setSelectedTruckId(null); setActivePicker(null); }} />
                  {data?.trucks.map((truck) => (
                    <PickerOption
                      key={truck.id}
                      label={truck.nickname?.trim() || truck.registrationNumber}
                      detail={truck.nickname ? truck.registrationNumber : undefined}
                      selected={selectedTruckId === truck.id}
                      onPress={() => { setSelectedTruckId(truck.id); setActivePicker(null); }}
                    />
                  ))}
                </ScrollView>
              ) : (
                <View style={styles.pickerOptions}>
                  <PickerOption label="All time" selected={period === 'all'} onPress={() => { setPeriod('all'); setActivePicker(null); }} />
                  <PickerOption label="This month" selected={period === 'month'} onPress={() => { setPeriod('month'); setActivePicker(null); }} />
                  <PickerOption label="This year" selected={period === 'year'} onPress={() => { setPeriod('year'); setActivePicker(null); }} />
                </View>
              )}
            </Pressable>
          </Pressable>
        </Modal>

        {syncError ? <Text style={[styles.errorText, { color: theme.warning }]}>{syncError}</Text> : null}
        {loading && !data ? (
          <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <ActivityIndicator color={theme.primary} />
            <Text style={[styles.stateText, { color: theme.muted }]}>Calculating fleet figures…</Text>
          </View>
        ) : error ? (
          <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          </View>
        ) : data?.totals.length ? (
          <>
            {data.totals.map((item) => <CurrencyEarningsCard key={item.currencyCode} item={item} />)}
            {!selectedTruckId && data.truckBreakdown.length ? (
              <View style={[styles.performanceCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                <View style={styles.performanceHeader}>
                  <View style={styles.performanceHeading}>
                    <Text style={[styles.performanceTitle, { color: theme.text }]}>Truck performance</Text>
                    <Text style={[styles.performanceSubtitle, { color: theme.muted }]}>Estimated contribution by truck</Text>
                  </View>
                  <Text style={[styles.performanceCount, { color: theme.muted }]}>{data.truckBreakdown.length} trucks</Text>
                </View>
                {data.truckBreakdown.map((truck) => <TruckPerformanceRow key={truck.id} item={truck} />)}
              </View>
            ) : null}
          </>
        ) : (
          <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>{selectedTruckId ? 'No earnings for this truck yet' : 'No fleet earnings yet'}</Text>
            <Text style={[styles.stateText, { color: theme.muted }]}>Record trips, freight collections, expenses and driver payment details to see financial performance here.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function IconAction({ label, symbol, onPress, loading = false }: {
  label: string;
  symbol: { ios: string; android: string; web: string };
  onPress: () => void;
  loading?: boolean;
}) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.iconAction, { backgroundColor: pressed ? theme.subtle : theme.surface, borderColor: theme.line, opacity: pressed ? 0.75 : 1 }]}
    >
      {loading
        ? <ActivityIndicator size="small" color={theme.primary} />
        : <SymbolView name={symbol} tintColor={theme.primary} size={19} />}
    </Pressable>
  );
}

function PickerOption({ label, detail, selected, onPress }: {
  label: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.pickerOption, { borderBottomColor: theme.line }]}
    >
      <View style={styles.pickerOptionCopy}>
        <Text style={[styles.pickerOptionLabel, { color: theme.text }]}>{label}</Text>
        {detail ? <Text style={[styles.pickerOptionDetail, { color: theme.muted }]}>{detail}</Text> : null}
      </View>
      {selected ? <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} tintColor={theme.primary} size={18} /> : null}
    </Pressable>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) { return StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.page },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 32, gap: 14 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 3 },
  iconAction: { width: 38, height: 38, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  filterContext: { fontSize: 10, fontWeight: '700', marginTop: -7, marginBottom: 1 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(5, 15, 30, 0.48)', justifyContent: 'flex-end', padding: 12 },
  pickerSheet: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 17, paddingTop: 17, paddingBottom: 12, maxHeight: '72%' },
  pickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 8 },
  pickerTitle: { fontSize: 17, fontWeight: '900' },
  pickerOptions: { paddingBottom: 4 },
  pickerOption: { minHeight: 53, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 11 },
  pickerOptionCopy: { flex: 1, gap: 2 },
  pickerOptionLabel: { fontSize: 13, fontWeight: '700' },
  pickerOptionDetail: { fontSize: 10 },
  currencyCard: { borderRadius: 17, borderWidth: 1, padding: 15, gap: 10 },
  currencyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  currencyCode: { fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  tripCount: { fontSize: 10, fontWeight: '700' },
  contributionPanel: { borderRadius: 13, padding: 13, gap: 5 },
  heroLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 0.7, flex: 1 },
  infoHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heroValue: { fontSize: 25, fontWeight: '900', letterSpacing: -0.5 },
  heroHint: { fontSize: 10, lineHeight: 15 },
  sectionLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 0.8, marginTop: 3 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  summaryLabel: { flex: 1, fontSize: 11, lineHeight: 16 },
  summaryValue: { fontWeight: '800', textAlign: 'right' },
  rule: { height: 1, marginVertical: 2 },
  cashPanel: { borderRadius: 11, padding: 11, gap: 5, marginTop: 2 },
  warningPanel: { borderRadius: 11, borderWidth: 1, padding: 11, gap: 4, marginTop: 2 },
  warningTitle: { fontSize: 11, fontWeight: '900' },
  warningText: { fontSize: 10, lineHeight: 15 },
  performanceCard: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingTop: 14 },
  performanceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 9 },
  performanceHeading: { gap: 3 },
  performanceTitle: { fontSize: 14, fontWeight: '900' },
  performanceSubtitle: { fontSize: 10 },
  performanceCount: { fontSize: 10, fontWeight: '700' },
  truckRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 12 },
  truckIdentity: { flex: 1, gap: 2 },
  truckName: { fontSize: 12, fontWeight: '900' },
  truckRegistration: { fontSize: 10 },
  truckAmounts: { alignItems: 'flex-end', gap: 3, flexShrink: 1 },
  truckAmount: { fontSize: 11, fontWeight: '900', textAlign: 'right' },
  stateCard: { borderRadius: 15, borderWidth: 1, padding: 22, alignItems: 'center', gap: 10 },
  stateText: { fontSize: 11, lineHeight: 17, textAlign: 'center' },
  errorText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  emptyTitle: { fontSize: 14, fontWeight: '900', textAlign: 'center' },
}); }
