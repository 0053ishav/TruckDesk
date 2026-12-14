import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { formatMoney as formatCurrency } from '@truck-desk/domain';

import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';
import { useAppTheme } from '@/lib/theme';
import {
  deleteTripExpense,
  listTripExpenses,
  listTrips,
  type TripExpenseCategory,
  type TripExpenseRecord,
  type TripRecord,
} from '@/lib/database';

const CATEGORY_LABELS: Record<TripExpenseCategory, string> = {
  diesel: 'Diesel',
  toll: 'Toll',
  driver_allowance: 'Driver allowance',
  food: 'Food',
  loading_unloading: 'Loading / unloading',
  repair_maintenance: 'Repair / maintenance',
  other: 'Other',
};

function formatMoney(amount: number, currency: import('@truck-desk/domain').CurrencyCode): string {
  return formatCurrency(amount, currency);
}
function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ExpensesScreen() {
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [expenses, setExpenses] = useState<TripExpenseRecord[]>([]);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [tripSearch, setTripSearch] = useState('');
  const [tripStatusFilter, setTripStatusFilter] = useState<'all' | 'in_progress' | 'completed'>('all');
  const [showTripPicker, setShowTripPicker] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const refresh = useCallback(async () => {
    const [tripRecords, expenseRecords] = await Promise.all([listTrips(database), listTripExpenses(database)]);
    setTrips(tripRecords);
    setExpenses(expenseRecords);
    setSelectedTripId((current) => current && tripRecords.some((trip) => trip.id === current) ? current : tripRecords[0]?.id ?? '');
  }, [database]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    refresh()
      .then(() => { if (active) setLoadError(''); })
      .catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : 'Could not load trip expenses.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]));

  const selectedTrip = trips.find((trip) => trip.id === selectedTripId) ?? null;
  const filteredTrips = trips.filter((trip) => {
    const query = tripSearch.trim().toLocaleLowerCase();
    const matchesSearch = !query || `${trip.origin} ${trip.destination}`.toLocaleLowerCase().includes(query);
    const matchesStatus = tripStatusFilter === 'all' || trip.status === tripStatusFilter;
    return matchesSearch && matchesStatus;
  });
  const visibleExpenses = expenses.filter((expense) => expense.tripId === selectedTripId);
  const totalExpenses = visibleExpenses.reduce((total, expense) => total + expense.amountPaise, 0);

  function confirmDelete(expense: TripExpenseRecord) {
    showAlert({
      title: 'Delete this expense?',
      message: `${CATEGORY_LABELS[expense.category]} · ${formatMoney(expense.amountPaise, selectedTrip?.currencyCode ?? 'INR')} will be permanently deleted from this trip.`,
      actions: [
        { label: 'Keep expense', style: 'cancel' },
        {
          label: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteTripExpense(database, expense.id).then(refresh).catch((error: unknown) => showAlert({
              title: 'Could not delete expense',
              message: error instanceof Error ? error.message : 'Please try again.',
            }));
          },
        },
      ],
    });
  }

  return (
    <ScrollView style={[styles.screen, { backgroundColor: theme.page }]} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={[styles.eyebrow, { color: theme.primary }]}>MONEY MANAGEMENT</Text>
          <Text style={[styles.title, { color: theme.heading }]}>Trip expenses</Text>
          <Text style={[styles.subtitle, { color: theme.muted }]}>Track the operating cost behind every journey.</Text>
        </View>
        <View style={[styles.headerIcon, { backgroundColor: theme.subtle }]}><SymbolView name={{ ios: 'receipt.fill', android: 'receipt_long', web: 'receipt' }} tintColor={theme.primary} size={23} /></View>
      </View>

      <View style={styles.categoryWrap}>
        {Object.values(CATEGORY_LABELS).map((label) => (
          <View key={label} style={[styles.category, { backgroundColor: theme.subtle }]}><Text style={[styles.categoryText, { color: theme.muted }]}>{label}</Text></View>
        ))}
      </View>

      {loading ? (
        <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1 }]}><ActivityIndicator color={theme.primary} /><Text style={[styles.stateText, { color: theme.muted }]}>Loading trips and expenses…</Text></View>
      ) : loadError ? (
        <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1 }]}><Text style={[styles.errorText, { color: theme.danger }]}>{loadError}</Text></View>
      ) : trips.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.subtle }]}><SymbolView name={{ ios: 'truck.box', android: 'local_shipping', web: 'local_shipping' }} tintColor={theme.primary} size={24} /></View>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Start with a trip</Text>
          <Text style={[styles.cardDescription, { color: theme.muted }]}>Trip expenses must be linked to a trip. Create your first trip before recording fuel, tolls or other costs.</Text>
        </View>
      ) : (
        <>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Choose a trip</Text>
            <Text style={[styles.sectionHint, { color: theme.muted }]}>{trips.length} trip{trips.length === 1 ? '' : 's'}</Text>
          </View>
          {!showTripPicker && selectedTrip ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Selected trip: ${selectedTrip.origin} to ${selectedTrip.destination}. Change trip.`}
                onPress={() => setShowTripPicker(true)}
                style={[styles.tripChoice, { backgroundColor: theme.subtle, borderColor: theme.primary }]}
              >
                <View style={styles.tripChoiceTop}>
                  <Text style={[styles.tripChoiceTitle, { color: theme.primary }]} numberOfLines={1}>{selectedTrip.origin} → {selectedTrip.destination}</Text>
                  <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={theme.primary} size={18} />
                </View>
                <Text style={[styles.tripChoiceMeta, { color: theme.muted }]}>{formatDate(selectedTrip.tripDate)} · {selectedTrip.status === 'in_progress' ? 'In progress' : 'Completed'}</Text>
              </Pressable>
              {trips.length > 1 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowTripPicker(true)}
                  style={[styles.loadMoreButton, { backgroundColor: theme.subtle, borderColor: theme.line }]}
                >
                  <Text style={[styles.loadMoreButtonText, { color: theme.primary }]}>Change trip · {trips.length} available</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
          {showTripPicker ? (
            <>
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
              <Pressable key={filter.value} accessibilityRole="button" accessibilityState={{ selected: tripStatusFilter === filter.value }}
                onPress={() => setTripStatusFilter(filter.value)}
                style={[styles.tripFilter, { backgroundColor: tripStatusFilter === filter.value ? theme.primary : theme.subtle, borderColor: tripStatusFilter === filter.value ? theme.primary : theme.line }]}>
                <Text style={[styles.tripFilterText, { color: tripStatusFilter === filter.value ? theme.primaryText : theme.muted }]}>{filter.label}</Text>
              </Pressable>
            ))}
            <Text style={[styles.sectionHint, { color: theme.muted }]}>{filteredTrips.length} shown</Text>
          </View>
          <View style={styles.tripPicker}>
            {filteredTrips.map((trip) => (
              <Pressable key={trip.id} accessibilityRole="button" accessibilityState={{ selected: selectedTripId === trip.id }}
                onPress={() => { setSelectedTripId(trip.id); setShowTripPicker(false); setTripSearch(''); setTripStatusFilter('all'); }}
                style={[styles.tripChoice, { backgroundColor: selectedTripId === trip.id ? theme.subtle : theme.surface, borderColor: selectedTripId === trip.id ? theme.primary : theme.line }]}>
                <View style={styles.tripChoiceTop}>
                  <Text style={[styles.tripChoiceTitle, { color: selectedTripId === trip.id ? theme.primary : theme.text }]} numberOfLines={1}>{trip.origin} → {trip.destination}</Text>
                  {selectedTripId === trip.id ? <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={theme.primary} size={18} /> : null}
                </View>
                <Text style={[styles.tripChoiceMeta, { color: theme.muted }]}>{formatDate(trip.tripDate)} · {trip.status === 'in_progress' ? 'In progress' : 'Completed'}</Text>
              </Pressable>
            ))}
            {filteredTrips.length === 0 ? <Text style={[styles.noTripsFound, { color: theme.muted }]}>No trips match your search or filter.</Text> : null}
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => { setShowTripPicker(false); setTripSearch(''); setTripStatusFilter('all'); }}
                style={[styles.loadMoreButton, { backgroundColor: theme.subtle, borderColor: theme.line }]}
              >
                <Text style={[styles.loadMoreButtonText, { color: theme.primary }]}>Done choosing trip</Text>
              </Pressable>
            </>
          ) : null}

          {selectedTrip ? (
            <>
              <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                <View style={styles.summaryCopy}>
                  <Text style={[styles.summaryLabel, { color: theme.faint }]}>TOTAL TRIP EXPENSES</Text>
                  <Text style={[styles.summaryValue, { color: theme.heading }]} >{formatMoney(totalExpenses, selectedTrip.currencyCode)}</Text>
                  <Text style={[styles.summaryCount, { color: theme.muted }]} >{visibleExpenses.length} recorded expense{visibleExpenses.length === 1 ? '' : 's'}</Text>
                </View>
                <View style={[styles.summaryIcon, { backgroundColor: theme.subtle }]}><SymbolView name={{ ios: 'chart.bar.fill', android: 'bar_chart', web: 'bar_chart' }} tintColor={theme.primary} size={23} /></View>
              </View>

              <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/(tabs)/expense-form', params: { tripId: selectedTrip.id } })} style={[styles.addButton, { backgroundColor: theme.primary }]} >
                <View style={[styles.addIcon, { backgroundColor: theme.subtle }]}><SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor={theme.primary} size={20} /></View>
                <View style={styles.addCopy}>
                  <Text style={[styles.addTitle, { color: theme.primaryText }]}>Add trip expense</Text>
                  <Text style={[styles.addSubtitle, { color: theme.primaryText }]}>Diesel, toll, food, allowance and more</Text>
                </View>
                <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={theme.primaryText} size={18} />
              </Pressable>

              <View style={styles.historyHeader}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Expense history</Text>
                <Text style={[styles.sectionHint, { color: theme.muted }]}>{visibleExpenses.length} entries</Text>
              </View>
              {visibleExpenses.length === 0 ? (
                <View style={[styles.emptyHistory, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                  <SymbolView name={{ ios: 'receipt', android: 'receipt_long', web: 'receipt' }} tintColor={theme.faint} size={25} />
                  <Text style={[styles.emptyHistoryTitle, { color: theme.text }]}>No expenses yet</Text>
                  <Text style={[styles.cardDescription, { color: theme.muted }]}>Add the first cost for this trip. It will be included in the trip’s operating expense total.</Text>
                </View>
              ) : visibleExpenses.map((expense) => (
                <View key={expense.id} style={[styles.expenseCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                  <View style={styles.expenseTop}>
                    <View style={[styles.expenseIcon, { backgroundColor: theme.subtle }]}><SymbolView name={{ ios: 'receipt', android: 'receipt_long', web: 'receipt' }} tintColor={theme.primary} size={17} /></View>
                    <View style={styles.expenseDetails}>
                      <Text style={[styles.expenseCategory, { color: theme.text }]}>{CATEGORY_LABELS[expense.category]}</Text>
                      <Text style={[styles.expenseDate, { color: theme.muted }]}>{formatDate(expense.expenseDate)}{expense.note ? ` · ${expense.note}` : ''}</Text>
                    </View>
                    <Text style={[styles.expenseAmount, { color: theme.danger }]}>{formatMoney(expense.amountPaise, selectedTrip.currencyCode)}</Text>
                  </View>
                  <View style={[styles.expenseActions, { borderTopColor: theme.line }]} >
                    <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/(tabs)/expense-form', params: { tripId: selectedTrip.id, expenseId: expense.id } })} style={[styles.editButton, { backgroundColor: theme.subtle }]} >
                      <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={theme.primary} size={13} />
                      <Text style={[styles.editButtonText, { color: theme.primary }]}>Edit</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => confirmDelete(expense)} style={[styles.deleteButton, { backgroundColor: theme.subtle }]} >
                      <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={theme.danger} size={13} />
                      <Text style={[styles.deleteButtonText, { color: theme.danger }]}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) { return StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 36, gap: 15 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  headerCopy: { flex: 1, gap: 4 },
  eyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  title: { fontSize: 27, fontWeight: '900', letterSpacing: -0.6 },
  subtitle: { fontSize: 12, lineHeight: 18 },
  headerIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
  categoryWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  category: { backgroundColor: theme.subtle, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 },
  categoryText: { color: theme.muted, fontSize: 9, fontWeight: '800' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 3 },
  sectionTitle: { color: theme.text, fontSize: 15, fontWeight: '900' },
  sectionHint: { color: theme.muted, fontSize: 10, fontWeight: '700' },
  tripSearchInput: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, fontSize: 12 },
  tripFilters: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  tripFilter: { minHeight: 32, justifyContent: 'center', borderWidth: 1, borderRadius: 18, paddingHorizontal: 12 },
  tripFilterText: { fontSize: 10, fontWeight: '800' },
  noTripsFound: { fontSize: 11, paddingVertical: 12, textAlign: 'center' },
  tripPicker: { gap: 8 },
  tripChoice: { minHeight: 62, justifyContent: 'center', backgroundColor: theme.surface, borderRadius: 13, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 13, paddingVertical: 10, gap: 5 },
  tripChoiceSelected: { borderColor: theme.primary, backgroundColor: theme.subtle },
  tripChoiceTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tripChoiceTitle: { flex: 1, color: theme.text, fontSize: 12, fontWeight: '900' },
  tripChoiceTitleSelected: { color: theme.primary },
  tripChoiceMeta: { color: theme.muted, fontSize: 10 },
  tripChoiceMetaSelected: { color: theme.primary },
  summaryCard: { backgroundColor: theme.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summaryCopy: { flex: 1, gap: 4 },
  summaryLabel: { color: theme.faint, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  summaryValue: { color: theme.heading, fontSize: 24, fontWeight: '900', letterSpacing: -0.5 },
  summaryCount: { color: theme.muted, fontSize: 10, fontWeight: '700' },
  summaryIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
  addButton: { minHeight: 76, borderRadius: 16, backgroundColor: theme.primary, paddingHorizontal: 15, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', gap: 12 },
  addIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' },
  addCopy: { flex: 1, gap: 4 },
  addTitle: { color: theme.primaryText, fontSize: 13, fontWeight: '900' },
  addSubtitle: { color: theme.primaryText, fontSize: 10 },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  emptyHistory: { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line, borderRadius: 15, padding: 22, alignItems: 'center', gap: 9 },
  emptyHistoryTitle: { color: theme.text, fontSize: 14, fontWeight: '900' },
  emptyCard: { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line, borderRadius: 16, padding: 22, alignItems: 'center', gap: 10 },
  emptyIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: theme.text, fontSize: 15, fontWeight: '900' },
  cardDescription: { color: theme.muted, fontSize: 11, lineHeight: 17, textAlign: 'center' },
  stateCard: { backgroundColor: theme.surface, borderRadius: 16, padding: 22, alignItems: 'center', gap: 9 },
  stateText: { fontSize: 12 },
  errorText: { color: theme.danger, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  expenseCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 11 },
  expenseTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  expenseIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
  expenseDetails: { flex: 1, gap: 4 },
  expenseCategory: { color: theme.text, fontSize: 12, fontWeight: '900' },
  expenseDate: { color: theme.muted, fontSize: 10, lineHeight: 15 },
  expenseAmount: { color: theme.danger, fontSize: 13, fontWeight: '900' },
  expenseActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 9 },
  editButton: { minHeight: 38, paddingHorizontal: 12, borderRadius: 9, backgroundColor: theme.subtle, flexDirection: 'row', alignItems: 'center', gap: 6 },
  editButtonText: { color: theme.primary, fontSize: 10, fontWeight: '900' },
  deleteButton: { minHeight: 38, paddingHorizontal: 12, borderRadius: 9, backgroundColor: theme.subtle, flexDirection: 'row', alignItems: 'center', gap: 6 },
  deleteButtonText: { color: theme.danger, fontSize: 10, fontWeight: '900' },
});
}
