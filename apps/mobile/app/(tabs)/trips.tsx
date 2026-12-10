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
import { SymbolView } from 'expo-symbols';

import { DateField } from '@/components/DateField';

import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';

import { calculateValidatedTripFinancials } from '@/lib/trip-finance';
import {
  completeTrip,
  createTrip,
  createTripCollection,
  createDriverSettlementPayment,
  listDriverSettlementPayments,
  listDriverSettlements,
  saveDriverSettlement,
  listTripCollections,
  listTripExpenses,
  listTrips,
  listDrivers,
  type DriverRecord,
  type CreateTripCollectionInput,
  type TripCollectionRecord,
  type DriverSettlementRecord,
  type DriverSettlementPaymentRecord,
  type TripExpenseRecord,
  type CreateTripInput,
  type TripRecord,
} from '@/lib/database';

function localDateString(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function rupeesToPaise(value: string): number | null {
  const normalized = value.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [rupees, paise = ''] = normalized.split('.');
  const amount = Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}

function formatMoney(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

function formatTripDate(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const emptyForm = (): CreateTripInput => ({
  driverId: '',
  origin: '',
  destination: '',
  tripDate: localDateString(),
  agreedFreightPaise: 0,
  notes: '',
});

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: 'default' | 'decimal-pad';
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        returnKeyType="done"
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#A0AAB7"
        keyboardType={keyboardType}
        autoCapitalize="sentences"
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        maxLength={multiline ? 300 : 100}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  );
}

function TripCard({
  trip,
  tripNumber,
  expanded,
  onToggle,
  collections,
  expenses,
  settlement,
  settlementPayments,
  onComplete,
  onAddCollection,
  onSaveSettlement,
  onAddSettlementPayment,
}: {
  trip: TripRecord;
  tripNumber: string;
  expanded: boolean;
  onToggle: () => void;
  collections: TripCollectionRecord[];
  expenses: TripExpenseRecord[];
  settlement: DriverSettlementRecord | undefined;
  settlementPayments: DriverSettlementPaymentRecord[];
  onComplete: (trip: TripRecord) => void;
  onAddCollection: (tripId: string, input: CreateTripCollectionInput) => Promise<void>;
  onSaveSettlement: (tripId: string, amountDuePaise: number, note: string) => Promise<void>;
  onAddSettlementPayment: (settlementId: string, amountPaise: number, paidDate: string, note: string) => Promise<void>;
}) {
  const { showAlert } = useAppAlert();
  const active = trip.status === 'in_progress';
  const [showCollectionForm, setShowCollectionForm] = useState(false);
  const [collectionAmount, setCollectionAmount] = useState('');
  const [collectionDate, setCollectionDate] = useState(localDateString());
  const [collectionType, setCollectionType] = useState<'advance' | 'subsequent'>('advance');
  const [collectionNote, setCollectionNote] = useState('');
  const [savingCollection, setSavingCollection] = useState(false);
  const [showSettlementForm, setShowSettlementForm] = useState(false);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [dueAmount, setDueAmount] = useState(settlement ? (settlement.amountDuePaise / 100).toFixed(2) : '');
  const [settlementNote, setSettlementNote] = useState(settlement?.note ?? '');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(localDateString());
  const [paymentNote, setPaymentNote] = useState('');
  const [savingSettlement, setSavingSettlement] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const financialResult = calculateValidatedTripFinancials({
    freightAmountPaise: trip.agreedFreightPaise,
    collections: collections.map((item) => ({
      amountPaise: item.amountPaise,
      type: item.collectionType,
    })),
    expenses: expenses.map((item) => ({
      amountPaise: item.amountPaise,
      category: item.category,
    })),
    driverPaymentDuePaise: settlement?.amountDuePaise ?? 0,
  });
  const totalCollectedPaise = financialResult.valid
    ? financialResult.summary.totalCollectedPaise
    : 0;
  const remainingFreightPaise = financialResult.valid
    ? financialResult.summary.remainingFreightPaise
    : 0;

  async function handleSaveCollection() {
    const amountPaise = rupeesToPaise(collectionAmount);
    if (amountPaise === null || amountPaise <= 0) {
      showAlert({ title: 'Check collection amount', message: 'Enter an amount greater than zero, using up to two decimal places.' });
      return;
    }
    setSavingCollection(true);
    try {
      await onAddCollection(trip.id, {
        amountPaise,
        collectionType,
        collectionDate,
        note: collectionNote,
      });
      setCollectionAmount('');
      setCollectionNote('');
      setCollectionDate(localDateString());
      setCollectionType('advance');
      setShowCollectionForm(false);
      showAlert({ title: 'Collection saved', message: 'The freight collection has been recorded.' });
    } catch (error) {
      showAlert({ title: 'Could not save collection', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSavingCollection(false);
    }
  }
  async function handleSaveSettlementForm() {
    const amountDuePaise = rupeesToPaise(dueAmount);
    if (amountDuePaise === null) {
      showAlert({ title: 'Check driver payment due', message: 'Enter zero or a positive amount in rupees, using up to two decimal places.' });
      return;
    }
    setSavingSettlement(true);
    try {
      await onSaveSettlement(trip.id, amountDuePaise, settlementNote);
      setShowSettlementForm(false);
      showAlert({ title: 'Driver payment due saved', message: 'The agreed driver trip payment has been recorded.' });
    } catch (error) {
      showAlert({ title: 'Could not save driver payment due', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSavingSettlement(false);
    }
  }

  async function handleAddSettlementPaymentForm() {
    if (!settlement) return;
    const amountPaise = rupeesToPaise(paymentAmount);
    if (amountPaise === null || amountPaise <= 0) {
      showAlert({ title: 'Check payment amount', message: 'Enter an amount greater than zero, using up to two decimal places.' });
      return;
    }
    setSavingPayment(true);
    try {
      await onAddSettlementPayment(settlement.id, amountPaise, paymentDate, paymentNote);
      setPaymentAmount('');
      setPaymentDate(localDateString());
      setPaymentNote('');
      setShowPaymentForm(false);
      showAlert({ title: 'Driver payment recorded', message: 'The payment has been added to the settlement history.' });
    } catch (error) {
      showAlert({ title: 'Could not record driver payment', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSavingPayment(false);
    }
  }

  return (
    <View style={[styles.tripCard, active ? styles.activeTripCard : styles.completedTripCard]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`Trip ${tripNumber}, ${trip.origin} to ${trip.destination}. ${expanded ? 'Hide' : 'View'} details`}
        onPress={onToggle}
        style={styles.tripSummary}
      >
        <View style={styles.tripSummaryTop}>
          <View style={styles.tripNumberWrap}>
            <SymbolView name={{ ios: 'number', android: 'tag', web: 'tag' }} tintColor="#315F91" size={13} />
            <Text style={styles.tripNumber}>TRIP {tripNumber}</Text>
          </View>
          <View style={[styles.statusPill, active ? styles.activePill : styles.completedPill]}>
            <SymbolView
              name={{ ios: active ? 'arrow.trianglehead.2.clockwise.rotate.90' : 'checkmark.circle.fill', android: active ? 'local_shipping' : 'check_circle', web: active ? 'local_shipping' : 'check_circle' }}
              tintColor={active ? '#23734F' : '#536C89'}
              size={12}
            />
            <Text style={[styles.statusText, active ? styles.activeText : styles.completedText]}>
              {active ? 'IN PROGRESS' : 'COMPLETED'}
            </Text>
          </View>
        </View>
        <View style={styles.routePanel}>
          <View style={styles.routeIconRail}>
            <SymbolView name={{ ios: 'circle.fill', android: 'radio_button_checked', web: 'circle' }} tintColor="#25845B" size={11} />
            <View style={styles.routeRailLine} />
            <SymbolView name={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'place' }} tintColor="#315F91" size={15} />
          </View>
          <View style={styles.tripSummaryRoute}>
            <Text numberOfLines={1} style={styles.tripSummaryPlace}>{trip.origin}</Text>
            <Text numberOfLines={1} style={styles.tripSummaryPlace}>{trip.destination}</Text>
          </View>
          <View style={styles.routeLabelColumn}>
            <Text style={styles.routeEndpointLabel}>FROM</Text>
            <Text style={styles.routeEndpointLabel}>TO</Text>
          </View>
        </View>
        <Text style={styles.tripDriverLine}>Driver: {trip.driverName}</Text>
        <View style={styles.tripSummaryBottom}>
          <View style={[styles.tripMetricTile, styles.tripDateTile]}>
            <View style={styles.metricIconRow}>
              <SymbolView name={{ ios: 'calendar', android: 'event' }} tintColor="#536F91" size={14} />
              <Text style={styles.tripSummaryLabel}>TRIP DATE</Text>
            </View>
            <Text style={styles.tripSummaryDate}>{formatTripDate(trip.tripDate)}</Text>
          </View>
          <View style={[styles.tripMetricTile, styles.tripFreightTile]}>
            <View style={styles.metricIconRow}>
              <SymbolView name={{ ios: 'indianrupeesign.circle', android: 'payments', web: 'payments' }} tintColor="#315F91" size={14} />
              <Text style={styles.tripSummaryLabel}>AGREED FREIGHT</Text>
            </View>
            <Text style={styles.tripSummaryFreight}>{formatMoney(trip.agreedFreightPaise)}</Text>
          </View>
          <View style={[styles.tripMetricTile, styles.tripBalanceTile, remainingFreightPaise > 0 ? styles.tripBalanceDue : styles.tripBalanceClear]}>
            <View style={styles.metricIconRow}>
              <SymbolView name={{ ios: 'wallet.bifold', android: 'account_balance_wallet', web: 'account_balance_wallet' }} tintColor={remainingFreightPaise > 0 ? '#9A5A16' : '#23734F'} size={14} />
              <Text style={styles.tripSummaryLabel}>TO COLLECT</Text>
            </View>
            <Text style={[styles.tripSummaryBalance, remainingFreightPaise === 0 && styles.tripBalanceSettled]}>{formatMoney(remainingFreightPaise)}</Text>
          </View>
        </View>
        <View style={styles.tripSummaryFooter}>
          <Text style={styles.tripSummaryAction}>{expanded ? 'Hide details' : 'View trip details'}</Text>
          <SymbolView name={{ ios: expanded ? 'chevron.up' : 'chevron.down', android: expanded ? 'expand_less' : 'expand_more', web: expanded ? 'expand_less' : 'expand_more' }} tintColor="#315F91" size={17} />
        </View>
      </Pressable>
      {expanded ? (
      <View style={styles.tripDetails}>
      <View style={styles.collectionSummary}>
        <View style={styles.financialSummaryMetric}>
          <View style={styles.metricIconRow}>
            <SymbolView name={{ ios: 'arrow.down.left.circle.fill', android: 'south_west', web: 'south_west' }} tintColor="#1D6A4B" size={15} />
            <Text style={styles.freightLabel}>FREIGHT COLLECTED</Text>
          </View>
          <Text style={styles.collectionTotal}>{formatMoney(totalCollectedPaise)}</Text>
        </View>
        <View style={[styles.financialSummaryMetric, styles.remainingBlock]}>
          <View style={styles.metricIconRow}>
            <SymbolView name={{ ios: 'hourglass', android: 'hourglass_bottom', web: 'hourglass_bottom' }} tintColor="#315F91" size={14} />
            <Text style={styles.freightLabel}>REMAINING FREIGHT</Text>
          </View>
          <Text style={styles.remainingValue}>{formatMoney(remainingFreightPaise)}</Text>
        </View>
      </View>
      {collections.length ? (
        <View style={styles.collectionList}>
          {collections.map((item) => (
            <View key={item.id} style={styles.collectionRow}>
              <View style={styles.collectionDetails}>
                <Text style={styles.collectionType}>{item.collectionType === 'advance' ? 'Advance' : 'Subsequent collection'}</Text>
                <Text style={styles.collectionDate}>{formatTripDate(item.collectionDate)}</Text>
                {item.note ? <Text style={styles.collectionNote}>{item.note}</Text> : null}
              </View>
              <Text style={styles.collectionAmount}>{formatMoney(item.amountPaise)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.noCollections}>No freight collections recorded yet.</Text>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={() => setShowCollectionForm((visible) => !visible)}
        style={styles.collectionToggle}
      >
        <Text style={styles.collectionToggleText}>{showCollectionForm ? 'Close collection form' : '+ Record collection'}</Text>
      </Pressable>
      {showCollectionForm ? (
        <View style={styles.collectionForm}>
          <Text style={styles.formTitle}>New freight collection</Text>
          <View style={styles.collectionTypeChoices}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: collectionType === 'advance' }}
              onPress={() => setCollectionType('advance')}
              style={[styles.collectionTypeChoice, collectionType === 'advance' && styles.collectionTypeChoiceSelected]}
            >
              <Text style={[styles.collectionTypeChoiceText, collectionType === 'advance' && styles.collectionTypeChoiceTextSelected]}>Advance</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: collectionType === 'subsequent' }}
              onPress={() => setCollectionType('subsequent')}
              style={[styles.collectionTypeChoice, collectionType === 'subsequent' && styles.collectionTypeChoiceSelected]}
            >
              <Text style={[styles.collectionTypeChoiceText, collectionType === 'subsequent' && styles.collectionTypeChoiceTextSelected]}>Subsequent</Text>
            </Pressable>
          </View>
          <FormField label="AMOUNT RECEIVED (₹)" value={collectionAmount} onChangeText={setCollectionAmount} placeholder="e.g. 15000" keyboardType="decimal-pad" />
          <DateField label="COLLECTION DATE" value={collectionDate} onChange={setCollectionDate} />
          <FormField label="NOTE · OPTIONAL" value={collectionNote} onChangeText={setCollectionNote} placeholder="Who paid or any reference" />
          <Pressable
            accessibilityRole="button"
            disabled={savingCollection}
            onPress={() => void handleSaveCollection()}
            style={[styles.saveButton, savingCollection && styles.disabledButton]}
          >
            <Text style={styles.saveButtonText}>{savingCollection ? 'Saving collection…' : 'Save collection'}</Text>
          </Pressable>
        </View>
      ) : null}
      {financialResult.valid ? (
        <View style={styles.tripEconomicsCard}>
          <Text style={styles.tripEconomicsHeading}>TRIP ECONOMICS · ESTIMATE</Text>
          <View style={styles.tripEconomicsRow}>
            <Text style={styles.tripEconomicsLabel}>Operating expenses</Text>
            <Text style={styles.tripEconomicsValue}>{formatMoney(financialResult.summary.totalOperatingExpensesPaise)}</Text>
          </View>
          <View style={styles.tripEconomicsRow}>
            <Text style={styles.tripEconomicsLabel}>Agreed driver payment</Text>
            <Text style={styles.tripEconomicsValue}>{formatMoney(financialResult.summary.driverPaymentDuePaise)}</Text>
          </View>
          <View style={styles.tripEconomicsDivider} />
          <View style={styles.tripEconomicsRow}>
            <Text style={styles.tripEconomicsContributionLabel}>Estimated trip contribution</Text>
            <Text style={styles.tripEconomicsContributionValue}>{formatMoney(financialResult.summary.tripContributionPaise)}</Text>
          </View>
          <Text style={styles.tripEconomicsNote}>Agreed freight minus recorded operating expenses and agreed driver payment. This is not net profit and does not mean the freight has been collected.</Text>
        </View>
      ) : (
        <Text style={styles.financialError}>Trip financial summary unavailable: {financialResult.errors.join(' ')}</Text>
      )}
      <View style={styles.settlementCard}>
        <View style={styles.settlementHeader}>
          <View style={styles.settlementHeaderText}>
            <View style={styles.metricIconRow}>
              <SymbolView name={{ ios: 'steeringwheel', android: 'person', web: 'person' }} tintColor="#536F91" size={15} />
              <Text style={styles.settlementTitle}>DRIVER SETTLEMENT</Text>
            </View>
            <Text style={styles.settlementSubTitle}>Separate from driver allowance and trip expenses</Text>
          </View>
          <View style={styles.settlementAmounts}>
            <Text style={styles.settlementOutstanding}>{settlement ? formatMoney(settlement.outstandingPaise) : 'Not set'}</Text>
            {settlement ? <Text style={styles.settlementSubTitle}>Outstanding</Text> : null}
          </View>
        </View>
        {settlement ? (
          <>
            <View style={styles.settlementStats}>
              <Text style={styles.settlementStat}>Agreed: {formatMoney(settlement.amountDuePaise)}</Text>
              <Text style={styles.settlementStat}>Paid: {formatMoney(settlement.totalPaidPaise)}</Text>
            </View>
            {settlementPayments.map((payment) => (
              <View key={payment.id} style={styles.paymentRow}>
                <View style={styles.collectionDetails}>
                  <Text style={styles.paymentDate}>{formatTripDate(payment.paidDate)}</Text>
                  {payment.note ? <Text style={styles.collectionNote}>{payment.note}</Text> : null}
                </View>
                <Text style={styles.paymentAmount}>{formatMoney(payment.amountPaise)}</Text>
              </View>
            ))}
            {settlement.outstandingPaise > 0 ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showPaymentForm }}
                  onPress={() => setShowPaymentForm((visible) => !visible)}
                  style={styles.collectionToggle}
                >
                  <Text style={styles.collectionToggleText}>{showPaymentForm ? 'Close payment form' : '+ Record a payment'}</Text>
                </Pressable>
                {showPaymentForm ? (
                  <View style={styles.paymentForm}>
                    <Text style={styles.formTitle}>Record a payment</Text>
                    <FormField label="AMOUNT PAID (₹)" value={paymentAmount} onChangeText={setPaymentAmount} placeholder="e.g. 5000" keyboardType="decimal-pad" />
                    <DateField label="PAYMENT DATE" value={paymentDate} onChange={setPaymentDate} />
                    <FormField label="NOTE · OPTIONAL" value={paymentNote} onChangeText={setPaymentNote} placeholder="Cash, bank transfer reference, etc." />
                    <Pressable accessibilityRole="button" disabled={savingPayment} onPress={() => void handleAddSettlementPaymentForm()} style={[styles.saveButton, savingPayment && styles.disabledButton]}>
                      <Text style={styles.saveButtonText}>{savingPayment ? 'Saving payment…' : 'Save driver payment'}</Text>
                    </Pressable>
                  </View>
                ) : null}
              </>
            ) : <Text style={styles.settledNote}>Driver payment fully settled.</Text>}
          </>
        ) : <Text style={styles.noCollections}>No driver trip payment due recorded yet.</Text>}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setDueAmount(settlement ? (settlement.amountDuePaise / 100).toFixed(2) : '');
            setSettlementNote(settlement?.note ?? '');
            setShowSettlementForm((visible) => !visible);
          }}
          style={styles.collectionToggle}
        >
          <Text style={styles.collectionToggleText}>{showSettlementForm ? 'Close settlement form' : settlement ? 'Edit agreed driver payment' : '+ Set driver payment due'}</Text>
        </Pressable>
        {showSettlementForm ? (
          <View style={styles.paymentForm}>
            <Text style={styles.formTitle}>{settlement ? 'Update agreed payment' : 'Agreed driver trip payment'}</Text>
            <FormField label="AMOUNT DUE (₹)" value={dueAmount} onChangeText={setDueAmount} placeholder="e.g. 8000" keyboardType="decimal-pad" />
            <FormField label="NOTE · OPTIONAL" value={settlementNote} onChangeText={setSettlementNote} placeholder="Agreed trip payment details" />
            <Pressable accessibilityRole="button" disabled={savingSettlement} onPress={() => void handleSaveSettlementForm()} style={[styles.saveButton, savingSettlement && styles.disabledButton]}>
              <Text style={styles.saveButtonText}>{savingSettlement ? 'Saving…' : 'Save amount due'}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      <View style={styles.tripFooter}>
        <View>
          <Text style={styles.freightLabel}>AGREED FREIGHT</Text>
          <Text style={styles.freightValue}>{formatMoney(trip.agreedFreightPaise)}</Text>
        </View>
        {active ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onComplete(trip)}
            style={styles.completeButton}
          >
            <Text style={styles.completeButtonText}>Complete trip</Text>
          </Pressable>
        ) : (
          <Text style={styles.completedNote}>History saved</Text>
        )}
      </View>
      {trip.notes ? <Text style={styles.tripNotes}>{trip.notes}</Text> : null}
      </View>
      ) : null}
    </View>
  );
}

export default function TripsScreen() {
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [showDriverOptions, setShowDriverOptions] = useState(false);
  const [collections, setCollections] = useState<TripCollectionRecord[]>([]);
  const [expenses, setExpenses] = useState<TripExpenseRecord[]>([]);
  const [settlements, setSettlements] = useState<DriverSettlementRecord[]>([]);
  const [settlementPayments, setSettlementPayments] = useState<DriverSettlementPaymentRecord[]>([]);
  const [form, setForm] = useState<CreateTripInput>(emptyForm);
  const [freightText, setFreightText] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [expandedTripId, setExpandedTripId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const refreshTrips = useCallback(async () => {
    const [records, driverRecords, collectionRecords, expenseRecords, settlementRecords, paymentRecords] = await Promise.all([
      listTrips(database),
      listDrivers(database),
      listTripCollections(database),
      listTripExpenses(database),
      listDriverSettlements(database),
      listDriverSettlementPayments(database),
    ]);
    setTrips(records);
    setDrivers(driverRecords);
    setCollections(collectionRecords);
    setExpenses(expenseRecords);
    setSettlements(settlementRecords);
    setSettlementPayments(paymentRecords);
  }, [database]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      Promise.all([
        listTrips(database),
        listDrivers(database),
        listTripCollections(database),
        listTripExpenses(database),
        listDriverSettlements(database),
        listDriverSettlementPayments(database),
      ])
        .then(([records, driverRecords, collectionRecords, expenseRecords, settlementRecords, paymentRecords]) => {
          if (active) {
            setTrips(records);
            setDrivers(driverRecords);
            setForm((current) => ({
              ...current,
              driverId: current.driverId && driverRecords.some((driver) => driver.id === current.driverId)
                ? current.driverId
                : driverRecords[0]?.id ?? '',
            }));
            setCollections(collectionRecords);
            setExpenses(expenseRecords);
            setSettlements(settlementRecords);
            setSettlementPayments(paymentRecords);
            setLoadError('');
          }
        })
        .catch(() => {
          if (active) setLoadError('Could not load trips. Please restart the app and try again.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [database]),
  );

  function updateForm<K extends keyof CreateTripInput>(key: K, value: CreateTripInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleCreateTrip() {
    const amount = rupeesToPaise(freightText);
    if (amount === null) {
      showAlert({ title: 'Check freight amount', message: 'Enter an amount in rupees, using up to two decimal places.' });
      return;
    }

    setSaving(true);
    try {
      if (!form.driverId) {
        showAlert({ title: 'Choose a driver', message: 'Add a driver in Truck profile, then select the driver for this trip.' });
        return;
      }
      const tripId = await createTrip(database, { ...form, agreedFreightPaise: amount });
      await refreshTrips();
      setExpandedTripId(tripId);
      setForm({ ...emptyForm(), driverId: drivers[0]?.id ?? '' });
      setShowDriverOptions(false);
      setFreightText('');
      setShowForm(false);
      showAlert({ title: 'Trip created', message: 'The trip is now saved as in progress.' });
    } catch (error) {
      showAlert({
        title: 'Could not create trip',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  }


  async function handleAddCollection(tripId: string, input: CreateTripCollectionInput) {
    await createTripCollection(database, tripId, input);
    await refreshTrips();
  }

  async function handleSaveSettlement(tripId: string, amountDuePaise: number, note: string) {
    await saveDriverSettlement(database, tripId, { amountDuePaise, note });
    await refreshTrips();
  }

  async function handleAddSettlementPayment(settlementId: string, amountPaise: number, paidDate: string, note: string) {
    await createDriverSettlementPayment(database, settlementId, { amountPaise, paidDate, note });
    await refreshTrips();
  }

  function confirmComplete(trip: TripRecord) {
    showAlert({
      title: 'Complete this trip?',
      message: 'The trip will move to history. Freight collection and driver settlement will remain separate and can still be recorded.',
      actions: [
        { label: 'Keep in progress', style: 'cancel' },
        {
          label: 'Complete trip',
          onPress: () => {
            void completeTrip(database, trip.id)
              .then(refreshTrips)
              .catch((error: unknown) => {
                showAlert({
                  title: 'Could not complete trip',
                  message: error instanceof Error ? error.message : 'Refresh and try again.',
                });
              });
          },
        },
      ],
    });
  }

  const activeTrips = trips.filter((trip) => trip.status === 'in_progress');
  const completedTrips = trips.filter((trip) => trip.status === 'completed');
  const tripNumberById = new Map(
    [...trips]
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
      .map((trip, index): [string, string] => [trip.id, `#${String(index + 1).padStart(3, '0')}`]),
  );

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.eyebrow}>OPERATIONS</Text>
        <Text style={styles.title}>Trips</Text>
        <Text style={styles.subtitle}>Create a journey and keep its operational history in one place.</Text>

        <Pressable
          accessibilityRole="button"
          onPress={() => setShowForm((visible) => !visible)}
          style={styles.newTripButton}
        >
          <Text style={styles.newTripButtonText}>{showForm ? 'Close form' : '+  New trip'}</Text>
        </Pressable>

        {showForm ? (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>Trip details</Text>
            <FormField
              label="FROM"
              value={form.origin}
              onChangeText={(value) => updateForm('origin', value)}
              placeholder="e.g. Panipat"
            />
            <FormField
              label="TO"
              value={form.destination}
              onChangeText={(value) => updateForm('destination', value)}
              placeholder="e.g. Mumbai"
            />
            <DateField
              label="TRIP DATE"
              value={form.tripDate}
              onChange={(value) => updateForm('tripDate', value)}
            />
            <FormField
              label="AGREED FREIGHT (₹)"
              value={freightText}
              onChangeText={setFreightText}
              placeholder="e.g. 45000"
              keyboardType="decimal-pad"
            />
            <FormField
              label="NOTES · OPTIONAL"
              value={form.notes}
              onChangeText={(value) => updateForm('notes', value)}
              placeholder="Customer, load or other useful details"
              multiline
            />
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>DRIVER</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Choose driver for this trip"
                accessibilityState={{ expanded: showDriverOptions }}
                onPress={() => setShowDriverOptions((visible) => !visible)}
                style={styles.driverDropdown}
              >
                <Text style={form.driverId ? styles.driverDropdownValue : styles.driverDropdownPlaceholder}>
                  {drivers.find((driver) => driver.id === form.driverId)?.name ?? 'Choose a driver'}
                </Text>
                <SymbolView name={{ ios: showDriverOptions ? 'chevron.up' : 'chevron.down', android: showDriverOptions ? 'expand_less' : 'expand_more', web: showDriverOptions ? 'expand_less' : 'expand_more' }} tintColor="#536F91" size={18} />
              </Pressable>
              {showDriverOptions ? (
                <View style={styles.driverOptions}>
                  {drivers.length ? drivers.map((driver) => (
                    <Pressable
                      key={driver.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: form.driverId === driver.id }}
                      onPress={() => {
                        updateForm('driverId', driver.id);
                        setShowDriverOptions(false);
                      }}
                      style={[styles.driverOption, form.driverId === driver.id && styles.driverOptionSelected]}
                    >
                      <Text style={[styles.driverOptionName, form.driverId === driver.id && styles.driverOptionNameSelected]}>{driver.name}</Text>
                      {driver.phone ? <Text style={styles.driverOptionPhone}>{driver.phone}</Text> : null}
                    </Pressable>
                  )) : (
                    <Text style={styles.formHint}>No drivers saved yet. Add a driver in Truck profile first.</Text>
                  )}
                </View>
              ) : null}
            </View>
            <Text style={styles.formHint}>The selected driver is saved on this trip and will remain in its history.</Text>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void handleCreateTrip()}
              style={[styles.saveButton, saving && styles.disabledButton]}
            >
              <Text style={styles.saveButtonText}>{saving ? 'Saving trip…' : 'Save trip'}</Text>
            </Pressable>
          </View>
        ) : null}

        {loadError ? <Text style={styles.errorText}>{loadError}</Text> : null}

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color="#315F91" />
            <Text style={styles.loadingText}>Loading trips…</Text>
          </View>
        ) : (
          <>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>In progress</Text>
              <Text style={styles.sectionCount}>{activeTrips.length}</Text>
            </View>
            {activeTrips.length ? activeTrips.map((trip) => (
              <TripCard
                key={trip.id}
                trip={trip}
                tripNumber={tripNumberById.get(trip.id) ?? '#---'}
                expanded={expandedTripId === trip.id}
                onToggle={() => setExpandedTripId((current) => current === trip.id ? null : trip.id)}
                collections={collections.filter((item) => item.tripId === trip.id)}
                expenses={expenses.filter((item) => item.tripId === trip.id)}
                settlement={settlements.find((item) => item.tripId === trip.id)}
                settlementPayments={settlementPayments.filter((item) => item.settlementId === settlements.find((item) => item.tripId === trip.id)?.id)}
                onComplete={confirmComplete}
                onAddCollection={handleAddCollection}
                onSaveSettlement={handleSaveSettlement}
                onAddSettlementPayment={handleAddSettlementPayment}
              />
            )) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>🛣️</Text>
                <Text style={styles.emptyTitle}>No active trips</Text>
                <Text style={styles.emptyDescription}>Create a trip when the truck starts a new journey.</Text>
              </View>
            )}

            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Trip history</Text>
              <Text style={styles.sectionCount}>{completedTrips.length}</Text>
            </View>
            {completedTrips.length ? completedTrips.map((trip) => (
              <TripCard
                key={trip.id}
                trip={trip}
                tripNumber={tripNumberById.get(trip.id) ?? '#---'}
                expanded={expandedTripId === trip.id}
                onToggle={() => setExpandedTripId((current) => current === trip.id ? null : trip.id)}
                collections={collections.filter((item) => item.tripId === trip.id)}
                expenses={expenses.filter((item) => item.tripId === trip.id)}
                settlement={settlements.find((item) => item.tripId === trip.id)}
                settlementPayments={settlementPayments.filter((item) => item.settlementId === settlements.find((item) => item.tripId === trip.id)?.id)}
                onComplete={confirmComplete}
                onAddCollection={handleAddCollection}
                onSaveSettlement={handleSaveSettlement}
                onAddSettlementPayment={handleAddSettlementPayment}
              />
            )) : (
              <Text style={styles.historyHint}>Completed trips will stay here for future reference.</Text>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 12 },
  eyebrow: { color: '#8290A3', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#14243A', fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: '#718096', fontSize: 13, lineHeight: 20, marginBottom: 5 },
  newTripButton: { minHeight: 48, justifyContent: 'center', backgroundColor: '#244C75', borderRadius: 13, paddingVertical: 15, alignItems: 'center' },
  newTripButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 17, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, gap: 13 },
  formTitle: { color: '#24364D', fontSize: 16, fontWeight: '900' },
  field: { gap: 6 },
  fieldLabel: { color: '#53657A', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#E1E7EE', borderRadius: 11, paddingHorizontal: 12, color: '#1D3048', backgroundColor: '#FBFCFD', fontSize: 13 },
  multiline: { minHeight: 76, paddingTop: 12 },
  formHint: { color: '#8995A5', fontSize: 10, lineHeight: 15 },
  driverDropdown: { minHeight: 48, borderWidth: 1, borderColor: '#E1E7EE', borderRadius: 11, paddingHorizontal: 12, backgroundColor: '#FBFCFD', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  driverDropdownValue: { color: '#1D3048', fontSize: 13, fontWeight: '700' },
  driverDropdownPlaceholder: { color: '#A0AAB7', fontSize: 13 },
  driverOptions: { borderWidth: 1, borderColor: '#E1E7EE', borderRadius: 11, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  driverOption: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 9, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: '#EEF1F5', gap: 2 },
  driverOptionSelected: { backgroundColor: '#EEF4FA' },
  driverOptionName: { color: '#34475E', fontSize: 12, fontWeight: '800' },
  driverOptionNameSelected: { color: '#244C75' },
  driverOptionPhone: { color: '#8290A3', fontSize: 10 },
  tripDriverLine: { color: '#53657A', fontSize: 11, fontWeight: '800' },
  saveButton: { minHeight: 48, justifyContent: 'center', backgroundColor: '#1D6A4B', paddingVertical: 15, borderRadius: 12, alignItems: 'center' },
  saveButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  disabledButton: { opacity: 0.6 },
  errorText: { color: '#A52D2D', fontSize: 12, lineHeight: 18 },
  loading: { padding: 30, alignItems: 'center', gap: 10 },
  loadingText: { color: '#718096', fontSize: 12 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9 },
  sectionTitle: { color: '#1C2E45', fontSize: 16, fontWeight: '900' },
  sectionCount: { color: '#6F7E91', fontSize: 11, fontWeight: '800' },
  tripCard: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#DCE5EF', borderLeftWidth: 4, padding: 14, gap: 13, shadowColor: '#1D3550', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 9, elevation: 2 },
  activeTripCard: { borderLeftColor: '#2F8A64' },
  completedTripCard: { borderLeftColor: '#7A8EA5', backgroundColor: '#FCFDFE' },
  tripSummary: { gap: 11 },
  tripSummaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tripNumberWrap: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#EAF1F8', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 },
  tripNumber: { color: '#244C75', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  tripSummaryRoute: { flex: 1, justifyContent: 'space-between', gap: 10 },
  tripSummaryPlace: { color: '#24364D', fontSize: 14, fontWeight: '900' },
  routePanel: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F5F8FC', borderRadius: 12, borderWidth: 1, borderColor: '#EAF0F6', paddingHorizontal: 12, paddingVertical: 10, minHeight: 72 },
  routeIconRail: { width: 18, alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', paddingVertical: 3 },
  routeRailLine: { width: 2, flex: 1, backgroundColor: '#C8D7E6', marginVertical: 3, borderRadius: 2 },
  routeLabelColumn: { justifyContent: 'space-between', alignSelf: 'stretch', alignItems: 'flex-end' },
  routeEndpointLabel: { color: '#96A2B1', fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
  statusPill: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 5 },
  tripSummaryBottom: { flexDirection: 'row', gap: 7 },
  tripMetricTile: { flex: 1, minWidth: 0, borderRadius: 11, paddingHorizontal: 9, paddingVertical: 10, gap: 6 },
  tripDateTile: { backgroundColor: '#F1F5F9' },
  tripFreightTile: { backgroundColor: '#EDF4FB' },
  tripBalanceTile: { backgroundColor: '#FFF4E6' },
  tripBalanceDue: { backgroundColor: '#FFF3E2' },
  tripBalanceClear: { backgroundColor: '#EAF5EE' },
  metricIconRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tripSummaryLabel: { color: '#7C8A9B', fontSize: 8, fontWeight: '900', letterSpacing: 0.35 },
  tripSummaryDate: { color: '#354B64', fontSize: 10, fontWeight: '800' },
  tripSummaryFreight: { color: '#244C75', fontSize: 12, fontWeight: '900' },
  tripSummaryBalance: { color: '#9A5A16', fontSize: 12, fontWeight: '900' },
  tripBalanceSettled: { color: '#23734F' },
  tripSummaryFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 3, borderTopWidth: 1, borderTopColor: '#EDF1F5', paddingTop: 8 },
  tripSummaryAction: { color: '#315F91', fontSize: 10, fontWeight: '900' },
  tripDetails: { gap: 13, borderTopWidth: 1, borderTopColor: '#EEF1F5', paddingTop: 12 },
  tripTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tripDate: { color: '#78879A', fontSize: 11, fontWeight: '700' },
  activePill: { backgroundColor: '#E4F4EA' },
  completedPill: { backgroundColor: '#EAF0F7' },
  statusText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  activeText: { color: '#327052' },
  completedText: { color: '#647386' },
  route: { gap: 7 },
  routePoint: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  originDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#3A8A67' },
  destinationDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#315F91' },
  routeLine: { height: 11, width: 1, backgroundColor: '#C7D0DB', marginLeft: 3 },
  routeText: { color: '#24364D', fontSize: 15, fontWeight: '800' },
  settlementCard: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E3EAF1', borderRadius: 12, padding: 12, gap: 10 },
  settlementHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  settlementHeaderText: { flex: 1, gap: 3 },
  settlementTitle: { color: '#34475E', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  settlementSubTitle: { color: '#8290A3', fontSize: 9 },
  settlementAmounts: { alignItems: 'flex-end', gap: 2 },
  settlementOutstanding: { color: '#A14D25', fontSize: 15, fontWeight: '900' },
  settlementStats: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  settlementStat: { color: '#52647A', fontSize: 10, fontWeight: '700' },
  paymentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#E7EDF3', paddingTop: 7 },
  paymentDate: { color: '#52647A', fontSize: 10, fontWeight: '800' },
  paymentAmount: { color: '#1D6A4B', fontSize: 11, fontWeight: '900' },
  paymentForm: { backgroundColor: '#FFFFFF', borderRadius: 10, borderWidth: 1, borderColor: '#E7EDF3', padding: 10, gap: 9 },
  settledNote: { color: '#1D6A4B', fontSize: 10, fontWeight: '800' },
  tripEconomicsCard: { backgroundColor: '#F5F8FC', borderWidth: 1, borderColor: '#E1EAF3', borderRadius: 12, padding: 12, gap: 9 },
  tripEconomicsHeading: { color: '#53657A', fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  tripEconomicsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  tripEconomicsLabel: { color: '#718096', fontSize: 10, fontWeight: '700' },
  tripEconomicsValue: { color: '#34475E', fontSize: 11, fontWeight: '800' },
  tripEconomicsDivider: { height: 1, backgroundColor: '#DDE6F0' },
  tripEconomicsContributionLabel: { color: '#24364D', fontSize: 11, fontWeight: '900', flex: 1 },
  tripEconomicsContributionValue: { color: '#1D6A4B', fontSize: 14, fontWeight: '900' },
  tripEconomicsNote: { color: '#8290A3', fontSize: 9, lineHeight: 14 },
  financialError: { color: '#A52D2D', fontSize: 10, lineHeight: 15 },
  collectionSummary: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4, backgroundColor: '#F6F9FC', borderRadius: 12, padding: 11 },
  financialSummaryMetric: { flex: 1, gap: 3 },
  collectionTotal: { color: '#1D6A4B', fontSize: 16, fontWeight: '900', marginTop: 3 },
  remainingBlock: { alignItems: 'flex-end' },
  remainingValue: { color: '#315F91', fontSize: 16, fontWeight: '900', marginTop: 3 },
  collectionList: { borderTopWidth: 1, borderTopColor: '#EEF1F5', paddingTop: 8, gap: 9 },
  collectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  collectionDetails: { flex: 1, gap: 2 },
  collectionType: { color: '#34475E', fontSize: 11, fontWeight: '800' },
  collectionDate: { color: '#8290A3', fontSize: 10 },
  collectionNote: { color: '#8290A3', fontSize: 10 },
  collectionAmount: { color: '#1D6A4B', fontSize: 12, fontWeight: '900' },
  noCollections: { color: '#8A97A8', fontSize: 10, paddingVertical: 2 },
  collectionToggle: { minHeight: 44, justifyContent: 'center', backgroundColor: '#EEF3F8', borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  collectionToggleText: { color: '#315F91', fontSize: 11, fontWeight: '900' },
  collectionForm: { backgroundColor: '#F8FAFC', borderRadius: 12, borderWidth: 1, borderColor: '#E7EDF3', padding: 12, gap: 11 },
  collectionTypeChoices: { flexDirection: 'row', gap: 8 },
  collectionTypeChoice: { flex: 1, minHeight: 44, justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: '#DCE4ED', paddingVertical: 10, alignItems: 'center', backgroundColor: '#FFFFFF' },
  collectionTypeChoiceSelected: { backgroundColor: '#244C75', borderColor: '#244C75' },
  collectionTypeChoiceText: { color: '#52647A', fontSize: 11, fontWeight: '800' },
  collectionTypeChoiceTextSelected: { color: '#FFFFFF' },
  tripFooter: { borderTopWidth: 1, borderTopColor: '#EEF1F5', paddingTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  freightLabel: { color: '#8995A5', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  freightValue: { color: '#182B43', fontSize: 17, fontWeight: '900', marginTop: 3 },
  completeButton: { minHeight: 44, justifyContent: 'center', backgroundColor: '#EEF3F8', paddingHorizontal: 13, paddingVertical: 11, borderRadius: 10 },
  completeButtonText: { color: '#315F91', fontSize: 11, fontWeight: '900' },
  completedNote: { color: '#748195', fontSize: 10, fontWeight: '700' },
  tripNotes: { color: '#7D8999', fontSize: 11, lineHeight: 16 },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 22, alignItems: 'center', gap: 8 },
  emptyIcon: { fontSize: 28 },
  emptyTitle: { color: '#24364D', fontSize: 14, fontWeight: '900' },
  emptyDescription: { color: '#7D8999', fontSize: 11, lineHeight: 17, textAlign: 'center' },
  historyHint: { color: '#8A97A8', fontSize: 11, lineHeight: 17, paddingVertical: 6 },
});
