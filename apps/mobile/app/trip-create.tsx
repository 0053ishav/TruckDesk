import { useCallback, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';

import { DateField } from '@/components/DateField';
import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';
import { createTrip, listDrivers, listTrips, updateTrip, type CreateTripInput, type DriverRecord, type TripStatus } from '@/lib/database';
import { CURRENCY_LABELS, SUPPORTED_CURRENCIES, parseMoneyToMinorUnits, type CurrencyCode } from '@truck-desk/domain';
import { usePreferences } from '@/lib/preferences';
import { useAppTheme } from '@/lib/theme';

function localDateString(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const emptyForm = (): CreateTripInput => ({
  driverId: '',
  origin: '',
  destination: '',
  tripDate: localDateString(),
  agreedFreightPaise: 0,
  currencyCode: 'INR',
  notes: '',
});

function minorUnitsToInput(amount: number, currency: CurrencyCode): string {
  const digits = currency === 'JPY' ? 0 : currency === 'BHD' || currency === 'KWD' ? 3 : 2;
  return (amount / (10 ** digits)).toFixed(digits);
}

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  multiline = false,
  theme,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: 'default' | 'decimal-pad';
  multiline?: boolean;
  theme: ReturnType<typeof useAppTheme>;
}) {
  const styles = createStyles(theme);
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: theme.muted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        returnKeyType="done"
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.faint}
        keyboardType={keyboardType}
        autoCapitalize="sentences"
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        maxLength={multiline ? 300 : 100}
        style={[styles.input, { color: theme.text, backgroundColor: theme.input, borderColor: theme.line }, multiline && styles.multiline]}
      />
    </View>
  );
}

