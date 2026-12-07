import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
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

import {
  completeTrip,
  createTrip,
  listTrips,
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
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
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
  onComplete,
}: {
  trip: TripRecord;
  onComplete: (trip: TripRecord) => void;
}) {
  const active = trip.status === 'in_progress';
  return (
    <View style={styles.tripCard}>
      <View style={styles.tripTop}>
        <Text style={styles.tripDate}>{formatTripDate(trip.tripDate)}</Text>
        <View style={[styles.statusPill, active ? styles.activePill : styles.completedPill]}>
          <Text style={[styles.statusText, active ? styles.activeText : styles.completedText]}>
            {active ? 'IN PROGRESS' : 'COMPLETED'}
          </Text>
        </View>
      </View>
      <View style={styles.route}>
        <View style={styles.routePoint}>
          <View style={styles.originDot} />
          <Text style={styles.routeText}>{trip.origin}</Text>
        </View>
        <View style={styles.routeLine} />
        <View style={styles.routePoint}>
          <View style={styles.destinationDot} />
          <Text style={styles.routeText}>{trip.destination}</Text>
        </View>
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
  );
}

export default function TripsScreen() {
  const database = useSQLiteContext();
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [form, setForm] = useState<CreateTripInput>(emptyForm);
  const [freightText, setFreightText] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const refreshTrips = useCallback(async () => {
    const records = await listTrips(database);
    setTrips(records);
  }, [database]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      listTrips(database)
        .then((records) => {
          if (active) {
            setTrips(records);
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
      Alert.alert('Check freight amount', 'Enter an amount in rupees, using up to two decimal places.');
      return;
    }

    setSaving(true);
    try {
      await createTrip(database, { ...form, agreedFreightPaise: amount });
      await refreshTrips();
      setForm(emptyForm());
      setFreightText('');
      setShowForm(false);
      Alert.alert('Trip created', 'The trip is now saved as in progress.');
    } catch (error) {
      Alert.alert(
        'Could not create trip',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  function confirmComplete(trip: TripRecord) {
    Alert.alert(
      'Complete this trip?',
      'The trip will move to history. Freight collection and driver settlement will remain separate and can still be recorded.',
      [
        { text: 'Keep in progress', style: 'cancel' },
        {
          text: 'Complete trip',
          onPress: () => {
            void completeTrip(database, trip.id)
              .then(refreshTrips)
              .catch((error: unknown) => {
                Alert.alert(
                  'Could not complete trip',
                  error instanceof Error ? error.message : 'Refresh and try again.',
                );
              });
          },
        },
      ],
    );
  }

  const activeTrips = trips.filter((trip) => trip.status === 'in_progress');
  const completedTrips = trips.filter((trip) => trip.status === 'completed');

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
              <TripCard key={trip.id} trip={trip} onComplete={confirmComplete} />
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
              <TripCard key={trip.id} trip={trip} onComplete={confirmComplete} />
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
  newTripButton: { backgroundColor: '#244C75', borderRadius: 13, paddingVertical: 15, alignItems: 'center' },
  newTripButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 17, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, gap: 13 },
  formTitle: { color: '#24364D', fontSize: 16, fontWeight: '900' },
  field: { gap: 6 },
  fieldLabel: { color: '#53657A', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  input: { minHeight: 47, borderWidth: 1, borderColor: '#E1E7EE', borderRadius: 11, paddingHorizontal: 12, color: '#1D3048', backgroundColor: '#FBFCFD', fontSize: 13 },
  multiline: { minHeight: 76, paddingTop: 12 },
  formHint: { color: '#8995A5', fontSize: 10, lineHeight: 15 },
  saveButton: { backgroundColor: '#1D6A4B', paddingVertical: 15, borderRadius: 12, alignItems: 'center' },
  saveButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  disabledButton: { opacity: 0.6 },
  errorText: { color: '#A52D2D', fontSize: 12, lineHeight: 18 },
  loading: { padding: 30, alignItems: 'center', gap: 10 },
  loadingText: { color: '#718096', fontSize: 12 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9 },
  sectionTitle: { color: '#1C2E45', fontSize: 16, fontWeight: '900' },
  sectionCount: { color: '#6F7E91', fontSize: 11, fontWeight: '800' },
  tripCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, gap: 13 },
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
  tripFooter: { borderTopWidth: 1, borderTopColor: '#EEF1F5', paddingTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  freightLabel: { color: '#8995A5', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  freightValue: { color: '#182B43', fontSize: 17, fontWeight: '900', marginTop: 3 },
  completeButton: { backgroundColor: '#EEF3F8', paddingHorizontal: 13, paddingVertical: 11, borderRadius: 10 },
  completeButtonText: { color: '#315F91', fontSize: 11, fontWeight: '900' },
  completedNote: { color: '#748195', fontSize: 10, fontWeight: '700' },
  tripNotes: { color: '#7D8999', fontSize: 11, lineHeight: 16 },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', padding: 22, alignItems: 'center', gap: 8 },
  emptyIcon: { fontSize: 28 },
  emptyTitle: { color: '#24364D', fontSize: 14, fontWeight: '900' },
  emptyDescription: { color: '#7D8999', fontSize: 11, lineHeight: 17, textAlign: 'center' },
  historyHint: { color: '#8A97A8', fontSize: 11, lineHeight: 17, paddingVertical: 6 },
});
