import { useCallback, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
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
import { SymbolView } from 'expo-symbols';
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
  const [form, setForm] = useState<TruckDriverProfileInput>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [hasExistingProfile, setHasExistingProfile] = useState(false);
  const [replaceDriver, setReplaceDriver] = useState(false);
  const [loadError, setLoadError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      getTruckDriverProfile(database)
        .then((profile) => {
          if (!active) return;
          if (profile) {
            setHasExistingProfile(true);
            setReplaceDriver(false);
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
            setHasExistingProfile(false);
            setReplaceDriver(false);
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
      await saveTruckDriverProfile(database, { ...form, replaceDriver });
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
      setHasExistingProfile(true);
      setReplaceDriver(false);
      showAlert({
        title: 'Profile saved',
        message: 'Truck and driver details are saved on this device.',
        actions: [{ label: 'Done', onPress: () => router.back() }],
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
          <Text style={styles.subtitle}>Keep the truck identity and its assigned driver&apos;s contact details in one place.</Text>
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
              {hasExistingProfile ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: replaceDriver }}
                  onPress={() => {
                    setReplaceDriver((current) => !current);
                    setSaved(false);
                  }}
                  style={styles.reassignDriverOption}
                >
                  <SymbolView
                    name={{ ios: replaceDriver ? 'checkmark.square.fill' : 'square', android: replaceDriver ? 'check_box' : 'check_box_outline_blank', web: replaceDriver ? 'check_box' : 'check_box_outline_blank' }}
                    tintColor={replaceDriver ? '#315F91' : '#8290A3'}
                    size={20}
                  />
                  <View style={styles.reassignDriverText}>
                    <Text style={styles.reassignDriverTitle}>A different driver is taking over</Text>
                    <Text style={styles.reassignDriverHint}>Creates a new driver record and keeps previous trips linked to the driver who actually drove them.</Text>
                  </View>
                </Pressable>
              ) : null}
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
  reassignDriverOption: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  reassignDriverText: { flex: 1, gap: 3 },
  reassignDriverTitle: { color: '#34475E', fontSize: 11, fontWeight: '800' },
  reassignDriverHint: { color: '#8290A3', fontSize: 10, lineHeight: 15 },
  footer: { gap: 12 },
  saveStatus: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  savedText: { color: '#327052', fontSize: 11, fontWeight: '700' },
  unsavedText: { color: '#8A6A35', fontSize: 11, fontWeight: '700' },
  saveButton: { backgroundColor: '#244C75', minHeight: 49, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: 12 },
  saveButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  saveButtonDisabled: { opacity: 0.6 },
});