export default function TripCreateScreen() {
  const database = useSQLiteContext();
  const params = useLocalSearchParams<{ tripId?: string }>();
  const tripId = Array.isArray(params.tripId) ? params.tripId[0] : params.tripId;
  const isEditing = Boolean(tripId);
  const { showAlert } = useAppAlert();
  const { businessCurrency } = usePreferences();
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [form, setForm] = useState<CreateTripInput>(() => ({ ...emptyForm(), currencyCode: businessCurrency }));
  const [tripStatus, setTripStatus] = useState<TripStatus>('in_progress');
  const [originalTripStatus, setOriginalTripStatus] = useState<TripStatus>('in_progress');
  const [freightText, setFreightText] = useState('');
  const [currencyOptionsVisible, setCurrencyOptionsVisible] = useState(false);
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [showDriverOptions, setShowDriverOptions] = useState(false);
  const [loadingDrivers, setLoadingDrivers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const selectedCurrency: CurrencyCode = currencyTouched ? (form.currencyCode ?? businessCurrency) : businessCurrency;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoadingDrivers(true);
      Promise.all([listDrivers(database), isEditing ? listTrips(database) : Promise.resolve([])])
        .then(([records, tripRecords]) => {
          if (!active) return;
          setDrivers(records);
          if (isEditing) {
            const existingTrip = tripRecords.find((trip) => trip.id === tripId);
            if (!existingTrip) {
              setLoadError('Could not find this trip. Go back to Trips and try again.');
              return;
            }
            const currency = existingTrip.currencyCode ?? 'INR';
            setTripStatus(existingTrip.status);
            setOriginalTripStatus(existingTrip.status);
            setForm({
              driverId: existingTrip.driverId,
              origin: existingTrip.origin,
              destination: existingTrip.destination,
              tripDate: existingTrip.tripDate,
              agreedFreightPaise: existingTrip.agreedFreightPaise,
              currencyCode: currency,
              notes: existingTrip.notes ?? '',
            });
            setCurrencyTouched(true);
            setFreightText(minorUnitsToInput(existingTrip.agreedFreightPaise, currency));
          } else {
            setForm((current) => ({
              ...current,
              driverId: current.driverId && records.some((driver) => driver.id === current.driverId)
                ? current.driverId
                : records[0]?.id ?? '',
            }));
          }
          setLoadError('');
        })
        .catch(() => {
          if (active) setLoadError(isEditing ? 'Could not load this trip. Please go back and try again.' : 'Could not load saved drivers. Please go back and try again.');
        })
        .finally(() => {
          if (active) setLoadingDrivers(false);
        });
      return () => { active = false; };
    }, [database, isEditing, tripId]),
  );

  function updateForm<K extends keyof CreateTripInput>(key: K, value: CreateTripInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function persistTrip(amount: number) {
    setSaving(true);
    try {
      if (isEditing && tripId) {
        await updateTrip(database, tripId, { ...form, status: tripStatus, currencyCode: selectedCurrency, agreedFreightPaise: amount });
      } else {
        await createTrip(database, { ...form, currencyCode: selectedCurrency, agreedFreightPaise: amount });
      }
      showAlert({
        title: isEditing ? 'Trip updated' : 'Trip created',
        message: isEditing ? 'Your trip details have been updated.' : form.tripDate > localDateString() ? 'Your trip has been scheduled.' : 'Your trip is now in progress.',
        actions: [{ label: 'Done', onPress: () => router.back() }],
      });
    } catch (error) {
      showAlert({ title: isEditing ? 'Could not update trip' : 'Could not create trip', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveTrip() {
    const amount = parseMoneyToMinorUnits(freightText, selectedCurrency);
    if (amount === null) {
      showAlert({ title: 'Check freight amount', message: `Enter a valid ${selectedCurrency} amount${selectedCurrency === 'JPY' ? ' without decimals' : selectedCurrency === 'BHD' || selectedCurrency === 'KWD' ? ' with up to three decimals' : ' with up to two decimals'}.` });
      return;
    }
    if (!form.driverId) {
      showAlert({ title: 'Choose a driver', message: 'Add a driver in Truck profile before creating a trip.' });
      return;
    }

    if (isEditing && originalTripStatus === 'completed' && tripStatus !== 'completed') {
      showAlert({
        title: 'Reopen this trip?',
        message: 'This completed trip will return to your active trips. Its collections, expenses and driver payments will remain unchanged.',
        actions: [
          { label: 'Keep completed', style: 'cancel' },
          { label: 'Reopen trip', onPress: () => { void persistTrip(amount); } },
        ],
      });
      return;
    }
    await persistTrip(amount);
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
          <ScreenHeader backHref="/(tabs)/trips" backLabel="Trips" eyebrow="OPERATIONS" title={isEditing ? 'Edit trip' : 'New trip'} subtitle={isEditing ? 'Update the journey details for this trip.' : 'Enter the journey, agreed freight and the driver assigned to this trip.'} />

        <View style={[styles.formCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <Text style={[styles.formTitle, { color: theme.text }]}>Trip details</Text>
          <FormField label="FROM" value={form.origin} onChangeText={(value) => updateForm('origin', value)} placeholder="e.g. Panipat" theme={theme} />
          <FormField label="TO" value={form.destination} onChangeText={(value) => updateForm('destination', value)} placeholder="e.g. Mumbai" theme={theme} />
          <DateField label="TRIP DATE" value={form.tripDate} onChange={(value) => updateForm('tripDate', value)} />
          {isEditing ? (
            <View style={styles.field}>
              <Text style={[styles.fieldLabel, { color: theme.muted }]}>TRIP STATUS</Text>
              <View style={styles.statusOptions}>
                {([
                  { value: 'scheduled', label: 'Scheduled' },
                  { value: 'in_progress', label: 'In progress' },
                  { value: 'completed', label: 'Completed' },
                ] as const).map((option) => {
                  const selected = tripStatus === option.value;
                  return (
                    <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected }}
                      onPress={() => setTripStatus(option.value)}
                      style={[styles.statusOption, { backgroundColor: selected ? theme.subtle : theme.input, borderColor: selected ? theme.primary : theme.line }]}>
                      <Text style={[styles.statusOptionText, { color: selected ? theme.primary : theme.text }]}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.formHint, { color: theme.faint }]}>Changing the trip date will not change its status.</Text>
            </View>
          ) : null}
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>TRIP CURRENCY</Text>
            {isEditing ? (
              <View style={[styles.driverDropdown, { backgroundColor: theme.subtle, borderColor: theme.line }]}>
                <Text style={[styles.driverDropdownValue, { color: theme.text }]}>{CURRENCY_LABELS[selectedCurrency]}</Text>
              </View>
            ) : (
              <>
                <Pressable accessibilityRole="button" onPress={() => setCurrencyOptionsVisible((open) => !open)} style={[styles.driverDropdown, { backgroundColor: theme.input, borderColor: theme.line }]}>
                  <Text style={[styles.driverDropdownValue, { color: theme.text }]}>{CURRENCY_LABELS[selectedCurrency]}</Text>
                  <SymbolView name={{ ios: currencyOptionsVisible ? 'chevron.up' : 'chevron.down', android: currencyOptionsVisible ? 'expand_less' : 'expand_more', web: currencyOptionsVisible ? 'expand_less' : 'expand_more' }} tintColor={theme.muted} size={18} />
                </Pressable>
                {currencyOptionsVisible ? <View style={[styles.driverOptions, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                  {SUPPORTED_CURRENCIES.map((currency) => <Pressable key={currency} accessibilityRole="button" onPress={() => {
                    updateForm('currencyCode', currency as CurrencyCode);
                    setCurrencyTouched(true);
                    setFreightText('');
                    setCurrencyOptionsVisible(false);
                  }} style={[styles.driverOption, { backgroundColor: form.currencyCode === currency ? theme.subtle : theme.surface, borderBottomColor: theme.line }]}>
                    <Text style={[styles.driverOptionName, { color: form.currencyCode === currency ? theme.primary : theme.text }]}>{CURRENCY_LABELS[currency]}</Text>
                  </Pressable>)}
                </View> : null}
              </>
            )}
            <Text style={[styles.formHint, { color: theme.faint }]}>{isEditing ? 'Trip currency stays fixed so existing collections and expenses keep their original currency.' : 'All collections, trip expenses and driver settlement entries for this trip use this currency.'}</Text>
          </View>
          <FormField label={`AGREED FREIGHT (${selectedCurrency})`} value={freightText} onChangeText={setFreightText} placeholder={selectedCurrency === 'JPY' ? 'e.g. 45000' : selectedCurrency === 'BHD' || selectedCurrency === 'KWD' ? 'e.g. 45000.125' : 'e.g. 45000.00'} keyboardType="decimal-pad" theme={theme} />
          <FormField label="NOTES · OPTIONAL" value={form.notes} onChangeText={(value) => updateForm('notes', value)} placeholder="Customer, load or other useful details" multiline theme={theme} />

          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>DRIVER</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose driver for this trip"
              accessibilityState={{ expanded: showDriverOptions }}
              onPress={() => setShowDriverOptions((visible) => !visible)}
              style={[styles.driverDropdown, { backgroundColor: theme.input, borderColor: theme.line }]}
            >
              <Text style={[form.driverId ? styles.driverDropdownValue : styles.driverDropdownPlaceholder, { color: form.driverId ? theme.text : theme.faint }]}>
                {drivers.find((driver) => driver.id === form.driverId)?.name ?? 'Choose a driver'}
              </Text>
              <SymbolView name={{ ios: showDriverOptions ? 'chevron.up' : 'chevron.down', android: showDriverOptions ? 'expand_less' : 'expand_more', web: showDriverOptions ? 'expand_less' : 'expand_more' }} tintColor={theme.primary} size={18} />
            </Pressable>
            {showDriverOptions ? (
              <View style={[styles.driverOptions, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                {drivers.length ? drivers.map((driver) => (
                  <Pressable
                    key={driver.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: form.driverId === driver.id }}
                    onPress={() => {
                      updateForm('driverId', driver.id);
                      setShowDriverOptions(false);
                    }}
                    style={[styles.driverOption, { backgroundColor: form.driverId === driver.id ? theme.subtle : theme.surface, borderBottomColor: theme.line }]}
                  >
                    <Text style={[styles.driverOptionName, { color: form.driverId === driver.id ? theme.primary : theme.text }]}>{driver.name}</Text>
                    {driver.phone ? <Text style={[styles.driverOptionPhone, { color: theme.faint }]}>{driver.phone}</Text> : null}
                  </Pressable>
                )) : (
                  <Text style={[styles.formHint, { color: theme.faint }]}>No drivers saved yet. Add a driver in Truck profile first.</Text>
                )}
              </View>
            ) : null}
          </View>
          <Text style={[styles.formHint, { color: theme.faint }]}>The selected driver is saved on this trip and will remain in its history.</Text>
          {loadError ? <Text style={[styles.errorText, { color: theme.danger }]}>{loadError}</Text> : null}
          {loadingDrivers ? <ActivityIndicator color={theme.primary} /> : null}
          <Pressable accessibilityRole="button" disabled={saving || loadingDrivers || Boolean(loadError)} onPress={() => void handleSaveTrip()} style={[styles.saveButton, (saving || loadingDrivers) && styles.disabledButton]}>
            <Text style={styles.saveButtonText}>{saving ? (isEditing ? 'Updating trip…' : 'Saving trip…') : (isEditing ? 'Save changes' : 'Save trip')}</Text>
          </Pressable>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) { return StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.page },
  content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 12 },
  backButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 5 },
  backText: { color: theme.primary, fontSize: 12, fontWeight: '800' },
  eyebrow: { color: theme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: theme.heading, fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: theme.muted, fontSize: 13, lineHeight: 20, marginBottom: 5 },
  formCard: { backgroundColor: theme.surface, borderRadius: 17, borderWidth: 1, borderColor: theme.line, padding: 15, gap: 13 },
  formTitle: { color: theme.text, fontSize: 16, fontWeight: '900' },
  field: { gap: 6 },
  statusOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  statusOption: { minHeight: 42, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 11, flexGrow: 1 },
  statusOptionText: { fontSize: 11, fontWeight: '800' },
  fieldLabel: { color: theme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  input: { minHeight: 48, borderWidth: 1, borderColor: theme.line, borderRadius: 11, paddingHorizontal: 12, color: theme.text, backgroundColor: theme.input, fontSize: 13 },
  multiline: { minHeight: 76, paddingTop: 12 },
  formHint: { color: theme.faint, fontSize: 10, lineHeight: 15 },
  driverDropdown: { minHeight: 48, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  driverDropdownValue: { fontSize: 13, fontWeight: '700' },
  driverDropdownPlaceholder: { fontSize: 13 },
  driverOptions: { borderWidth: 1, borderRadius: 11, overflow: 'hidden' },
  driverOption: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 9, justifyContent: 'center', borderBottomWidth: 1, gap: 2 },
  driverOptionName: { fontSize: 12, fontWeight: '800' },
  driverOptionNameSelected: { color: theme.primary },
  driverOptionPhone: { fontSize: 10 },
  saveButton: { minHeight: 48, justifyContent: 'center', backgroundColor: theme.success, paddingVertical: 15, borderRadius: 12, alignItems: 'center' },
  saveButtonText: { color: theme.primaryText, fontSize: 13, fontWeight: '900' },
  disabledButton: { opacity: 0.6 },
  errorText: { color: theme.danger, fontSize: 12, lineHeight: 18 },
});
}
