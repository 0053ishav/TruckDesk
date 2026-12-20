import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import {
  ActivityIndicator,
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { parseMoneyToMinorUnits, getCurrencyMinorUnitDigits } from '@truck-desk/domain';
import { SymbolView } from 'expo-symbols';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';

import { DateField } from '@/components/DateField';
import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';
import { useAppTheme } from '@/lib/theme';
import {
  createTripExpense,
  formatTripNumber,
  listTripExpenses,
  listTrips,
  updateTripExpense,
  type TripExpenseCategory,
  type TripExpenseInput,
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
const CATEGORIES = Object.keys(CATEGORY_LABELS) as TripExpenseCategory[];
const CATEGORY_ICONS = {
  diesel: { ios: 'fuelpump.fill', android: 'local_gas_station', web: 'local_gas_station' },
  toll: { ios: 'road.lanes', android: 'toll', web: 'toll' },
  driver_allowance: { ios: 'person.fill', android: 'person', web: 'person' },
  food: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  loading_unloading: { ios: 'shippingbox.fill', android: 'inventory_2', web: 'inventory_2' },
  repair_maintenance: { ios: 'wrench.and.screwdriver.fill', android: 'build', web: 'build' },
  other: { ios: 'ellipsis.circle.fill', android: 'more_horiz', web: 'more_horiz' },
} as const satisfies Record<TripExpenseCategory, { ios: string; android: string; web: string }>;

function localDateString(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function ExpenseFormScreen() {
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ tripId?: string; expenseId?: string; returnTo?: 'expenses' | 'trip-details'; returnTripId?: string }>();
  const returnHref = params.returnTo === 'trip-details' && params.returnTripId
    ? `/trip-details?tripId=${encodeURIComponent(params.returnTripId)}`
    : '/(tabs)/expenses';
  const navigateToOrigin = () => router.replace(returnHref as Href);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [tripId, setTripId] = useState(params.tripId ?? '');
  const [tripSearch, setTripSearch] = useState('');
  const [tripStatusFilter, setTripStatusFilter] = useState<'all' | 'in_progress' | 'completed'>('all');
  const [showTripPicker, setShowTripPicker] = useState(!params.tripId && params.returnTo !== 'trip-details');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<TripExpenseCategory>('diesel');
  const [expenseDate, setExpenseDate] = useState(localDateString());
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const hasLoadedRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const refresh = useCallback(async () => {
    const tripRecords = await listTrips(database);
    const expenseRecords = params.expenseId ? await listTripExpenses(database) : [];
    setTrips(tripRecords);
    setTripId((current) => current && tripRecords.some((trip) => trip.id === current)
      ? current
      : params.tripId && tripRecords.some((trip) => trip.id === params.tripId)
        ? params.tripId
        : '');
    const editing = params.expenseId
      ? expenseRecords.find((expense) => expense.id === params.expenseId)
      : undefined;
    if (editing) {
      const trip = tripRecords.find((item) => item.id === editing.tripId);
      const digits = getCurrencyMinorUnitDigits(trip?.currencyCode ?? 'INR');
      setTripId(editing.tripId);
      setShowTripPicker(false);
      setAmount((editing.amountPaise / (10 ** digits)).toFixed(digits));
      setCategory(editing.category);
      setExpenseDate(editing.expenseDate.slice(0, 10));
      setNote(editing.note ?? '');
    }
  }, [database, params.expenseId, params.tripId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!params.expenseId) {
      setTripId(params.tripId ?? '');
      setTripSearch('');
      setTripStatusFilter('all');
      setAmount('');
      setCategory('diesel');
      setExpenseDate(localDateString());
      setNote('');
    }
    setLoadError('');
    if (!hasLoadedRef.current) setLoading(true);
    refresh()
      .then(() => { if (active) setLoadError(''); })
      .catch(() => {
        if (active) setLoadError('We couldn’t load the expense details. Please try again.');
      })
      .finally(() => {
        if (active) {
          hasLoadedRef.current = true;
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [refresh, params.expenseId, params.tripId]));

  const selectedTrip = trips.find((trip) => trip.id === tripId) ?? null;
  const filteredTrips = trips.filter((trip) => {
    const query = tripSearch.trim().toLocaleLowerCase();
    const matchesSearch = !query || `${trip.origin} ${trip.destination}`.toLocaleLowerCase().includes(query);
    const matchesStatus = tripStatusFilter === 'all' || trip.status === tripStatusFilter;
    return matchesSearch && matchesStatus;
  });
  async function handleSave() {
    if (!selectedTrip) {
      showAlert({ title: 'Select a trip', message: 'Choose the trip this expense belongs to.' });
      return;
    }
    const amountPaise = parseMoneyToMinorUnits(amount, selectedTrip.currencyCode);
    if (amountPaise === null || amountPaise <= 0) {
      showAlert({ title: 'Check expense amount', message: 'Enter an amount greater than zero, using the selected currency precision.' });
      return;
    }
    const input: TripExpenseInput = { amountPaise, category, expenseDate, note };
    setSaving(true);
    try {
      if (params.expenseId) await updateTripExpense(database, params.expenseId, input);
      else await createTripExpense(database, selectedTrip.id, input);
      navigateToOrigin();
    } catch {
      showAlert({ title: 'Could not save expense', message: 'We couldn’t save this expense. Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: theme.page }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
          <ScreenHeader backHref={returnHref as Href} backBehavior="replace" backLabel={params.returnTo === 'trip-details' ? 'Trip details' : 'Expenses'} eyebrow={params.expenseId ? 'UPDATE RECORD' : 'TRIP OPERATIONS'} title={params.expenseId ? 'Edit expense' : 'Add trip expense'} />

          <View style={[styles.introCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <View style={[styles.introIcon, { backgroundColor: theme.subtle }]}><SymbolView name={{ ios: 'receipt', android: 'receipt_long', web: 'receipt' }} tintColor={theme.primary} size={22} /></View>
            <View style={styles.introCopy}>
              <Text style={[styles.introTitle, { color: theme.text }]}>Record a trip cost</Text>
              <Text style={[styles.introDescription, { color: theme.muted }]}>Keep every operating expense attached to the journey it belongs to.</Text>
            </View>
          </View>

          {loading ? (
            <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1 }]}><ActivityIndicator color={theme.primary} /><Text style={[styles.stateText, { color: theme.muted }]}>Loading trip details…</Text></View>
          ) : loadError ? (
            <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1 }]}><Text style={[styles.errorText, { color: theme.danger }]}>{loadError}</Text></View>
          ) : trips.length === 0 ? (
            <View style={styles.stateCard}>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No trips available</Text>
              <Text style={[styles.stateText, { color: theme.muted }]}>Create a trip before adding an expense.</Text>
              <Pressable onPress={navigateToOrigin} style={[styles.secondaryAction, { backgroundColor: theme.subtle }]}><Text style={[styles.secondaryActionText, { color: theme.primary }]}>Go back</Text></Pressable>
            </View>
          ) : (
            <View style={[styles.formCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Expense details</Text>
              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: theme.muted }]}>ATTACH TO TRIP</Text>
                {params.returnTo === 'trip-details' && selectedTrip ? (
                  <View style={[styles.tripChoice, { backgroundColor: theme.subtle, borderColor: theme.primary }]}>
                    <View style={styles.tripChoiceHeading}>
                      <Text style={[styles.tripChoiceNumber, { color: theme.primary }]}>TRIP {formatTripNumber(selectedTrip.sequenceNumber)}</Text>
                      <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={theme.primary} size={17} />
                    </View>
                    <Text style={[styles.tripChoiceTitle, { color: theme.primary }]}>{selectedTrip.origin} → {selectedTrip.destination}</Text>
                    <Text style={[styles.tripChoiceMeta, { color: theme.muted }]}>{selectedTrip.tripDate.slice(0, 10)} · {selectedTrip.status === 'in_progress' ? 'In progress' : 'Completed'}</Text>
                  </View>
                ) : selectedTrip && !showTripPicker ? (
                  <View style={[styles.tripContext, { backgroundColor: theme.subtle, borderColor: theme.line, borderWidth: 1 }]}>
                    <View style={styles.tripChoiceHeading}>
                      <Text style={[styles.tripContextLabel, { color: theme.muted }]}>SELECTED TRIP · {formatTripNumber(selectedTrip.sequenceNumber)}</Text>
                      <Pressable accessibilityRole="button" onPress={() => setShowTripPicker(true)} hitSlop={8}>
                        <Text style={[styles.changeTripText, { color: theme.primary }]}>Change</Text>
                      </Pressable>
                    </View>
                    <Text style={[styles.tripContextValue, { color: theme.text }]}>{selectedTrip.origin} → {selectedTrip.destination}</Text>
                    <Text style={[styles.tripContextMeta, { color: theme.muted }]}>{selectedTrip.tripDate.slice(0, 10)} · {selectedTrip.status === 'in_progress' ? 'In progress' : 'Completed'}</Text>
                  </View>
                ) : (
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
                      <Text style={[styles.tripChoiceMeta, { color: theme.muted }]}>{filteredTrips.length} shown</Text>
                    </View>
                    <View style={styles.tripChoices}>
                      {filteredTrips.map((trip) => (
                        <Pressable key={trip.id} accessibilityRole="button" accessibilityState={{ selected: tripId === trip.id }}
                          onPress={() => { setTripId(trip.id); setShowTripPicker(false); }}
                          style={[styles.tripChoice, { backgroundColor: tripId === trip.id ? theme.subtle : theme.input, borderColor: tripId === trip.id ? theme.primary : theme.line }]}>
                          <View style={styles.tripChoiceHeading}>
                            <Text style={[styles.tripChoiceNumber, { color: tripId === trip.id ? theme.primary : theme.muted }]}>TRIP {formatTripNumber(trip.sequenceNumber)}</Text>
                            {tripId === trip.id ? <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={theme.primary} size={17} /> : null}
                          </View>
                          <Text style={[styles.tripChoiceTitle, { color: tripId === trip.id ? theme.primary : theme.text }]} numberOfLines={1}>{trip.origin} → {trip.destination}</Text>
                          <Text style={[styles.tripChoiceMeta, { color: theme.muted }]}>{trip.tripDate.slice(0, 10)} · {trip.status === 'in_progress' ? 'In progress' : 'Completed'}</Text>
                        </Pressable>
                      ))}
                      {filteredTrips.length === 0 ? <Text style={[styles.noTripsFound, { color: theme.muted }]}>No trips match your search or filter.</Text> : null}
                    </View>
                  </>
                )}
              </View>
              <View style={styles.amountSection}>
                <Text style={[styles.fieldLabel, { color: theme.muted }]}>HOW MUCH DID YOU SPEND?</Text>
                <View style={[styles.amountCard, { backgroundColor: theme.input, borderColor: theme.line }]}>
                  <Text style={[styles.currencyPrefix, { color: theme.muted }]}>{selectedTrip?.currencyCode ?? 'INR'}</Text>
                  <TextInput accessibilityLabel={`Expense amount in ${selectedTrip?.currencyCode ?? 'INR'}`}
                    editable={Boolean(selectedTrip)}
                    value={amount} onChangeText={setAmount}
                    placeholder={!selectedTrip ? 'Select a trip first' : selectedTrip.currencyCode === 'JPY' ? '0' : selectedTrip.currencyCode === 'BHD' || selectedTrip.currencyCode === 'KWD' ? '0.000' : '0.00'}
                    placeholderTextColor={theme.faint} keyboardType="decimal-pad" returnKeyType="done"
                    style={[styles.amountInput, { color: theme.heading }]} />
                </View>
                <Text style={[styles.amountHint, { color: theme.faint }]}>Enter the amount from your bill or receipt.</Text>
              </View>

              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: theme.muted }]}>EXPENSE CATEGORY</Text>
                <View style={styles.categoryChoices}>
                  {CATEGORIES.map((item) => {
                    const selected = category === item;
                    return (
                      <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected }}
                        onPress={() => setCategory(item)}
                        style={[styles.categoryChoice, { backgroundColor: selected ? theme.subtle : theme.input, borderColor: selected ? theme.primary : theme.line }]}>
                        <View style={[styles.categoryIcon, { backgroundColor: selected ? theme.primary : theme.subtle }]}>
                          <SymbolView name={CATEGORY_ICONS[item]} tintColor={selected ? theme.primaryText : theme.muted} size={17} />
                        </View>
                        <Text style={[styles.categoryChoiceText, { color: selected ? theme.primary : theme.text }]}>{CATEGORY_LABELS[item]}</Text>
                        {selected ? <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={theme.primary} size={16} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>



              <DateField label="EXPENSE DATE" value={expenseDate} onChange={setExpenseDate} />

              <View style={styles.field}>
                <Text style={styles.fieldLabel}>NOTE · OPTIONAL</Text>
                <TextInput accessibilityLabel="Optional expense note" value={note} onChangeText={setNote}
                  placeholder="Station, receipt reference, or details" placeholderTextColor={theme.faint}
                  returnKeyType="done" maxLength={300} multiline textAlignVertical="top"
                  style={[styles.noteInput, { backgroundColor: theme.input, borderColor: theme.line, color: theme.text }]} />
              </View>

              <View style={[styles.tripContext, { backgroundColor: theme.subtle, borderColor: theme.line }]}>
                <Text style={[styles.tripContextLabel, { color: theme.faint }]}>SAVING AGAINST</Text>
                {selectedTrip ? <Text style={[styles.tripContextNumber, { color: theme.primary }]}>TRIP {formatTripNumber(selectedTrip.sequenceNumber)}</Text> : null}
                <Text style={[styles.tripContextValue, { color: theme.text }]}>{selectedTrip ? `${selectedTrip.origin} → ${selectedTrip.destination}` : 'Select a trip above'}</Text>
                <Text style={[styles.tripContextMeta, { color: theme.muted }]}>{selectedTrip ? `Currency: ${selectedTrip.currencyCode}` : 'Trip required'}</Text>
              </View>

              <Pressable accessibilityRole="button" disabled={saving || !selectedTrip} onPress={() => void handleSave()}
                style={[styles.saveButton, (saving || !selectedTrip) && styles.disabledButton]}>
                <Text style={styles.saveButtonText}>{saving ? 'Saving…' : params.expenseId ? 'Save changes' : 'Save expense'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={saving} onPress={navigateToOrigin} style={styles.cancelButton}>
                <Text style={[styles.cancelButtonText, { color: theme.muted }]}>Cancel</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) { return StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 32, gap: 16 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  backButton: { width: 42, height: 42, borderRadius: 13, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
  topText: { flex: 1, gap: 3 },
  eyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  title: { fontSize: 25, fontWeight: '900', letterSpacing: -0.6 },
  introCard: { borderWidth: 1, borderRadius: 16, padding: 15, flexDirection: 'row', alignItems: 'center', gap: 12 },
  introIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
  introCopy: { flex: 1, gap: 4 },
  introTitle: { fontSize: 13, fontWeight: '900' },
  introDescription: { fontSize: 11, lineHeight: 16 },
  formCard: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 17 },
  sectionTitle: { fontSize: 16, fontWeight: '900' },
  field: { gap: 8 },
  fieldLabel: { color: theme.muted, fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  tripSearchInput: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, fontSize: 12 },
  tripFilters: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  tripFilter: { minHeight: 32, justifyContent: 'center', borderWidth: 1, borderRadius: 18, paddingHorizontal: 12 },
  tripFilterText: { fontSize: 10, fontWeight: '800' },
  noTripsFound: { fontSize: 11, paddingVertical: 10, textAlign: 'center' },
  tripChoices: { gap: 8 },
  tripChoice: { borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 4, backgroundColor: theme.surface },
  tripChoiceSelected: { borderColor: theme.primary, backgroundColor: theme.subtle },
  tripChoiceHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tripChoiceNumber: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  tripChoiceTitle: { color: theme.text, fontSize: 12, fontWeight: '800' },
  tripChoiceMeta: { color: theme.muted, fontSize: 10 },
  tripChoiceTextSelected: { color: theme.primary },
  amountSection: { gap: 8 },
  amountCard: { minHeight: 82, borderWidth: 1, borderRadius: 15, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 10 },
  currencyPrefix: { fontSize: 12, fontWeight: '900' },
  amountInput: { flex: 1, minHeight: 68, paddingVertical: 8, fontSize: 30, fontWeight: '900' },
  amountHint: { fontSize: 10 },
  noteInput: { minHeight: 76, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 12, lineHeight: 18 },
  categoryChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryChoice: { width: '48%', minHeight: 62, flexGrow: 1, borderRadius: 13, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 7 },
  categoryIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  categoryChoiceText: { flex: 1, fontSize: 10, fontWeight: '800' },
  tripContext: { borderRadius: 12, backgroundColor: theme.subtle, padding: 13, gap: 4 },
  changeTripText: { fontSize: 10, fontWeight: '900' },
  tripContextLabel: { color: theme.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  tripContextNumber: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  tripContextValue: { color: theme.text, fontSize: 12, fontWeight: '900' },
  tripContextMeta: { color: theme.muted, fontSize: 10 },
  saveButton: { minHeight: 50, borderRadius: 12, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' },
  saveButtonText: { color: theme.primaryText, fontSize: 13, fontWeight: '900' },
  cancelButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  cancelButtonText: { color: theme.muted, fontSize: 12, fontWeight: '800' },
  disabledButton: { opacity: 0.55 },
  stateCard: { borderRadius: 16, backgroundColor: theme.surface, padding: 22, alignItems: 'center', gap: 10 },
  stateText: { fontSize: 12, textAlign: 'center' },
  emptyTitle: { fontSize: 15, fontWeight: '900' },
  errorText: { color: theme.danger, fontSize: 12, textAlign: 'center' },
  secondaryAction: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.subtle },
  secondaryActionText: { color: theme.primary, fontSize: 12, fontWeight: '900' },
});
}
