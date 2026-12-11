import { useCallback, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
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
import { SymbolView } from 'expo-symbols';
import { useSQLiteContext } from 'expo-sqlite';

import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';
import { useAuth } from '@/lib/auth';
import { getSupabaseClient } from '@/lib/supabase';
import { backupTruckProfileToCloud } from '@/lib/cloud-backup';
import { backupTripsToCloud } from '@/lib/trip-cloud-backup';
import { backupTripCollectionsToCloud } from '@/lib/collection-cloud-backup';
import { backupTripExpensesToCloud } from '@/lib/expense-cloud-backup';
import { backupDriverSettlementsToCloud } from '@/lib/driver-settlement-cloud-backup';
import {
  archiveDriver,
  createDriver,
  getTruckDriverProfile,
  listDrivers,
  saveTruckDriverProfile,
  updateDriver,
  type DriverRecord,
  type TruckDriverProfileInput,
} from '@/lib/database';

const emptyNewDriver = () => ({ name: '', phone: '', notes: '' });

const emptyForm: TruckDriverProfileInput = {
  registrationNumber: '',
  nickname: '',
  truckNotes: '',
  driverName: '',
  driverPhone: '',
  driverNotes: '',
};

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  optional = false,
  multiline = false,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  optional?: boolean;
  multiline?: boolean;
  keyboardType?: 'default' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}{optional ? ' · OPTIONAL' : ''}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#A0AAB7"
        style={[styles.input, multiline && styles.multiline]}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        maxLength={multiline ? 300 : 100}
      />
    </View>
  );
}

