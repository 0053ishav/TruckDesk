import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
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
import { formatMoney as formatCurrency, parseMoneyToMinorUnits, getCurrencyMinorUnitDigits } from '@truck-desk/domain';

import { DateField } from '@/components/DateField';

import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';
import { useAppTheme } from '@/lib/theme';

import {
  createTripExpense,
  deleteTripExpense,
  listTripExpenses,
  listTrips,
  updateTripExpense,
  type TripExpenseCategory,
  type TripExpenseInput,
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

const CATEGORIES = Object.keys(CATEGORY_LABELS) as TripExpenseCategory[];

function localDateString(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatMoney(amountMinorUnits: number, currency: import('@truck-desk/domain').CurrencyCode): string {
  return formatCurrency(amountMinorUnits, currency);
}


function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ExpensesScreen() {
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const theme = useAppTheme();
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [expenses, setExpenses] = useState<TripExpenseRecord[]>([]);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formVisible, setFormVisible] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<TripExpenseCategory>('diesel');
  const [expenseDate, setExpenseDate] = useState(localDateString());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    const [tripRecords, expenseRecords] = await Promise.all([
      listTrips(database),
      listTripExpenses(database),
    ]);
    setTrips(tripRecords);
    setExpenses(expenseRecords);
    setSelectedTripId((current) =>
      current && tripRecords.some((trip) => trip.id === current)
        ? current
        : tripRecords[0]?.id ?? '',
    );
  }, [database]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      refresh()
        .then(() => {
          if (active) setLoadError('');
        })
        .catch((error: unknown) => {
          if (active) setLoadError(error instanceof Error ? error.message : 'Could not load trip expenses.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [refresh]),
  );

  function resetForm() {
    setFormVisible(false);
    setEditingExpenseId(null);
    setAmount('');
    setCategory('diesel');
    setExpenseDate(localDateString());
    setNote('');
  }

  function startEdit(expense: TripExpenseRecord) {
    setEditingExpenseId(expense.id);
    setAmount((expense.amountPaise / (10 ** getCurrencyMinorUnitDigits(selectedTrip?.currencyCode ?? 'INR'))).toFixed(getCurrencyMinorUnitDigits(selectedTrip?.currencyCode ?? 'INR')));
    setCategory(expense.category);
    setExpenseDate(expense.expenseDate.slice(0, 10));
    setNote(expense.note ?? '');
    setFormVisible(true);
  }

  async function handleSave() {
    if (!selectedTripId) return;
    const currency = selectedTrip?.currencyCode ?? 'INR';
    const amountPaise = parseMoneyToMinorUnits(amount, currency);
    if (amountPaise === null || amountPaise <= 0) {
      showAlert({ title: 'Check expense amount', message: 'Enter an amount greater than zero, using the selected currency precision.' });
      return;
    }
    const input: TripExpenseInput = { amountPaise, category, expenseDate, note };
    setSaving(true);
    try {
      if (editingExpenseId) {
        await updateTripExpense(database, editingExpenseId, input);
      } else {
        await createTripExpense(database, selectedTripId, input);
      }
      await refresh();
      resetForm();
      showAlert({ title: 'Expense saved', message: 'The trip expense has been recorded.' });
    } catch (error) {
      showAlert({ title: 'Could not save expense', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSaving(false);
    }
  }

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
            void deleteTripExpense(database, expense.id)
              .then(refresh)
              .catch((error: unknown) => showAlert({
                title: 'Could not delete expense',
                message: error instanceof Error ? error.message : 'Please try again.',
              }));
          },
        },
      ],
    });
  }

  const selectedTrip = trips.find((trip) => trip.id === selectedTripId) ?? null;
  const visibleExpenses = expenses.filter((expense) => expense.tripId === selectedTripId);
  const totalExpensesPaise = visibleExpenses.reduce((total, expense) => total + expense.amountPaise, 0);

  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: theme.page }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Text style={styles.eyebrow}>MONEY MANAGEMENT</Text>
      <Text style={[styles.title, { color: theme.heading }]}>Trip expenses</Text>
      <Text style={[styles.subtitle, { color: theme.muted }]}>Record and review operating costs against the trip they belong to.</Text>

      <View style={styles.categoryWrap}>
        {CATEGORIES.map((item) => (
          <View key={item} style={styles.category}><Text style={styles.categoryText}>{CATEGORY_LABELS[item]}</Text></View>
        ))}
      </View>

      {loading ? (
        <View style={styles.stateCard}><ActivityIndicator color="#315F91" /><Text style={styles.stateText}>Loading trips and expenses…</Text></View>
      ) : loadError ? (
        <View style={styles.stateCard}><Text style={styles.errorText}>{loadError}</Text></View>
      ) : trips.length === 0 ? (
        <View style={styles.stateCard}>
          <Text style={styles.icon}>🧾</Text>
          <Text style={styles.cardTitle}>Create a trip first</Text>
          <Text style={styles.cardDescription}>Trip expenses must be attached to a trip. Create one in the Trips tab before recording costs.</Text>
        </View>
      ) : (
        <>
          <Text style={styles.sectionTitle}>SELECT A TRIP</Text>
          <View style={styles.tripPicker}>
            {trips.map((trip) => (
              <Pressable
                key={trip.id}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedTripId === trip.id }}
                onPress={() => {
                  setSelectedTripId(trip.id);
                  resetForm();
                }}
                style={[styles.tripChoice, selectedTripId === trip.id && styles.tripChoiceSelected]}
              >
                <Text style={[styles.tripChoiceTitle, selectedTripId === trip.id && styles.tripChoiceTitleSelected]}>
                  {trip.origin} → {trip.destination}
                </Text>
                <Text style={[styles.tripChoiceMeta, selectedTripId === trip.id && styles.tripChoiceMetaSelected]}>
                  {formatDate(trip.tripDate)} · {trip.status === 'in_progress' ? 'In progress' : 'Completed'}
                </Text>
              </Pressable>
            ))}
          </View>

          {selectedTrip ? (
            <>
              <View style={styles.summaryCard}>
                <View>
                  <Text style={styles.summaryLabel}>TOTAL EXPENSES</Text>
                  <Text style={styles.summaryValue}>{formatMoney(totalExpensesPaise, selectedTrip?.currencyCode ?? 'INR')}</Text>
                </View>
                <Text style={styles.summaryCount}>{visibleExpenses.length} record{visibleExpenses.length === 1 ? '' : 's'}</Text>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (formVisible) resetForm();
                  else {
                    setEditingExpenseId(null);
                    setAmount('');
                    setCategory('diesel');
                    setExpenseDate(localDateString());
                    setNote('');
                    setFormVisible(true);
                  }
                }}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>{formVisible ? 'Close form' : '+ Add trip expense'}</Text>
              </Pressable>

              {formVisible ? (
                <View style={[styles.formCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                  <Text style={styles.formTitle}>{editingExpenseId ? 'Edit expense' : 'New trip expense'}</Text>
                  <Text style={[styles.fieldLabel, { color: theme.muted }]}>CATEGORY</Text>
                  <View style={styles.categoryChoices}>
                    {CATEGORIES.map((item) => (
                      <Pressable
                        key={item}
                        accessibilityRole="button"
                        accessibilityState={{ selected: category === item }}
                        onPress={() => setCategory(item)}
                        style={[styles.categoryChoice, category === item && styles.categoryChoiceSelected]}
                      >
                        <Text style={[styles.categoryChoiceText, category === item && styles.categoryChoiceTextSelected]}>{CATEGORY_LABELS[item]}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>AMOUNT ({selectedTrip?.currencyCode ?? 'INR'})</Text>
                  <TextInput
                    accessibilityLabel={`Expense amount in ${selectedTrip?.currencyCode ?? "INR"}`}
                    value={amount}
                    onChangeText={setAmount}
                    placeholder={selectedTrip?.currencyCode === "JPY" ? "e.g. 2500" : selectedTrip?.currencyCode === "BHD" || selectedTrip?.currencyCode === "KWD" ? "e.g. 2500.125" : "e.g. 2500.00"}
                    keyboardType="decimal-pad"
                    style={[styles.input, { backgroundColor: theme.input, borderColor: theme.line, color: theme.text }]}
                  />
                  <DateField label="EXPENSE DATE" value={expenseDate} onChange={setExpenseDate} />
                  <Text style={styles.fieldLabel}>NOTE · OPTIONAL</Text>
                  <TextInput accessibilityLabel="Optional expense note" value={note} onChangeText={setNote} placeholder="Station, receipt reference, or details" style={styles.input} />
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving}
                    onPress={() => void handleSave()}
                    style={[styles.saveButton, saving && styles.disabledButton]}
                  >
                    <Text style={styles.saveButtonText}>{saving ? 'Saving…' : editingExpenseId ? 'Save changes' : 'Save expense'}</Text>
                  </Pressable>
                </View>
              ) : null}

              <Text style={styles.sectionTitle}>EXPENSE HISTORY</Text>
              {visibleExpenses.length === 0 ? (
                <View style={styles.stateCard}>
                  <Text style={styles.cardTitle}>No expenses recorded</Text>
                  <Text style={styles.cardDescription}>Add diesel, toll, allowance, or other trip costs. They will remain attached to this trip.</Text>
                </View>
              ) : visibleExpenses.map((expense) => (
                <View key={expense.id} style={[styles.expenseCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                  <View style={styles.expenseTop}>
                    <View style={styles.expenseDetails}>
                      <Text style={styles.expenseCategory}>{CATEGORY_LABELS[expense.category]}</Text>
                      <Text style={styles.expenseDate}>{formatDate(expense.expenseDate)}</Text>
                      {expense.note ? <Text style={styles.expenseNote}>{expense.note}</Text> : null}
                    </View>
                    <Text style={styles.expenseAmount}>{formatMoney(expense.amountPaise, selectedTrip?.currencyCode ?? 'INR')}</Text>
                  </View>
                  <View style={styles.expenseActions}>
                    <Pressable accessibilityRole="button" onPress={() => startEdit(expense)} style={styles.secondaryButton}>
                      <Text style={styles.secondaryButtonText}>Edit</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => confirmDelete(expense)} style={styles.deleteButton}>
                      <Text style={styles.deleteButtonText}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </>
          ) : null}
        </>
      )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  scroll: { flex: 1 },
  content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 10 },
  eyebrow: { color: '#8290A3', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#14243A', fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: '#718096', fontSize: 13, lineHeight: 20, marginBottom: 4 },
  categoryWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 4 },
  category: { backgroundColor: '#E9EEF4', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  categoryText: { color: '#52647A', fontSize: 10, fontWeight: '700' },
  sectionTitle: { color: '#53657A', fontSize: 10, fontWeight: '900', letterSpacing: 0.8, marginTop: 5 },
  tripPicker: { gap: 8 },
  tripChoice: { minHeight: 56, justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E4EAF0', padding: 12, gap: 4 },
  tripChoiceSelected: { borderColor: '#315F91', backgroundColor: '#EEF3F8' },
  tripChoiceTitle: { color: '#24364D', fontSize: 12, fontWeight: '800' },
  tripChoiceTitleSelected: { color: '#244C75' },
  tripChoiceMeta: { color: '#8290A3', fontSize: 10 },
  tripChoiceMetaSelected: { color: '#526F91' },
  summaryCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summaryLabel: { color: '#8995A5', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  summaryValue: { color: '#182B43', fontSize: 20, fontWeight: '900', marginTop: 4 },
  summaryCount: { color: '#718096', fontSize: 11, fontWeight: '700' },
  primaryButton: { minHeight: 48, justifyContent: 'center', backgroundColor: '#244C75', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  primaryButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 15, borderWidth: 1, borderColor: '#E9EDF2', padding: 14, gap: 10 },
  formTitle: { color: '#24364D', fontSize: 16, fontWeight: '900', marginBottom: 2 },
  fieldLabel: { color: '#53657A', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#E1E7EE', borderRadius: 10, paddingHorizontal: 12, color: '#1D3048', backgroundColor: '#FBFCFD', fontSize: 13 },
  categoryChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 3 },
  categoryChoice: { minHeight: 44, justifyContent: 'center', borderRadius: 20, borderWidth: 1, borderColor: '#DCE4ED', backgroundColor: '#FFFFFF', paddingHorizontal: 11, paddingVertical: 9 },
  categoryChoiceSelected: { backgroundColor: '#244C75', borderColor: '#244C75' },
  categoryChoiceText: { color: '#52647A', fontSize: 10, fontWeight: '800' },
  categoryChoiceTextSelected: { color: '#FFFFFF' },
  saveButton: { minHeight: 48, justifyContent: 'center', backgroundColor: '#1D6A4B', paddingVertical: 14, borderRadius: 11, alignItems: 'center', marginTop: 4 },
  saveButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  disabledButton: { opacity: 0.6 },
  stateCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 22, alignItems: 'center', gap: 9 },
  icon: { fontSize: 30 },
  cardTitle: { color: '#24364D', fontSize: 15, fontWeight: '900' },
  cardDescription: { color: '#7D8999', fontSize: 11, lineHeight: 17, textAlign: 'center' },
  stateText: { color: '#718096', fontSize: 12 },
  errorText: { color: '#A52D2D', fontSize: 12, lineHeight: 18 },
  expenseCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E9EDF2', padding: 14, gap: 12 },
  expenseTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  expenseDetails: { flex: 1, gap: 4 },
  expenseCategory: { color: '#24364D', fontSize: 13, fontWeight: '900' },
  expenseDate: { color: '#8290A3', fontSize: 10 },
  expenseNote: { color: '#718096', fontSize: 11, lineHeight: 16 },
  expenseAmount: { color: '#A33E36', fontSize: 14, fontWeight: '900' },
  expenseActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, borderTopWidth: 1, borderTopColor: '#EEF1F5', paddingTop: 10 },
  secondaryButton: { minHeight: 44, justifyContent: 'center', backgroundColor: '#EEF3F8', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 9 },
  secondaryButtonText: { color: '#315F91', fontSize: 10, fontWeight: '900' },
  deleteButton: { minHeight: 44, justifyContent: 'center', backgroundColor: '#FBEFEE', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 9 },
  deleteButtonText: { color: '#A33E36', fontSize: 10, fontWeight: '900' },
});
