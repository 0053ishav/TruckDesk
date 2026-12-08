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
  listTrips,
  type CreateTripCollectionInput,
  type TripCollectionRecord,
  type DriverSettlementRecord,
  type DriverSettlementPaymentRecord,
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
    expenses: [],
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
    <View style={styles.tripCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`Trip ${tripNumber}, ${trip.origin} to ${trip.destination}. ${expanded ? 'Hide' : 'View'} details`}
        onPress={onToggle}
        style={styles.tripSummary}
      >
        <View style={styles.tripSummaryTop}>
          <Text style={styles.tripNumber}>TRIP {tripNumber}</Text>
          <View style={[styles.statusPill, active ? styles.activePill : styles.completedPill]}>
            <Text style={[styles.statusText, active ? styles.activeText : styles.completedText]}>
              {active ? 'IN PROGRESS' : 'COMPLETED'}
            </Text>
          </View>
        </View>
        <View style={styles.tripSummaryRoute}>
          <Text numberOfLines={1} style={styles.tripSummaryPlace}>{trip.origin}</Text>
          <Text style={styles.tripSummaryArrow}>→</Text>
          <Text numberOfLines={1} style={styles.tripSummaryPlace}>{trip.destination}</Text>
        </View>
        <View style={styles.tripSummaryBottom}>
          <View style={styles.tripSummaryMetric}>
            <Text style={styles.tripSummaryLabel}>{formatTripDate(trip.tripDate)}</Text>
            <Text style={styles.tripSummaryFreight}>{formatMoney(trip.agreedFreightPaise)}</Text>
          </View>
          <View style={[styles.tripSummaryMetric, styles.tripSummaryMetricRight]}>
            <Text style={styles.tripSummaryLabel}>FREIGHT LEFT</Text>
            <Text style={styles.tripSummaryBalance}>{formatMoney(remainingFreightPaise)}</Text>
          </View>
        </View>
        <Text style={styles.tripSummaryAction}>{expanded ? 'Hide trip details  ↑' : 'Tap to view trip details  ↓'}</Text>
      </Pressable>
      {expanded ? (
      <View style={styles.tripDetails}>
      <View style={styles.collectionSummary}>
        <View>
          <Text style={styles.freightLabel}>FREIGHT COLLECTED</Text>
          <Text style={styles.collectionTotal}>{formatMoney(totalCollectedPaise)}</Text>
        </View>
        <View style={styles.remainingBlock}>
          <Text style={styles.freightLabel}>REMAINING FREIGHT</Text>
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
          <FormField label="COLLECTION DATE (YYYY-MM-DD)" value={collectionDate} onChangeText={setCollectionDate} placeholder="e.g. 2026-12-07" />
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
      <View style={styles.settlementCard}>
        <View style={styles.settlementHeader}>
          <View style={styles.settlementHeaderText}>
            <Text style={styles.settlementTitle}>DRIVER SETTLEMENT</Text>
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
                    <FormField label="PAYMENT DATE (YYYY-MM-DD)" value={paymentDate} onChangeText={setPaymentDate} placeholder="2026-12-07" />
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
  const [collections, setCollections] = useState<TripCollectionRecord[]>([]);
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
    const [records, collectionRecords, settlementRecords, paymentRecords] = await Promise.all([
      listTrips(database),
      listTripCollections(database),
      listDriverSettlements(database),
      listDriverSettlementPayments(database),
    ]);
    setTrips(records);
    setCollections(collectionRecords);
    setSettlements(settlementRecords);
    setSettlementPayments(paymentRecords);
  }, [database]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      Promise.all([
        listTrips(database),
        listTripCollections(database),
        listDriverSettlements(database),
        listDriverSettlementPayments(database),
      ])
        .then(([records, collectionRecords, settlementRecords, paymentRecords]) => {
          if (active) {
            setTrips(records);
            setCollections(collectionRecords);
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
      const tripId = await createTrip(database, { ...form, agreedFreightPaise: amount });
      await refreshTrips();
      setExpandedTripId(tripId);
      setForm(emptyForm());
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
            <FormField
              label="TRIP DATE (YYYY-MM-DD)"
              value={form.tripDate}
              onChangeText={(value) => updateForm('tripDate', value)}
              placeholder="2026-12-07"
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
            <Text style={styles.formHint}>The trip is linked to the truck and driver currently saved in your profile.</Text>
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
  saveButton: { minHeight: 48, justifyContent: 'center', backgroundColor: '#1D6A4B', paddingVertical: 15, borderRadius: 12, alignItems: 'center' },
  saveButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  disabledButton: { opacity: 0.6 },
  errorText: { color: '#A52D2D', fontSize: 12, lineHeight: 18 },
  loading: { padding: 30, alignItems: 'center', gap: 10 },
  loadingText: { color: '#718096', fontSize: 12 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9 },
  sectionTitle: { color: '#1C2E45', fontSize: 16, fontWeight: '900' },
  sectionCount: { color: '#6F7E91', fontSize: 11, fontWeight: '800' },
  tripCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 14, gap: 13 },
  tripSummary: { gap: 9 },
  tripSummaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tripNumber: { color: '#244C75', backgroundColor: '#EEF3F8', overflow: 'hidden', borderRadius: 7, paddingHorizontal: 9, paddingVertical: 5, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  tripSummaryRoute: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tripSummaryPlace: { flex: 1, color: '#24364D', fontSize: 14, fontWeight: '900' },
  tripSummaryArrow: { color: '#8290A3', fontSize: 13, fontWeight: '800' },
  tripSummaryBottom: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#EEF1F5', paddingTop: 9 },
  tripSummaryMetric: { flex: 1, gap: 3 },
  tripSummaryMetricRight: { alignItems: 'flex-end' },
  tripSummaryLabel: { color: '#8995A5', fontSize: 9, fontWeight: '800' },
  tripSummaryFreight: { color: '#182B43', fontSize: 14, fontWeight: '900' },
  tripSummaryBalance: { color: '#315F91', fontSize: 14, fontWeight: '900' },
  tripSummaryAction: { color: '#315F91', fontSize: 10, fontWeight: '800', textAlign: 'right' },
  tripDetails: { gap: 13, borderTopWidth: 1, borderTopColor: '#EEF1F5', paddingTop: 12 },
  tripTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tripDate: { color: '#78879A', fontSize: 11, fontWeight: '700' },
  statusPill: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6 },
  activePill: { backgroundColor: '#E8F2EC' },
  completedPill: { backgroundColor: '#EDF0F4' },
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
  collectionSummary: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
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
