import { useCallback, useMemo, useState } from 'react';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { CompactActionButton } from '@/components/navigation/CompactActionButton';
import { useSQLiteQuery } from '@/lib/sqlite-query';
import { useTripFinanceQuery } from '@/lib/trip-finance-query';
import { useWorkspaceSync } from '@/lib/workspace-sync';
import { formatMoney as formatCurrency } from '@truck-desk/domain';

import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';
import { useAuth } from '@/lib/auth';
import { useAppTheme } from '@/lib/theme';
import {
  deleteTripExpense,
  formatTripNumber,
  listTrips,
  type TripExpenseCategory,
  type TripExpenseRecord,
} from '@/lib/database';

const EXPENSE_CATEGORIES: TripExpenseCategory[] = ['diesel', 'toll', 'driver_allowance', 'food', 'loading_unloading', 'repair_maintenance', 'other'];

const CATEGORY_LABELS: Record<TripExpenseCategory, string> = {
  diesel: 'Diesel',
  toll: 'Toll',
  driver_allowance: 'Driver allowance',
  food: 'Food',
  loading_unloading: 'Loading / unloading',
  repair_maintenance: 'Repair / maintenance',
  other: 'Other',
};

const CATEGORY_ICONS = {
  diesel: { ios: 'fuelpump.fill', android: 'local_gas_station', web: 'local_gas_station' },
  toll: { ios: 'road.lanes', android: 'toll', web: 'toll' },
  driver_allowance: { ios: 'person.fill', android: 'person', web: 'person' },
  food: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  loading_unloading: { ios: 'shippingbox.fill', android: 'inventory_2', web: 'inventory_2' },
  repair_maintenance: { ios: 'wrench.and.screwdriver.fill', android: 'build', web: 'build' },
  other: { ios: 'ellipsis.circle.fill', android: 'more_horiz', web: 'more_horiz' },
} as const satisfies Record<TripExpenseCategory, { ios: string; android: string; web: string }>;

function formatMoney(amount: number, currency: import('@truck-desk/domain').CurrencyCode): string {
  return formatCurrency(amount, currency);
}

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatGroupDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.getTime() === today.getTime()) return 'Today';
  if (date.getTime() === yesterday.getTime()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
}

