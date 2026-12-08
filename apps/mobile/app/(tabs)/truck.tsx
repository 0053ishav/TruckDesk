import { useEffect, useState } from 'react';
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

import {
  getTruckDriverProfile,
  saveTruckDriverProfile,
  type TruckDriverProfileInput,
} from '@/lib/database';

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
      <Text style={styles.label}>
        {label}{optional ? ' · OPTIONAL' : ''}
      </Text>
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

export default function TruckScreen() {
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const [form, setForm] = useState<TruckDriverProfileInput>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [showProfileEditor, setShowProfileEditor] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const profile = await getTruckDriverProfile(database);
        if (!active || !profile) return;

        setForm({
          registrationNumber: profile.registrationNumber,
          nickname: profile.nickname ?? '',
          truckNotes: profile.truckNotes ?? '',
          driverName: profile.driverName ?? '',
          driverPhone: profile.driverPhone ?? '',
          driverNotes: profile.driverNotes ?? '',
        });
        setSaved(true);
      } catch {
        if (active) setLoadError('Could not load the saved profile. Please restart the app and try again.');
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, [database]);

  function updateField<K extends keyof TruckDriverProfileInput>(
    key: K,
    value: TruckDriverProfileInput[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
    setSaved(false);
  }

  async function handleSave() {
    if (!form.registrationNumber.trim() || !form.driverName.trim()) {
      showAlert({ title: 'Details required', message: 'Enter the truck registration number and driver name.' });
      return;
    }

    setSaving(true);
    try {
      await saveTruckDriverProfile(database, form);
      const normalized = await getTruckDriverProfile(database);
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
      setShowProfileEditor(false);
      showAlert({ title: 'Profile saved', message: 'Truck and driver details are saved on this device.' });
    } catch (error) {
      showAlert({
        title: 'Could not save',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  }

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
        <Text style={styles.eyebrow}>TRUCK DESK</Text>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>
          Manage your vehicle, driver and app information from one place.
        </Text>

        {loadError ? <Text style={styles.errorText}>{loadError}</Text> : null}

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color="#315F91" />
            <Text style={styles.loadingText}>Loading your settings…</Text>
          </View>
        ) : (
          <>
            <View style={styles.section}>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionIcon}>🚚</Text>
                <View style={styles.sectionHeadingText}>
                  <Text style={styles.sectionTitle}>Truck & driver profile</Text>
                  <Text style={styles.sectionSubtitle}>Your fleet identity and assigned driver</Text>
                </View>
                <View style={styles.statusTag}>
                  <Text style={styles.statusTagText}>{saved ? 'SAVED' : 'SETUP'}</Text>
                </View>
              </View>

              {saved ? (
                <View style={styles.profileSummary}>
                  <Text style={styles.profileRegistration}>{form.registrationNumber}</Text>
                  {form.nickname ? <Text style={styles.profileNickname}>{form.nickname}</Text> : null}
                  <View style={styles.profileDivider} />
                  <Text style={styles.profileMetaLabel}>ASSIGNED DRIVER</Text>
                  <Text style={styles.profileDriver}>{form.driverName}</Text>
                  {form.driverPhone ? <Text style={styles.profilePhone}>{form.driverPhone}</Text> : null}
                </View>
              ) : (
                <Text style={styles.rowDescription}>
                  Add your truck registration and assigned driver to get started.
                </Text>
              )}

              <Pressable
                accessibilityRole="button"
                onPress={() => setShowProfileEditor((visible) => !visible)}
                style={styles.primaryOutlineButton}
              >
                <Text style={styles.primaryOutlineText}>
                  {showProfileEditor ? 'Close profile editor' : saved ? 'Edit truck & driver profile' : 'Add truck profile'}
                </Text>
              </Pressable>

              {showProfileEditor ? (
                <>
                  <View style={styles.profileEditorDivider} />
                  <View style={styles.sectionHeading}>
                    <Text style={styles.sectionIcon}>🚛</Text>
                    <View style={styles.sectionHeadingText}>
                      <Text style={styles.sectionTitle}>Truck details</Text>
                      <Text style={styles.sectionSubtitle}>Basic vehicle information</Text>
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
                    placeholder="Any useful operational details"
                    optional
                    multiline
                  />

                  <View style={styles.profileEditorDivider} />
                  <View style={styles.sectionHeading}>
                    <Text style={styles.sectionIcon}>👤</Text>
                    <View style={styles.sectionHeadingText}>
                      <Text style={styles.sectionTitle}>Driver details</Text>
                      <Text style={styles.sectionSubtitle}>Basic contact information only</Text>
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

                  <View style={styles.saveRow}>
                    <View style={styles.saveStatus}>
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
                      <Text style={styles.saveButtonText}>
                        {saving ? 'Saving…' : saved ? 'Save changes' : 'Save profile'}
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
            </View>

            <View style={styles.settingsGroup}>
              <Text style={styles.groupTitle}>PREFERENCES</Text>
              <View style={styles.settingsRow}>
                <Text style={styles.rowIcon}>🌐</Text>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Language</Text>
                  <Text style={styles.rowDescription}>English is active · Hindi is planned</Text>
                </View>
                <Text style={styles.rowValue}>EN</Text>
              </View>
              <View style={styles.settingsRow}>
                <Text style={styles.rowIcon}>🎨</Text>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Appearance</Text>
                  <Text style={styles.rowDescription}>Truck Desk light theme</Text>
                </View>
                <Text style={styles.rowValue}>LIGHT</Text>
              </View>
            </View>

            <View style={styles.settingsGroup}>
              <Text style={styles.groupTitle}>VEHICLE MANAGEMENT</Text>
              <View style={styles.settingsRow}>
                <Text style={styles.rowIcon}>📄</Text>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Documents & compliance</Text>
                  <Text style={styles.rowDescription}>RC, insurance, fitness, permit and PUC records</Text>
                </View>
                <Text style={styles.plannedTag}>PLANNED</Text>
              </View>
              <View style={styles.settingsRow}>
                <Text style={styles.rowIcon}>🛠️</Text>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Maintenance</Text>
                  <Text style={styles.rowDescription}>Service history, costs and next service reminders</Text>
                </View>
                <Text style={styles.plannedTag}>PLANNED</Text>
              </View>
            </View>

            <View style={styles.settingsGroup}>
              <Text style={styles.groupTitle}>DATA & PRIVACY</Text>
              <View style={styles.settingsRow}>
                <Text style={styles.rowIcon}>📱</Text>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Storage location</Text>
                  <Text style={styles.rowDescription}>Your records are stored locally on this device</Text>
                </View>
                <Text style={styles.rowValue}>LOCAL</Text>
              </View>
              <View style={styles.warningCard}>
                <Text style={styles.warningTitle}>Backup is not available yet</Text>
                <Text style={styles.warningText}>
                  Records are not synced or backed up to an account. Keep another copy of important business records. Cloud backup and restore must be added before this app is used as the only record system.
                </Text>
              </View>
              <View style={styles.privacyCard}>
                <Text style={styles.privacyTitle}>Keep sensitive documents out</Text>
                <Text style={styles.privacyText}>
                  Do not enter Aadhaar details, licence images, passwords or other identity documents in this prototype.
                </Text>
              </View>
            </View>

            <View style={styles.settingsGroup}>
              <Text style={styles.groupTitle}>ABOUT</Text>
              <View style={styles.settingsRow}>
                <Text style={styles.rowIcon}>🚚</Text>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Truck Desk</Text>
                  <Text style={styles.rowDescription}>Truck operations and trip finance records</Text>
                </View>
                <Text style={styles.rowValue}>MVP</Text>
              </View>
              <Text style={styles.aboutNote}>
                Built for owner-operated transport businesses. Financial figures are based on information entered by the owner and are not audited accounts or official compliance status.
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 14 },
  eyebrow: { color: '#8290A3', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#14243A', fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: '#718096', fontSize: 13, lineHeight: 20, marginBottom: 2 },
  localWarning: { backgroundColor: '#FFF6E8', borderColor: '#F2D7A8', borderWidth: 1, borderRadius: 14, padding: 14, gap: 5 },
  warningTitle: { color: '#80551B', fontSize: 11, fontWeight: '900' },
  warningText: { color: '#805F32', fontSize: 10, lineHeight: 16 },
  errorText: { color: '#A52D2D', fontSize: 12, lineHeight: 18 },
  loading: { padding: 30, alignItems: 'center', gap: 10 },
  loadingText: { color: '#718096', fontSize: 12 },
  section: { backgroundColor: '#FFFFFF', borderRadius: 17, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, gap: 13 },
  settingsGroup: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', paddingHorizontal: 14, paddingVertical: 12, gap: 0 },
  groupTitle: { color: '#8290A3', fontSize: 9, fontWeight: '900', letterSpacing: 1.2, marginBottom: 5 },
  settingsRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 64, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F0F2F5' },
  rowIcon: { width: 30, textAlign: 'center', fontSize: 19 },
  rowContent: { flex: 1, gap: 3 },
  rowTitle: { color: '#24364D', fontSize: 12, fontWeight: '800' },
  rowDescription: { color: '#8491A1', fontSize: 10, lineHeight: 15 },
  rowValue: { color: '#718096', fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  plannedTag: { color: '#8A6A35', backgroundColor: '#FFF6E8', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 5, fontSize: 8, fontWeight: '900' },
  statusTag: { backgroundColor: '#EEF3F8', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5 },
  statusTagText: { color: '#315F91', fontSize: 8, fontWeight: '900' },
  profileSummary: { backgroundColor: '#F7F9FC', borderRadius: 12, padding: 13, gap: 4 },
  profileRegistration: { color: '#172B43', fontSize: 18, fontWeight: '900', letterSpacing: 0.3 },
  profileNickname: { color: '#718096', fontSize: 11 },
  profileDivider: { height: 1, backgroundColor: '#E7ECF2', marginVertical: 7 },
  profileMetaLabel: { color: '#8995A5', fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  profileDriver: { color: '#24364D', fontSize: 13, fontWeight: '800' },
  profilePhone: { color: '#718096', fontSize: 10 },
  primaryOutlineButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#C9D6E4', backgroundColor: '#F7F9FC', borderRadius: 11, paddingHorizontal: 12 },
  primaryOutlineText: { color: '#244C75', fontSize: 11, fontWeight: '900' },
  profileEditorDivider: { height: 1, backgroundColor: '#E9EDF2', marginVertical: 3 },
  warningCard: { backgroundColor: '#FFF6E8', borderColor: '#F2D7A8', borderWidth: 1, borderRadius: 12, padding: 12, gap: 5, marginTop: 9 },
  privacyCard: { backgroundColor: '#F7F9FC', borderRadius: 12, padding: 12, gap: 5, marginTop: 9 },
  aboutNote: { color: '#7D8999', fontSize: 10, lineHeight: 16, paddingTop: 9 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 2 },
  sectionIcon: { fontSize: 22, width: 38, textAlign: 'center' },
  sectionHeadingText: { flex: 1, gap: 3 },
  sectionTitle: { color: '#24364D', fontSize: 15, fontWeight: '900' },
  sectionSubtitle: { color: '#8A97A8', fontSize: 10 },
  field: { gap: 6 },
  label: { color: '#53657A', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  input: { minHeight: 47, borderWidth: 1, borderColor: '#E1E7EE', borderRadius: 11, paddingHorizontal: 12, color: '#1D3048', backgroundColor: '#FBFCFD', fontSize: 13 },
  multiline: { minHeight: 76, paddingTop: 12 },
  privacyNote: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, gap: 5, borderWidth: 1, borderColor: '#E9EDF2' },
  privacyTitle: { color: '#24364D', fontSize: 11, fontWeight: '900' },
  privacyText: { color: '#7D8999', fontSize: 10, lineHeight: 16 },
  saveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 2 },
  saveStatus: { flex: 1 },
  savedText: { color: '#327052', fontSize: 11, fontWeight: '700' },
  unsavedText: { color: '#8A6A35', fontSize: 11, fontWeight: '700' },
  saveButton: { backgroundColor: '#244C75', paddingHorizontal: 20, paddingVertical: 14, borderRadius: 12 },
  saveButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  saveButtonDisabled: { opacity: 0.6 },
});
