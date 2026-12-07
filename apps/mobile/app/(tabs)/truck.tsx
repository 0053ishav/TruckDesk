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
        <Text style={styles.eyebrow}>YOUR FLEET</Text>
        <Text style={styles.title}>Truck & driver</Text>
        <Text style={styles.subtitle}>
          Save the basic details once. You can update them whenever the arrangement changes.
        </Text>

        <View style={styles.localWarning}>
          <Text style={styles.warningTitle}>Local device storage only</Text>
          <Text style={styles.warningText}>
            These details stay in this app on this device. They are not backed up or synced to an account. Do not use this prototype as the only copy of business records.
          </Text>
        </View>

        {loadError ? <Text style={styles.errorText}>{loadError}</Text> : null}

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color="#315F91" />
            <Text style={styles.loadingText}>Loading saved details…</Text>
          </View>
        ) : (
          <>
            <View style={styles.section}>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionIcon}>🚚</Text>
                <View style={styles.sectionHeadingText}>
                  <Text style={styles.sectionTitle}>Truck profile</Text>
                  <Text style={styles.sectionSubtitle}>The vehicle you manage</Text>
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
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionIcon}>👤</Text>
                <View style={styles.sectionHeadingText}>
                  <Text style={styles.sectionTitle}>Assigned driver</Text>
                  <Text style={styles.sectionSubtitle}>Basic contact details only</Text>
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
            </View>

            <View style={styles.privacyNote}>
              <Text style={styles.privacyTitle}>Privacy by design</Text>
              <Text style={styles.privacyText}>
                Truck Desk only asks for basic operational details here. Do not enter Aadhaar, licence images, passwords or other identity documents.
              </Text>
            </View>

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
                  {saving ? 'Saving…' : saved ? 'Update profile' : 'Save profile'}
                </Text>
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
  content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 14 },
  eyebrow: { color: '#8290A3', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#14243A', fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: '#718096', fontSize: 13, lineHeight: 20, marginBottom: 2 },
  localWarning: { backgroundColor: '#FFF6E8', borderColor: '#F2D7A8', borderWidth: 1, borderRadius: 14, padding: 14, gap: 5 },
  warningTitle: { color: '#80551B', fontSize: 12, fontWeight: '900' },
  warningText: { color: '#805F32', fontSize: 11, lineHeight: 17 },
  errorText: { color: '#A52D2D', fontSize: 12, lineHeight: 18 },
  loading: { padding: 30, alignItems: 'center', gap: 10 },
  loadingText: { color: '#718096', fontSize: 12 },
  section: { backgroundColor: '#FFFFFF', borderRadius: 17, borderWidth: 1, borderColor: '#E9EDF2', padding: 15, gap: 13 },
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