export default function ExpensesScreen() {
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const { isWorkspaceOwner } = useAuth();
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const tripsQuery = useCallback((db: Parameters<typeof listTrips>[0]) => listTrips(db), []);
  const {
    data: tripsData,
    loading: tripsLoading,
    error: tripsQueryError,
    refresh: refreshTrips,
  } = useSQLiteQuery(tripsQuery, ['trips', 'drivers']);
  const {
    data: financeData,
    loading: financeLoading,
    error: financeQueryError,
    refresh: refreshFinance,
  } = useTripFinanceQuery();
  const trips = useMemo(() => tripsData ?? [], [tripsData]);
  const expenses = financeData?.expenses ?? [];
  const loading = tripsLoading || financeLoading;
  const queryError = tripsQueryError || financeQueryError;
  const refresh = useCallback(async () => {
    const [tripResult, financeResult] = await Promise.all([refreshTrips(), refreshFinance()]);
    return tripResult && financeResult ? true : null;
  }, [refreshTrips, refreshFinance]);
  const [selectedTripIdState, setSelectedTripId] = useState('');
  const selectedTripId = trips.some((trip) => trip.id === selectedTripIdState)
    ? selectedTripIdState
    : trips[0]?.id ?? '';
  const [tripSearch, setTripSearch] = useState('');
  const [tripStatusFilter, setTripStatusFilter] = useState<'all' | 'in_progress' | 'completed'>('all');
  const [showTripPicker, setShowTripPicker] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<TripExpenseCategory | 'all'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const syncNow = useWorkspaceSync();

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await refresh();
      setLoadError('');
    } catch {
      await refresh().catch(() => undefined);
      setLoadError('Could not check for cloud updates. Showing the latest saved expenses on this device.');
    } finally {
      setRefreshing(false);
    }
  }, [refresh, syncNow]);

  const selectedTrip = trips.find((trip) => trip.id === selectedTripId) ?? null;
  const visibleLoadError = loadError || queryError || '';
  const filteredTrips = trips.filter((trip) => {
    const query = tripSearch.trim().toLocaleLowerCase();
    const matchesSearch = !query || `${trip.origin} ${trip.destination}`.toLocaleLowerCase().includes(query);
    const matchesStatus = tripStatusFilter === 'all' || trip.status === tripStatusFilter;
    return matchesSearch && matchesStatus;
  });
  const visibleExpenses = expenses.filter((expense) => expense.tripId === selectedTripId);
  const totalExpenses = visibleExpenses.reduce((total, expense) => total + expense.amountPaise, 0);
  const filteredExpenses = selectedCategory === 'all'
    ? visibleExpenses
    : visibleExpenses.filter((expense) => expense.category === selectedCategory);
  const groups = new Map<string, TripExpenseRecord[]>();
  filteredExpenses.forEach((expense) => {
    const key = expense.expenseDate.slice(0, 10);
    const existing = groups.get(key) ?? [];
    existing.push(expense);
    groups.set(key, existing);
  });
  const groupedExpenses = Array.from(groups.entries());

  function confirmDelete(expense: TripExpenseRecord) {
    showAlert({
      title: 'Delete this expense?',
      message: `${CATEGORY_LABELS[expense.category]} · ${formatMoney(expense.amountPaise, selectedTrip?.currencyCode ?? 'INR')} will be moved to Deleted Items. You can restore it later.`,
      actions: [
        { label: 'Keep expense', style: 'cancel' },
        {
          label: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteTripExpense(database, expense.id).then(async () => { await refreshFinance(); showAlert({ title: 'Expense moved to Deleted Items', message: 'You can restore it from Settings → Deleted Items.' }); }).catch((error: unknown) =>
              showAlert({
                title: 'Could not delete expense',
                message: error instanceof Error ? error.message : 'Please try again.',
              }),
            );
          },
        },
      ],
    });
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}>
        <ScreenHeader eyebrow="TRIP COSTS" title="Expenses" subtitle="Every rupee recorded. Every trip accounted for."
          rightContent={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><CompactActionButton label="Choose trip" symbol={{ ios: 'truck.box', android: 'local_shipping', web: 'local_shipping' }} onPress={() => setShowTripPicker(true)} disabled={trips.length === 0} /><CompactActionButton label="Refresh expenses" symbol={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }} onPress={() => void onRefresh()} loading={refreshing} /></View>}
        />

      {loading ? (
        <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <ActivityIndicator color={theme.primary} />
          <Text style={[styles.stateText, { color: theme.muted }]}>Loading trips and expenses…</Text>
        </View>
      ) : loadError ? (
        <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <Text style={[styles.errorText, { color: theme.danger }]}>{loadError}</Text>
        </View>
      ) : trips.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.subtle }]}>
            <SymbolView name={{ ios: 'truck.box', android: 'local_shipping', web: 'local_shipping' }} tintColor={theme.primary} size={24} />
          </View>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Start with a trip</Text>
          <Text style={[styles.cardDescription, { color: theme.muted }]}>
            Trip expenses must be linked to a trip. Create your first trip before recording fuel, tolls or other costs.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Selected trip</Text>
            <Text style={[styles.sectionHint, { color: theme.muted }]}>{trips.length} trip{trips.length === 1 ? '' : 's'}</Text>
          </View>

          {selectedTrip && !showTripPicker ? (
            <View style={[styles.tripPanel, { backgroundColor: theme.surface, borderColor: theme.line }]}>
              <View style={styles.tripPanelTop}>
                <View style={[styles.routeIcon, { backgroundColor: theme.subtle }]}>
                  <SymbolView name={{ ios: 'truck.box.fill', android: 'local_shipping', web: 'local_shipping' }} tintColor={theme.primary} size={19} />
                </View>
                <View style={styles.routeCopy}>
                  <View style={styles.tripNumberBadge}>
                    <Text style={[styles.tripNumberText, { color: theme.primary }]}>TRIP {formatTripNumber(selectedTrip.sequenceNumber)}</Text>
                  </View>
                  <Text style={[styles.routeLabel, { color: theme.faint }]}>CURRENT JOURNEY</Text>
                  <Text style={[styles.routeTitle, { color: theme.heading }]} numberOfLines={2}>
                    {selectedTrip.origin} <Text style={{ color: theme.primary }}>→</Text> {selectedTrip.destination}
                  </Text>
                </View>
                <View style={[styles.statusPill, { backgroundColor: theme.subtle }]}>
                  <View style={[styles.statusDot, { backgroundColor: selectedTrip.status === 'in_progress' ? theme.primary : theme.muted }]} />
                  <Text style={[styles.statusText, { color: theme.muted }]}>
                    {selectedTrip.status === 'in_progress' ? 'Active' : 'Completed'}
                  </Text>
                </View>
              </View>
              <View style={[styles.tripPanelBottom, { borderTopColor: theme.line }]}>
                <Text style={[styles.tripDate, { color: theme.muted }]}>{formatDate(selectedTrip.tripDate)}</Text>
                {trips.length > 1 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setShowTripPicker(true)}
                    style={styles.changeTripButton}
                  >
                    <Text style={[styles.changeTripText, { color: theme.primary }]}>Change trip</Text>
                    <SymbolView name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} tintColor={theme.primary} size={14} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}

          {showTripPicker ? (
            <View style={[styles.pickerPanel, { backgroundColor: theme.surface, borderColor: theme.line }]}>
              <View style={styles.pickerHeader}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Choose a trip</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => { setShowTripPicker(false); setTripSearch(''); setTripStatusFilter('all'); }}
                  hitSlop={8}
                >
                  <Text style={[styles.changeTripText, { color: theme.primary }]}>Done</Text>
                </Pressable>
              </View>
              <TextInput
                accessibilityLabel="Search trips by origin or destination"
                value={tripSearch}
                onChangeText={setTripSearch}
                placeholder="Search origin or destination"
                placeholderTextColor={theme.faint}
                returnKeyType="search"
                style={[styles.tripSearchInput, { backgroundColor: theme.input, borderColor: theme.line, color: theme.text }]}
              />
              <View style={styles.tripFilters}>
                {([
                  { value: 'all', label: 'All' },
                  { value: 'in_progress', label: 'Active' },
                  { value: 'completed', label: 'Completed' },
                ] as const).map((filter) => (
                  <Pressable
                    key={filter.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: tripStatusFilter === filter.value }}
                    onPress={() => setTripStatusFilter(filter.value)}
                    style={[
                      styles.tripFilter,
                      {
                        backgroundColor: tripStatusFilter === filter.value ? theme.primary : theme.subtle,
                        borderColor: tripStatusFilter === filter.value ? theme.primary : theme.line,
                      },
                    ]}
                  >
                    <Text style={[styles.tripFilterText, { color: tripStatusFilter === filter.value ? theme.primaryText : theme.muted }]}>
                      {filter.label}
                    </Text>
                  </Pressable>
                ))}
                <Text style={[styles.sectionHint, { color: theme.muted }]}>{filteredTrips.length} shown</Text>
              </View>
              <View style={styles.tripPicker}>
                {filteredTrips.map((trip) => (
                  <Pressable
                    key={trip.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: selectedTripId === trip.id }}
                    onPress={() => {
                      setSelectedTripId(trip.id);
                      setSelectedCategory('all');
                      setShowTripPicker(false);
                      setTripSearch('');
                      setTripStatusFilter('all');
                    }}
                    style={[
                      styles.tripChoice,
                      {
                        backgroundColor: selectedTripId === trip.id ? theme.subtle : theme.surface,
                        borderColor: selectedTripId === trip.id ? theme.primary : theme.line,
                      },
                    ]}
                  >
                    <View style={styles.tripChoiceTop}>
                      <View style={styles.tripChoiceHeading}>
                        <Text style={[styles.tripChoiceNumber, { color: selectedTripId === trip.id ? theme.primary : theme.muted }]}>TRIP {formatTripNumber(trip.sequenceNumber)}</Text>
                        {selectedTripId === trip.id ? (
                          <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={theme.primary} size={18} />
                        ) : null}
                      </View>
                      <Text style={[styles.tripChoiceTitle, { color: selectedTripId === trip.id ? theme.primary : theme.text }]} numberOfLines={1}>
                        {trip.origin} → {trip.destination}
                      </Text>
                      {selectedTripId === trip.id ? (
                        <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={theme.primary} size={18} />
                      ) : null}
                    </View>
                    <Text style={[styles.tripChoiceMeta, { color: theme.muted }]}>
                      {formatDate(trip.tripDate)} · {trip.status === 'in_progress' ? 'Active' : 'Completed'}
                    </Text>
                  </Pressable>
                ))}
                {filteredTrips.length === 0 ? (
                  <Text style={[styles.noTripsFound, { color: theme.muted }]}>No trips match your search or filter.</Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {selectedTrip ? (
            <>
              <View style={[styles.summaryCard, { backgroundColor: theme.primary }]}>
                <View style={styles.summaryTopline}>
                  <Text style={[styles.summaryLabel, { color: theme.primaryText }]}>TOTAL RECORDED</Text>
                  <View style={styles.summaryBadge}>
                    <SymbolView name={{ ios: 'arrow.down.left', android: 'south_west', web: 'south_west' }} tintColor={theme.primaryText} size={11} />
                    <Text style={[styles.summaryBadgeText, { color: theme.primaryText }]}>Trip costs</Text>
                  </View>
                </View>
                <Text style={[styles.summaryValue, { color: theme.primaryText }]}>
                  {formatMoney(totalExpenses, selectedTrip.currencyCode)}
                </Text>
                <View style={styles.summaryFooter}>
                  <Text style={[styles.summaryCount, { color: theme.primaryText }]}>
                    {visibleExpenses.length} expense{visibleExpenses.length === 1 ? '' : 's'} recorded
                  </Text>
                  <View style={styles.summaryDivider} />
                  <Text style={[styles.summaryCount, { color: theme.primaryText }]}>
                    {selectedTrip.status === 'in_progress' ? 'Trip in progress' : 'Trip completed'}
                  </Text>
                </View>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/(tabs)/expense-form', params: { tripId: selectedTrip.id, returnTo: 'expenses' } })}
                style={[styles.addButton, { backgroundColor: theme.surface, borderColor: theme.primary }]}
              >
                <View style={[styles.addIcon, { backgroundColor: theme.primary }]}>
                  <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor={theme.primaryText} size={21} />
                </View>
                <View style={styles.addCopy}>
                  <Text style={[styles.addTitle, { color: theme.text }]}>Add expense</Text>
                  <Text style={[styles.addSubtitle, { color: theme.muted }]}>Record diesel, toll, food, repairs and more</Text>
                </View>
                <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={theme.primary} size={18} />
              </Pressable>

              <View style={styles.historyHeader}>
                <View>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>Expense history</Text>
                  <Text style={[styles.historySubtitle, { color: theme.muted }]}>Costs recorded for this trip</Text>
                </View>
                <Text style={[styles.sectionHint, { color: theme.muted }]}>{filteredExpenses.length} {selectedCategory === 'all' ? 'entries' : 'shown'}</Text>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryFilters}>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: selectedCategory === 'all' }} onPress={() => setSelectedCategory('all')} style={[styles.categoryFilter, { backgroundColor: selectedCategory === 'all' ? theme.primary : theme.surface, borderColor: selectedCategory === 'all' ? theme.primary : theme.line }]}>
                  <Text style={[styles.categoryFilterText, { color: selectedCategory === 'all' ? theme.primaryText : theme.muted }]}>All</Text>
                </Pressable>
                {EXPENSE_CATEGORIES.map((category) => {
                  const selected = selectedCategory === category;
                  const count = visibleExpenses.filter((expense) => expense.category === category).length;
                  return (
                    <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${CATEGORY_LABELS[category]}, ${count} expenses`} onPress={() => setSelectedCategory(category)} style={[styles.categoryFilter, { backgroundColor: selected ? theme.primary : theme.surface, borderColor: selected ? theme.primary : theme.line }]}>
                      <Text style={[styles.categoryFilterText, { color: selected ? theme.primaryText : theme.muted }]}>{CATEGORY_LABELS[category]}{count > 0 ? ` · ${count}` : ''}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {filteredExpenses.length === 0 ? (
                <View style={[styles.emptyHistory, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                  <View style={[styles.emptyIcon, { backgroundColor: theme.subtle }]}>
                    <SymbolView name={{ ios: 'receipt', android: 'receipt_long', web: 'receipt' }} tintColor={theme.primary} size={23} />
                  </View>
                  <Text style={[styles.emptyHistoryTitle, { color: theme.text }]}>{visibleExpenses.length === 0 ? 'No expenses yet' : `No ${CATEGORY_LABELS[selectedCategory as TripExpenseCategory]} expenses`}</Text>
                  <Text style={[styles.cardDescription, { color: theme.muted }]}>
                    {visibleExpenses.length === 0 ? 'Add the first cost for this trip. It will be included in the trip’s operating expense total.' : 'There are no expenses in this category for the selected trip. Choose another category or view all expenses.'}
                  </Text>
                  {visibleExpenses.length > 0 ? (
                    <Pressable accessibilityRole="button" onPress={() => setSelectedCategory('all')} style={styles.clearCategoryButton}>
                      <Text style={[styles.changeTripText, { color: theme.primary }]}>Show all expenses</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                groupedExpenses.map(([date, dayExpenses]) => (
                  <View key={date} style={styles.dayGroup}>
                    <View style={styles.dayHeader}>
                      <Text style={[styles.dayTitle, { color: theme.text }]}>{formatGroupDate(date)}</Text>
                      <Text style={[styles.dayTotal, { color: theme.muted }]}>
                        {formatMoney(dayExpenses.reduce((sum, expense) => sum + expense.amountPaise, 0), selectedTrip.currencyCode)}
                      </Text>
                    </View>
                    <View style={[styles.dayCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                      {dayExpenses.map((expense, index) => (
                        <View key={expense.id} style={[styles.expenseItem, index > 0 && { borderTopWidth: 1, borderTopColor: theme.line }]}>
                          <View style={[styles.expenseIcon, { backgroundColor: theme.subtle }]}>
                            <SymbolView name={CATEGORY_ICONS[expense.category]} tintColor={theme.primary} size={18} />
                          </View>
                          <View style={styles.expenseDetails}>
                            <Text style={[styles.expenseCategory, { color: theme.text }]}>{CATEGORY_LABELS[expense.category]}</Text>
                            <Text style={[styles.expenseMeta, { color: theme.muted }]} numberOfLines={2}>
                              {expense.note || formatDate(expense.expenseDate)}
                            </Text>
                          </View>
                          <View style={styles.expenseRight}>
                            <Text style={[styles.expenseAmount, { color: theme.heading }]}>
                              {formatMoney(expense.amountPaise, selectedTrip.currencyCode)}
                            </Text>
                            <View style={styles.expenseActions}>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Edit ${CATEGORY_LABELS[expense.category]} expense`}
                                onPress={() => router.push({ pathname: '/(tabs)/expense-form', params: { tripId: selectedTrip.id, expenseId: expense.id, returnTo: 'expenses' } })}
                                style={styles.actionButton}
                                hitSlop={6}
                              >
                                <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={theme.primary} size={14} />
                              </Pressable>
                              {isWorkspaceOwner ? <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Delete ${CATEGORY_LABELS[expense.category]} expense`}
                                onPress={() => confirmDelete(expense)}
                                style={styles.actionButton}
                                hitSlop={6}
                              >
                                <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={theme.danger} size={14} />
                              </Pressable> : null}
                            </View>
                          </View>
                        </View>
                      ))}
                    </View>
                  </View>
                ))
              )}
            </>
          ) : null}
        </>
      )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) {
  return StyleSheet.create({
    screen: { flex: 1 },
    content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 40, gap: 17 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 2 },
    headerCopy: { flex: 1, gap: 4 },
    eyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },
    title: { fontSize: 29, fontWeight: '900', letterSpacing: -0.8 },
    subtitle: { fontSize: 12, lineHeight: 18 },
    headerIcon: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: -7 },
    sectionTitle: { fontSize: 15, fontWeight: '900' },
    sectionHint: { fontSize: 10, fontWeight: '700' },
    tripPanel: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingTop: 14, overflow: 'hidden' },
    tripPanelTop: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingBottom: 13 },
    routeIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    routeCopy: { flex: 1, gap: 4 },
    routeLabel: { fontSize: 8, fontWeight: '900', letterSpacing: 1.1 },
    tripNumberBadge: { alignSelf: 'flex-start', backgroundColor: theme.subtle, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3 },
    tripNumberText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
    routeTitle: { fontSize: 14, lineHeight: 20, fontWeight: '900' },
    statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 20 },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statusText: { fontSize: 9, fontWeight: '800' },
    tripPanelBottom: { minHeight: 40, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    tripDate: { fontSize: 10, fontWeight: '600' },
    changeTripButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingLeft: 10 },
    changeTripText: { fontSize: 11, fontWeight: '900' },
    pickerPanel: { borderWidth: 1, borderRadius: 16, padding: 13, gap: 12 },
    pickerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    tripSearchInput: { minHeight: 44, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, fontSize: 12 },
    tripFilters: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
    tripFilter: { minHeight: 31, justifyContent: 'center', borderWidth: 1, borderRadius: 18, paddingHorizontal: 12 },
    tripFilterText: { fontSize: 10, fontWeight: '800' },
    tripPicker: { gap: 7 },
    tripChoice: { minHeight: 58, justifyContent: 'center', borderRadius: 11, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9, gap: 4 },
    tripChoiceTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    tripChoiceHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    tripChoiceNumber: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
    tripChoiceTitle: { flex: 1, fontSize: 12, fontWeight: '900' },
    tripChoiceMeta: { fontSize: 10 },
    noTripsFound: { fontSize: 11, paddingVertical: 12, textAlign: 'center' },
    summaryCard: { borderRadius: 18, padding: 17, gap: 9 },
    summaryTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    summaryLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
    summaryBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.14)' },
    summaryBadgeText: { fontSize: 9, fontWeight: '800' },
    summaryValue: { fontSize: 29, fontWeight: '900', letterSpacing: -0.7 },
    summaryFooter: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 1 },
    summaryCount: { fontSize: 10, fontWeight: '700' },
    summaryDivider: { width: 3, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.65)' },
    addButton: { minHeight: 72, borderRadius: 15, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 11 },
    addIcon: { width: 39, height: 39, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    addCopy: { flex: 1, gap: 4 },
    addTitle: { fontSize: 13, fontWeight: '900' },
    addSubtitle: { fontSize: 10, lineHeight: 15 },
    historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 1 },
    historySubtitle: { fontSize: 10, marginTop: 3 },
    categoryFilters: { gap: 7, paddingVertical: 1 },
    categoryFilter: { minHeight: 34, justifyContent: 'center', borderWidth: 1, borderRadius: 18, paddingHorizontal: 12 },
    categoryFilterText: { fontSize: 10, fontWeight: '800' },
    clearCategoryButton: { paddingHorizontal: 12, paddingVertical: 7 },
    dayGroup: { gap: 8 },
    dayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
    dayTitle: { fontSize: 12, fontWeight: '900' },
    dayTotal: { fontSize: 10, fontWeight: '800' },
    dayCard: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12 },
    expenseItem: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
    expenseIcon: { width: 37, height: 37, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    expenseDetails: { flex: 1, gap: 4 },
    expenseCategory: { fontSize: 12, fontWeight: '900' },
    expenseMeta: { fontSize: 10, lineHeight: 14 },
    expenseRight: { alignItems: 'flex-end', gap: 7 },
    expenseAmount: { fontSize: 12, fontWeight: '900' },
    expenseActions: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    actionButton: { minWidth: 20, minHeight: 20, alignItems: 'center', justifyContent: 'center' },
    emptyHistory: { borderWidth: 1, borderRadius: 15, padding: 22, alignItems: 'center', gap: 9 },
    emptyIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    emptyHistoryTitle: { fontSize: 14, fontWeight: '900' },
    emptyCard: { borderWidth: 1, borderRadius: 16, padding: 22, alignItems: 'center', gap: 10 },
    cardTitle: { fontSize: 15, fontWeight: '900' },
    cardDescription: { fontSize: 11, lineHeight: 17, textAlign: 'center' },
    stateCard: { borderWidth: 1, borderRadius: 16, padding: 22, alignItems: 'center', gap: 9 },
    stateText: { fontSize: 12 },
    errorText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  });
}