export default function TruckProfileScreen() {
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const { session } = useAuth();
  const [form, setForm] = useState<TruckDriverProfileInput>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [newDriver, setNewDriver] = useState(emptyNewDriver);
  const [savingNewDriver, setSavingNewDriver] = useState(false);
  const [editingDriverId, setEditingDriverId] = useState<string | null>(null);
  const [editingDriver, setEditingDriver] = useState(emptyNewDriver);
  const [savingDriverEdit, setSavingDriverEdit] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [cloudBackupLoading, setCloudBackupLoading] = useState(false);
  const [cloudBackupAt, setCloudBackupAt] = useState<string | null>(null);
  const [cloudBackupError, setCloudBackupError] = useState('');
  const [tripCloudBackupLoading, setTripCloudBackupLoading] = useState(false);
  const [tripCloudBackupAt, setTripCloudBackupAt] = useState<string | null>(null);
  const [tripCloudBackupError, setTripCloudBackupError] = useState('');
  const [collectionCloudBackupLoading, setCollectionCloudBackupLoading] = useState(false);
  const [collectionCloudBackupAt, setCollectionCloudBackupAt] = useState<string | null>(null);
  const [collectionCloudBackupError, setCollectionCloudBackupError] = useState('');
  const [expenseCloudBackupLoading, setExpenseCloudBackupLoading] = useState(false);
  const [expenseCloudBackupAt, setExpenseCloudBackupAt] = useState<string | null>(null);
  const [expenseCloudBackupError, setExpenseCloudBackupError] = useState('');
  const [settlementCloudBackupLoading, setSettlementCloudBackupLoading] = useState(false);
  const [settlementCloudBackupAt, setSettlementCloudBackupAt] = useState<string | null>(null);
  const [settlementCloudBackupError, setSettlementCloudBackupError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      Promise.all([
        getTruckDriverProfile(database),
        listDrivers(database),
        database.getFirstAsync<{ last_backup_at: string | null; last_trip_backup_at: string | null; last_collection_backup_at: string | null; last_expense_backup_at: string | null; last_driver_settlement_backup_at: string | null }>(
          'SELECT last_backup_at, last_trip_backup_at, last_collection_backup_at, last_expense_backup_at, last_driver_settlement_backup_at FROM cloud_backup_state WHERE id = 1',
        ),
      ])
        .then(([profile, driverRecords, backupState]) => {
          if (!active) return;
          setDrivers(driverRecords);
          setCloudBackupAt(backupState?.last_backup_at ?? null);
          setTripCloudBackupAt(backupState?.last_trip_backup_at ?? null);
          setCollectionCloudBackupAt(backupState?.last_collection_backup_at ?? null);
          setExpenseCloudBackupAt(backupState?.last_expense_backup_at ?? null);
          setSettlementCloudBackupAt(backupState?.last_driver_settlement_backup_at ?? null);
          if (profile) {
            setForm({
              registrationNumber: profile.registrationNumber,
              nickname: profile.nickname ?? '',
              truckNotes: profile.truckNotes ?? '',
              driverName: profile.driverName ?? '',
              driverPhone: profile.driverPhone ?? '',
              driverNotes: profile.driverNotes ?? '',
            });
            setSaved(true);
          } else {
            setForm(emptyForm);
            setSaved(false);
          }
          setLoadError('');
        })
        .catch((error: unknown) => {
          if (active) setLoadError(error instanceof Error ? error.message : 'Could not load the saved profile.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => { active = false; };
    }, [database]),
  );

  function updateField<K extends keyof TruckDriverProfileInput>(
    key: K,
    value: TruckDriverProfileInput[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
    setSaved(false);
  }

  async function handleSave() {
    if (!form.registrationNumber.trim() || !form.driverName.trim()) {
      showAlert({
        title: 'Details required',
        message: 'Enter the truck registration number and driver name.',
      });
      return;
    }

    setSaving(true);
    try {
      await saveTruckDriverProfile(database, form);
      const [normalized, driverRecords] = await Promise.all([
        getTruckDriverProfile(database),
        listDrivers(database),
      ]);
      setDrivers(driverRecords);
      if (normalized) {
        setForm({
          registrationNumber: normalized.registrationNumber,
          nickname: normalized.nickname ?? '',
          truckNotes: normalized.truckNotes ?? '',
          driverName: normalized.driverName ?? '',
          driverPhone: normalized.driverPhone ?? '',
          driverNotes: normalized.driverNotes ?? '',
        });
      }
      setSaved(true);
      showAlert({
        title: 'Profile saved',
        message: 'Truck and driver details are saved on this device. You can now add other drivers below.',
      });
    } catch (error) {
      showAlert({
        title: 'Could not save',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddDriver() {
    if (!newDriver.name.trim()) {
      showAlert({ title: 'Driver name required', message: 'Enter the new driver name.' });
      return;
    }

    setSavingNewDriver(true);
    try {
      await createDriver(database, newDriver);
      setDrivers(await listDrivers(database));
      setNewDriver(emptyNewDriver());
      setShowAddDriver(false);
      showAlert({ title: 'Driver added', message: 'This driver is now available in the trip driver dropdown.' });
    } catch (error) {
      showAlert({
        title: 'Could not add driver',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setSavingNewDriver(false);
    }
  }


  async function handleCloudBackup() {
    if (!session?.user.id) {
      showAlert({ title: 'Sign in required', message: 'Sign in to the owner account before backing up this profile.' });
      return;
    }
    if (!saved || !form.registrationNumber.trim()) {
      showAlert({ title: 'Save profile first', message: 'Save the truck profile on this device before starting cloud backup.' });
      return;
    }

    setCloudBackupLoading(true);
    setCloudBackupError('');
    try {
      const result = await backupTruckProfileToCloud(database, getSupabaseClient(), session.user.id);
      setCloudBackupAt(result.backedUpAt);
      showAlert({
        title: 'Cloud backup complete',
        message: `Truck backed up. ${result.driversBackedUp} driver record(s) backed up, including ${result.archivedDriversBackedUp} archived. Trip records and financial records have separate backup actions below.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Cloud backup could not be completed.';
      setCloudBackupError(message);
      showAlert({ title: 'Cloud backup paused', message });
    } finally {
      setCloudBackupLoading(false);
    }
  }

  async function handleTripCloudBackup() {
    if (!session?.user.id) {
      showAlert({ title: 'Sign in required', message: 'Sign in to the owner account before backing up trips.' });
      return;
    }

    setTripCloudBackupLoading(true);
    setTripCloudBackupError('');
    try {
      const result = await backupTripsToCloud(database, getSupabaseClient(), session.user.id);
      setTripCloudBackupAt(result.backedUpAt);
      showAlert({
        title: 'Trip backup complete',
        message: `${result.tripsBackedUp} trip record(s) backed up. Freight collections, expenses and driver settlements have separate backup actions below.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Trip backup could not be completed.';
      setTripCloudBackupError(message);
      showAlert({ title: 'Trip backup paused', message });
    } finally {
      setTripCloudBackupLoading(false);
    }
  }

  async function handleCollectionCloudBackup() {
    if (!session?.user.id) {
      showAlert({ title: 'Sign in required', message: 'Sign in to the owner account before backing up collections.' });
      return;
    }

    setCollectionCloudBackupLoading(true);
    setCollectionCloudBackupError('');
    try {
      const result = await backupTripCollectionsToCloud(database, getSupabaseClient(), session.user.id);
      setCollectionCloudBackupAt(result.backedUpAt);
      showAlert({
        title: 'Freight collection backup complete',
        message: `${result.collectionsBackedUp} collection receipt(s) backed up. Amounts and advance/subsequent types remain separate. Any cloud-side void status is preserved. Expenses and driver settlements have separate backup actions.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Collection backup could not be completed.';
      setCollectionCloudBackupError(message);
      showAlert({ title: 'Collection backup paused', message });
    } finally {
      setCollectionCloudBackupLoading(false);
    }
  }

  async function handleExpenseCloudBackup() {
    if (!session?.user.id) {
      showAlert({ title: 'Sign in required', message: 'Sign in to the owner account before backing up trip expenses.' });
      return;
    }

    setExpenseCloudBackupLoading(true);
    setExpenseCloudBackupError('');
    try {
      const result = await backupTripExpensesToCloud(database, getSupabaseClient(), session.user.id);
      setExpenseCloudBackupAt(result.backedUpAt);
      showAlert({
        title: 'Trip expense backup complete',
        message: `${result.expensesBackedUp} trip expense record(s) backed up to the separate expense ledger. Cloud-side voids are preserved. Freight collections and driver settlements are separate and are not included in this action.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Trip expense backup could not be completed.';
      setExpenseCloudBackupError(message);
      showAlert({ title: 'Expense backup paused', message });
    } finally {
      setExpenseCloudBackupLoading(false);
    }
  }

  async function handleSettlementCloudBackup() {
    if (!session?.user.id) {
      showAlert({ title: 'Sign in required', message: 'Sign in to the owner account before backing up driver settlements and payments.' });
      return;
    }

    setSettlementCloudBackupLoading(true);
    setSettlementCloudBackupError('');
    try {
      const result = await backupDriverSettlementsToCloud(database, getSupabaseClient(), session.user.id);
      setSettlementCloudBackupAt(result.backedUpAt);
      showAlert({
        title: 'Driver settlement backup complete',
        message: `${result.settlementsBackedUp} driver payment obligation(s) and ${result.paymentsBackedUp} actual payment record(s) backed up. Partial payments remain separate entries. Cloud-side voids are preserved.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Driver settlement backup could not be completed.';
      setSettlementCloudBackupError(message);
      showAlert({ title: 'Driver settlement backup paused', message });
    } finally {
      setSettlementCloudBackupLoading(false);
    }
  }

  function startEditingDriver(driver: DriverRecord) {
    setEditingDriverId(driver.id);
    setEditingDriver({ name: driver.name, phone: driver.phone ?? '', notes: driver.notes ?? '' });
    setShowAddDriver(false);
  }

  async function handleSaveDriverEdit() {
    if (!editingDriverId) return;
    if (!editingDriver.name.trim()) {
      showAlert({ title: 'Driver name required', message: 'Enter the driver name.' });
      return;
    }
    setSavingDriverEdit(true);
    try {
      await updateDriver(database, editingDriverId, editingDriver);
      setDrivers(await listDrivers(database));
      setEditingDriverId(null);
      setEditingDriver(emptyNewDriver());
      showAlert({ title: 'Driver updated', message: 'Driver details have been updated.' });
    } catch (error) {
      showAlert({ title: 'Could not update driver', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSavingDriverEdit(false);
    }
  }

  function confirmRemoveDriver(driver: DriverRecord) {
    Alert.alert(
      'Remove driver?',
      `${driver.name} will be removed from the active driver list. Existing trips and assignment history will be preserved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await archiveDriver(database, driver.id);
                setDrivers(await listDrivers(database));
                if (editingDriverId === driver.id) setEditingDriverId(null);
                showAlert({ title: 'Driver removed', message: 'The driver is no longer available for new trip selection. Existing records are preserved.' });
              } catch (error) {
                showAlert({ title: 'Could not remove driver', message: error instanceof Error ? error.message : 'Please try again.' });
              }
            })();
          },
        },
      ],
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backButton}>
          <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor="#315F91" size={18} />
          <Text style={styles.backText}>Settings</Text>
        </Pressable>

        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <SymbolView name={{ ios: 'truck.box.fill', android: 'local_shipping', web: 'local_shipping' }} tintColor="#315F91" size={27} />
          </View>
          <Text style={styles.eyebrow}>VEHICLE & DRIVER</Text>
          <Text style={styles.title}>Truck profile</Text>
          <Text style={styles.subtitle}>Save your truck details and keep every driver available for trip assignment.</Text>
        </View>

        {loadError ? <Text style={styles.errorText}>{loadError}</Text> : null}

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color="#315F91" />
            <Text style={styles.loadingText}>Loading truck profile…</Text>
          </View>
        ) : (
          <>
            <View style={styles.formCard}>
              <View style={styles.sectionHeading}>
                <SymbolView name={{ ios: 'truck.box', android: 'local_shipping', web: 'local_shipping' }} tintColor="#315F91" size={20} />
                <View style={styles.sectionHeadingText}>
                  <Text style={styles.sectionTitle}>Truck details</Text>
                  <Text style={styles.sectionSubtitle}>Vehicle identification and notes</Text>
                </View>
              </View>
              <Field
                label="Registration number"
                value={form.registrationNumber}
                onChangeText={(value) => updateField('registrationNumber', value)}
                placeholder="e.g. HR 00 AB 1234"
                autoCapitalize="characters"
              />
              <Field
                label="Truck nickname"
                value={form.nickname}
                onChangeText={(value) => updateField('nickname', value)}
                placeholder="e.g. The blue truck"
                optional
              />
              <Field
                label="Truck notes"
                value={form.truckNotes}
                onChangeText={(value) => updateField('truckNotes', value)}
                placeholder="Useful operational details about this vehicle"
                optional
                multiline
              />
            </View>

            <View style={styles.formCard}>
              <View style={styles.sectionHeading}>
                <SymbolView name={{ ios: 'person.crop.circle.fill', android: 'person', web: 'person' }} tintColor="#315F91" size={20} />
                <View style={styles.sectionHeadingText}>
                  <Text style={styles.sectionTitle}>Driver details</Text>
                  <Text style={styles.sectionSubtitle}>Primary driver assigned to this truck</Text>
                </View>
              </View>
              <Field
                label="Driver name"
                value={form.driverName}
                onChangeText={(value) => updateField('driverName', value)}
                placeholder="Enter driver's name"
                autoCapitalize="words"
              />
              <Field
                label="Phone number"
                value={form.driverPhone}
                onChangeText={(value) => updateField('driverPhone', value)}
                placeholder="Optional phone number"
                optional
                keyboardType="phone-pad"
                autoCapitalize="none"
              />
              <Field
                label="Driver notes"
                value={form.driverNotes}
                onChangeText={(value) => updateField('driverNotes', value)}
                placeholder="Optional notes"
                optional
                multiline
              />
              <Text style={styles.driverProfileHint}>This section edits the primary driver details. Add other drivers below; each trip can use a different saved driver.</Text>
            </View>

            <View style={styles.formCard}>
              <View style={styles.sectionHeading}>
                <SymbolView name={{ ios: 'person.2.fill', android: 'groups', web: 'groups' }} tintColor="#315F91" size={20} />
                <View style={styles.sectionHeadingText}>
                  <Text style={styles.sectionTitle}>Saved drivers</Text>
                  <Text style={styles.sectionSubtitle}>Select one of these drivers when creating a trip</Text>
                </View>
              </View>
              {drivers.length ? drivers.map((driver) => (
                <View key={driver.id} style={styles.driverEntry}>
                  <View style={styles.driverRow}>
                    <View style={styles.driverAvatar}>
                      <SymbolView name={{ ios: 'person.fill', android: 'person', web: 'person' }} tintColor="#315F91" size={16} />
                    </View>
                    <View style={styles.driverRowText}>
                      <Text style={styles.driverName}>{driver.name}</Text>
                      {driver.phone ? <Text style={styles.driverMeta}>{driver.phone}</Text> : null}
                      {driver.notes ? <Text style={styles.driverMeta}>{driver.notes}</Text> : null}
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${driver.name}`} onPress={() => startEditingDriver(driver)} style={styles.driverAction}>
                      <Text style={styles.driverEditText}>Edit</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${driver.name}`} onPress={() => confirmRemoveDriver(driver)} style={styles.driverAction}>
                      <Text style={styles.driverDeleteText}>Remove</Text>
                    </Pressable>
                  </View>
                  {editingDriverId === driver.id ? (
                    <View style={styles.addDriverForm}>
                      <Text style={styles.addDriverHeading}>Edit driver details</Text>
                      <Field label="Driver name" value={editingDriver.name} onChangeText={(value) => setEditingDriver((current) => ({ ...current, name: value }))} placeholder="Enter driver's name" autoCapitalize="words" />
                      <Field label="Phone number" value={editingDriver.phone} onChangeText={(value) => setEditingDriver((current) => ({ ...current, phone: value }))} placeholder="Optional phone number" optional keyboardType="phone-pad" autoCapitalize="none" />
                      <Field label="Driver notes" value={editingDriver.notes} onChangeText={(value) => setEditingDriver((current) => ({ ...current, notes: value }))} placeholder="Optional notes" optional multiline />
                      <View style={styles.driverEditActions}>
                        <Pressable accessibilityRole="button" disabled={savingDriverEdit} onPress={() => setEditingDriverId(null)} style={styles.cancelDriverButton}>
                          <Text style={styles.cancelDriverText}>Cancel</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" disabled={savingDriverEdit} onPress={() => void handleSaveDriverEdit()} style={[styles.saveButton, savingDriverEdit && styles.saveButtonDisabled]}>
                          <Text style={styles.saveButtonText}>{savingDriverEdit ? 'Saving…' : 'Save driver'}</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              )) : <Text style={styles.driverProfileHint}>Save the truck profile first to add your first driver.</Text>}
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowAddDriver((visible) => !visible)}
                style={styles.addDriverButton}
              >
                <Text style={styles.addDriverButtonText}>{showAddDriver ? 'Cancel adding driver' : '+ Add another driver'}</Text>
              </Pressable>
              {showAddDriver ? (
                <View style={styles.addDriverForm}>
                  <Text style={styles.addDriverHeading}>New driver details</Text>
                  <Field label="Driver name" value={newDriver.name} onChangeText={(value) => setNewDriver((current) => ({ ...current, name: value }))} placeholder="Enter driver's name" autoCapitalize="words" />
                  <Field label="Phone number" value={newDriver.phone} onChangeText={(value) => setNewDriver((current) => ({ ...current, phone: value }))} placeholder="Optional phone number" optional keyboardType="phone-pad" autoCapitalize="none" />
                  <Field label="Driver notes" value={newDriver.notes} onChangeText={(value) => setNewDriver((current) => ({ ...current, notes: value }))} placeholder="Optional notes" optional multiline />
                  <Pressable accessibilityRole="button" disabled={savingNewDriver || !form.registrationNumber.trim()} onPress={() => void handleAddDriver()} style={[styles.saveButton, (savingNewDriver || !form.registrationNumber.trim()) && styles.saveButtonDisabled]}>
                    <Text style={styles.saveButtonText}>{savingNewDriver ? 'Adding driver…' : 'Save new driver'}</Text>
                  </Pressable>
                  {!form.registrationNumber.trim() ? <Text style={styles.driverProfileHint}>Save the truck profile before adding another driver.</Text> : null}
                </View>
              ) : null}
            </View>

            <View style={styles.formCard}>
              <View style={styles.sectionHeading}>
                <SymbolView name={{ ios: 'icloud.and.arrow.up.fill', android: 'cloud_upload', web: 'cloud_upload' }} tintColor="#315F91" size={20} />
                <View style={styles.sectionHeadingText}>
                  <Text style={styles.sectionTitle}>Cloud backup</Text>
                  <Text style={styles.sectionSubtitle}>Copy this truck and its driver register to your owner account</Text>
                </View>
              </View>
              <Text style={styles.driverProfileHint}>
                This is a manual, one-way backup. It does not upload trips, collections, expenses or driver payments. Changes made in the web register are not downloaded to this device; conflicting edits pause backup instead of overwriting records.
              </Text>
              {cloudBackupAt ? (
                <Text style={styles.savedText}>Last successful backup: {new Date(cloudBackupAt).toLocaleString()}</Text>
              ) : (
                <Text style={styles.unsavedText}>Not backed up to your account yet</Text>
              )}
              {cloudBackupError ? <Text style={styles.errorText}>{cloudBackupError}</Text> : null}
              <Pressable
                accessibilityRole="button"
                disabled={cloudBackupLoading || !saved || !session?.user.id}
                onPress={() => void handleCloudBackup()}
                style={[styles.saveButton, (cloudBackupLoading || !saved || !session?.user.id) && styles.saveButtonDisabled]}
              >
                <Text style={styles.saveButtonText}>{cloudBackupLoading ? 'Backing up…' : cloudBackupAt ? 'Back up latest changes' : 'Back up to cloud'}</Text>
              </Pressable>
              {!saved ? <Text style={styles.driverProfileHint}>Save your local changes before backing up.</Text> : null}
              <View style={{ height: 1, backgroundColor: '#E8EDF2' }} />
              <Text style={styles.sectionTitle}>Trip records</Text>
              <Text style={styles.driverProfileHint}>
                Back up trip details and their original vehicle/driver links. This does not upload freight collections, operating expenses or driver payment records. Complete the truck and driver backup above first.
              </Text>
              {tripCloudBackupAt ? (
                <Text style={styles.savedText}>Last trip backup: {new Date(tripCloudBackupAt).toLocaleString()}</Text>
              ) : (
                <Text style={styles.unsavedText}>Trip records not backed up yet</Text>
              )}
              {tripCloudBackupError ? <Text style={styles.errorText}>{tripCloudBackupError}</Text> : null}
              <Pressable
                accessibilityRole="button"
                disabled={tripCloudBackupLoading || !session?.user.id}
                onPress={() => void handleTripCloudBackup()}
                style={[styles.saveButton, (tripCloudBackupLoading || !session?.user.id) && styles.saveButtonDisabled]}
              >
                <Text style={styles.saveButtonText}>{tripCloudBackupLoading ? 'Backing up trips…' : tripCloudBackupAt ? 'Back up latest trips' : 'Back up trips to cloud'}</Text>
              </Pressable>
              <View style={{ height: 1, backgroundColor: '#E8EDF2' }} />
              <Text style={styles.sectionTitle}>Freight collections</Text>
              <Text style={styles.driverProfileHint}>
                Back up customer cash receipts after backing up the truck, drivers and trip records. Advances and later collections remain separate entries. Cloud-side voids are preserved; this action never deletes or unvoids a receipt. Expenses and driver payments are separate and are not included.
              </Text>
              {collectionCloudBackupAt ? (
                <Text style={styles.savedText}>Last collection backup: {new Date(collectionCloudBackupAt).toLocaleString()}</Text>
              ) : (
                <Text style={styles.unsavedText}>Freight collections not backed up yet</Text>
              )}
              {collectionCloudBackupError ? <Text style={styles.errorText}>{collectionCloudBackupError}</Text> : null}
              <Pressable
                accessibilityRole="button"
                disabled={collectionCloudBackupLoading || !session?.user.id}
                onPress={() => void handleCollectionCloudBackup()}
                style={[styles.saveButton, (collectionCloudBackupLoading || !session?.user.id) && styles.saveButtonDisabled]}
              >
                <Text style={styles.saveButtonText}>{collectionCloudBackupLoading ? 'Backing up collections…' : collectionCloudBackupAt ? 'Back up latest collections' : 'Back up collections to cloud'}</Text>
              </Pressable>
              <View style={{ height: 1, backgroundColor: '#E8EDF2' }} />
              <Text style={styles.sectionTitle}>Trip expenses</Text>
              <Text style={styles.driverProfileHint}>
                Back up diesel, tolls, driver allowance, food, loading/unloading, repairs and other trip costs after backing up the truck, drivers and trips. Expenses stay separate from customer freight collections and driver trip payments. Existing cloud voids are preserved; edits or deletions made locally after backup pause the operation.
              </Text>
              {expenseCloudBackupAt ? (
                <Text style={styles.savedText}>Last expense backup: {new Date(expenseCloudBackupAt).toLocaleString()}</Text>
              ) : (
                <Text style={styles.unsavedText}>Trip expenses not backed up yet</Text>
              )}
              {expenseCloudBackupError ? <Text style={styles.errorText}>{expenseCloudBackupError}</Text> : null}
              <Pressable
                accessibilityRole="button"
                disabled={expenseCloudBackupLoading || !session?.user.id}
                onPress={() => void handleExpenseCloudBackup()}
                style={[styles.saveButton, (expenseCloudBackupLoading || !session?.user.id) && styles.saveButtonDisabled]}
              >
                <Text style={styles.saveButtonText}>{expenseCloudBackupLoading ? 'Backing up expenses…' : expenseCloudBackupAt ? 'Back up latest expenses' : 'Back up expenses to cloud'}</Text>
              </Pressable>
              <View style={{ height: 1, backgroundColor: '#E8EDF2' }} />
              <Text style={styles.sectionTitle}>Driver settlements and payments</Text>
              <Text style={styles.driverProfileHint}>
                Back up the agreed driver payment due first, then each actual payment as a separate entry. Partial payments remain separate and the outstanding balance is not overwritten. Requires the truck, driver register and trip records to be backed up first. Cloud-side voids are preserved; local edits or deletions after backup pause the operation.
              </Text>
              {settlementCloudBackupAt ? (
                <Text style={styles.savedText}>Last driver settlement backup: {new Date(settlementCloudBackupAt).toLocaleString()}</Text>
              ) : (
                <Text style={styles.unsavedText}>Driver settlements and payments not backed up yet</Text>
              )}
              {settlementCloudBackupError ? <Text style={styles.errorText}>{settlementCloudBackupError}</Text> : null}
              <Pressable
                accessibilityRole="button"
                disabled={settlementCloudBackupLoading || !session?.user.id}
                onPress={() => void handleSettlementCloudBackup()}
                style={[styles.saveButton, (settlementCloudBackupLoading || !session?.user.id) && styles.saveButtonDisabled]}
              >
                <Text style={styles.saveButtonText}>{settlementCloudBackupLoading ? 'Backing up driver settlements…' : settlementCloudBackupAt ? 'Back up latest driver settlements' : 'Back up driver settlements to cloud'}</Text>
              </Pressable>
            </View>

            <View style={styles.footer}>
              <View style={styles.saveStatus}>
                <SymbolView
                  name={{ ios: saved ? 'checkmark.circle.fill' : 'pencil.circle.fill', android: saved ? 'check_circle' : 'edit', web: saved ? 'check_circle' : 'edit' }}
                  tintColor={saved ? '#23734F' : '#9A6A24'}
                  size={17}
                />
                <Text style={saved ? styles.savedText : styles.unsavedText}>
                  {saved ? 'Saved on this device' : 'Unsaved changes'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={handleSave}
                style={[styles.saveButton, saving && styles.saveButtonDisabled]}
              >
                <Text style={styles.saveButtonText}>{saving ? 'Saving…' : saved ? 'Save changes' : 'Save profile'}</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  content: { padding: 20, paddingTop: 18, paddingBottom: 40, gap: 14 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 38, alignSelf: 'flex-start', paddingRight: 12 },
  backText: { color: '#315F91', fontSize: 12, fontWeight: '800' },
  hero: { alignItems: 'flex-start', gap: 7, paddingTop: 5, paddingBottom: 5 },
  heroIcon: { width: 54, height: 54, borderRadius: 16, backgroundColor: '#E7F0F9', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  eyebrow: { color: '#8290A3', fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: '#14243A', fontSize: 27, fontWeight: '900', letterSpacing: -0.5 },
  subtitle: { color: '#718096', fontSize: 12, lineHeight: 19 },
  errorText: { color: '#A52D2D', fontSize: 12, lineHeight: 18 },
  loading: { padding: 30, alignItems: 'center', gap: 10 },
  loadingText: { color: '#718096', fontSize: 12 },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 17, borderWidth: 1, borderColor: '#E5EAF0', padding: 16, gap: 15 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 2 },
  sectionHeadingText: { flex: 1, gap: 3 },
  sectionTitle: { color: '#24364D', fontSize: 15, fontWeight: '900' },
  sectionSubtitle: { color: '#8A97A8', fontSize: 10 },
  field: { gap: 6 },
  label: { color: '#53657A', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  input: { minHeight: 47, borderWidth: 1, borderColor: '#E1E7EE', borderRadius: 11, paddingHorizontal: 12, color: '#1D3048', backgroundColor: '#FBFCFD', fontSize: 13 },
  multiline: { minHeight: 76, paddingTop: 12 },
  driverProfileHint: { color: '#8290A3', fontSize: 10, lineHeight: 15 },
  driverEntry: { gap: 8, borderBottomWidth: 1, borderBottomColor: '#EEF1F5', paddingBottom: 10 },
  driverRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  driverAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#E7F0F9', alignItems: 'center', justifyContent: 'center' },
  driverRowText: { flex: 1, gap: 2 },
  driverName: { color: '#34475E', fontSize: 12, fontWeight: '800' },
  driverMeta: { color: '#8290A3', fontSize: 10, lineHeight: 14 },
  driverAction: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 7 },
  driverEditText: { color: '#315F91', fontSize: 10, fontWeight: '900' },
  driverDeleteText: { color: '#B23B3B', fontSize: 10, fontWeight: '900' },
  driverEditActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cancelDriverButton: { minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  cancelDriverText: { color: '#53657A', fontSize: 11, fontWeight: '800' },
  addDriverButton: { minHeight: 44, borderRadius: 10, backgroundColor: '#EEF3F8', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  addDriverButtonText: { color: '#315F91', fontSize: 11, fontWeight: '900' },
  addDriverForm: { gap: 12, borderWidth: 1, borderColor: '#E7EDF3', borderRadius: 12, padding: 12, backgroundColor: '#F8FAFC' },
  addDriverHeading: { color: '#24364D', fontSize: 13, fontWeight: '900' },
  footer: { gap: 12 },
  saveStatus: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  savedText: { color: '#327052', fontSize: 11, fontWeight: '700' },
  unsavedText: { color: '#8A6A35', fontSize: 11, fontWeight: '700' },
  saveButton: { backgroundColor: '#244C75', minHeight: 49, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: 12 },
  saveButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  saveButtonDisabled: { opacity: 0.6 },
});
