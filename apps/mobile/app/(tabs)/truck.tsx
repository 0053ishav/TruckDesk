import { useCallback, useState, type ComponentProps } from 'react';
import { useFocusEffect, router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useSQLiteContext } from 'expo-sqlite';
import { getTruckDriverProfile } from '@/lib/database';
import { useAuth } from '@/lib/auth';
import { usePreferences } from '@/lib/preferences';
import { useAppTheme } from '@/lib/theme';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '@truck-desk/domain';

type ProfileSummary = {
  registrationNumber: string;
  nickname: string | null;
  driverName: string | null;
  driverPhone: string | null;
};

function SettingsRow({
  icon,
  title,
  description,
  value,
  darkMode = false,
}: {
  icon: ComponentProps<typeof SymbolView>['name'];
  title: string;
  description: string;
  value?: string;
  darkMode?: boolean;
}) {
  return (
    <View style={styles.settingsRow}>
      <View style={styles.rowIcon}>
        <SymbolView name={icon} tintColor="#536F91" size={19} />
      </View>
      <View style={styles.rowContent}>
        <Text style={[styles.rowTitle, darkMode && styles.darkText]}>{title}</Text>
        <Text style={[styles.rowDescription, darkMode && styles.darkMuted]}>{description}</Text>
      </View>
      {value ? <Text style={[styles.rowValue, darkMode && styles.darkMuted]}>{value}</Text> : null}
    </View>
  );
}


function PreferenceChoices({ title, description, selected, options, onSelect, darkMode = false }: {
  title: string;
  description: string;
  selected: string;
  options: readonly { label: string; value: string }[];
  onSelect: (value: string) => void;
  darkMode?: boolean;
}) {
  return (
    <View style={styles.preferenceBlock}>
      <Text style={[styles.rowTitle, darkMode && styles.darkText]}>{title}</Text>
      <Text style={[styles.rowDescription, darkMode && styles.darkMuted]}>{description}</Text>
      <View style={styles.preferenceOptions}>
        {options.map((option) => (
          <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: selected === option.value }}
            onPress={() => onSelect(option.value)}
            style={[styles.preferenceOption, selected === option.value && styles.preferenceOptionSelected]}>
            <Text style={[styles.preferenceOptionText, darkMode && styles.darkMuted, selected === option.value && styles.preferenceOptionTextSelected]}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function TruckScreen() {
  const database = useSQLiteContext();
  const { session, signOut, isWorkspaceOwner } = useAuth();
  const preferences = usePreferences();
  const theme = useAppTheme();
  const darkMode = theme.page === '#0B1421';
  const [signOutError, setSignOutError] = useState('');
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      getTruckDriverProfile(database)
        .then((record) => {
          if (!active) return;
          setProfile(record ? {
            registrationNumber: record.registrationNumber,
            nickname: record.nickname,
            driverName: record.driverName,
            driverPhone: record.driverPhone,
          } : null);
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

  return (
    <ScrollView style={[styles.screen, { backgroundColor: theme.page }]} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={[styles.eyebrow, darkMode && styles.darkMuted]}>TRUCK DESK</Text>
      <Text style={[styles.title, darkMode && styles.darkText]}>Settings</Text>
      <Text style={[styles.subtitle, darkMode && styles.darkMuted]}>Manage your vehicle, driver and app information from one place.</Text>

      {loadError ? <Text style={styles.errorText}>{loadError}</Text> : null}

      <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.line }]}>
        <View style={styles.sectionHeading}>
          <View style={styles.sectionIcon}>
            <SymbolView name={{ ios: 'truck.box.fill', android: 'local_shipping', web: 'local_shipping' }} tintColor="#315F91" size={22} />
          </View>
          <View style={styles.sectionHeadingText}>
            <Text style={[styles.sectionTitle, darkMode && styles.darkText]}>Truck & driver profile</Text>
            <Text style={[styles.sectionSubtitle, darkMode && styles.darkMuted]}>Vehicle identity and assigned driver</Text>
          </View>
          <View style={[styles.statusTag, profile ? styles.savedTag : styles.setupTag]}>
            <Text style={[styles.statusTagText, profile ? styles.savedTagText : styles.setupTagText]}>
              {loading ? '…' : profile ? 'SAVED' : 'SETUP'}
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.loading}><ActivityIndicator color="#315F91" /><Text style={[styles.loadingText, darkMode && styles.darkMuted]}>Loading profile…</Text></View>
        ) : profile ? (
          <View style={[styles.profileSummary, darkMode && styles.darkSubtle]}>
            <View style={styles.registrationRow}>
              <Text style={[styles.profileRegistration, darkMode && styles.darkText]}>{profile.registrationNumber}</Text>
              <SymbolView name={{ ios: 'checkmark.seal.fill', android: 'verified', web: 'verified' }} tintColor="#25845B" size={17} />
            </View>
            {profile.nickname ? <Text style={[styles.profileNickname, darkMode && styles.darkMuted]}>{profile.nickname}</Text> : null}
            <View style={styles.profileDivider} />
            <Text style={[styles.profileMetaLabel, darkMode && styles.darkMuted]}>ASSIGNED DRIVER</Text>
            <Text style={[styles.profileDriver, darkMode && styles.darkText]}>{profile.driverName || 'Driver not set'}</Text>
            {profile.driverPhone ? <Text style={[styles.profilePhone, darkMode && styles.darkMuted]}>{profile.driverPhone}</Text> : null}
          </View>
        ) : (
          <View style={[styles.emptyProfile, darkMode && styles.darkSubtle]}>
            <Text style={[styles.rowDescription, darkMode && styles.darkMuted]}>Add your truck registration and assigned driver to get started.</Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/truck-profile')}
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
        >
          <SymbolView name={{ ios: 'arrow.up.right.square', android: 'open_in_new', web: 'open_in_new' }} tintColor="#FFFFFF" size={16} />
          <Text style={styles.primaryButtonText}>{profile ? 'Open truck profile' : 'Add truck profile'}</Text>
          <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor="#FFFFFF" size={16} />
        </Pressable>
      </View>

      <View style={[styles.settingsGroup, { backgroundColor: theme.surface, borderColor: theme.line }]}>
        <Text style={[styles.groupTitle, darkMode && styles.darkMuted]}>PREFERENCES</Text>
        <PreferenceChoices title="Appearance" description="Choose light, dark or follow your device setting." selected={preferences.theme} darkMode={darkMode}
          options={[{ label: 'Light', value: 'light' }, { label: 'Dark', value: 'dark' }, { label: 'System', value: 'system' }]}
          onSelect={(value) => { void preferences.setTheme(value as 'light' | 'dark' | 'system').catch((error: unknown) => setLoadError(error instanceof Error ? error.message : 'Could not save appearance.')); }} />
        <PreferenceChoices title="Preferred display currency" description="Currency shown on your account profile only; it never changes recorded amounts." selected={preferences.displayCurrency} darkMode={darkMode}
          options={SUPPORTED_CURRENCIES.map((currency) => ({ label: currency, value: currency }))}
          onSelect={(value) => { void preferences.setDisplayCurrency(value as CurrencyCode).catch((error: unknown) => setLoadError(error instanceof Error ? error.message : 'Could not save display currency.')); }} />
        <PreferenceChoices title="Default currency for new trips" description={isWorkspaceOwner ? "New trips start with this currency. You can choose another currency on each trip." : "Only the workspace owner can change this default."} selected={preferences.businessCurrency} darkMode={darkMode}
          options={SUPPORTED_CURRENCIES.map((currency) => ({ label: currency, value: currency }))}
          onSelect={(value) => { if (isWorkspaceOwner) void preferences.setBusinessCurrency(value as CurrencyCode).catch((error: unknown) => setLoadError(error instanceof Error ? error.message : 'Could not save business currency.')); }} />
        <Text style={[styles.aboutNote, darkMode && styles.darkMuted]}>Each trip keeps its own currency. Freight, collections, expenses and driver settlement entries use that trip currency. Truck Desk does not convert or combine different currencies.</Text>
      </View>

      <View style={[styles.settingsGroup, darkMode && styles.darkCard]}>
        <Text style={[styles.groupTitle, darkMode && styles.darkMuted]}>VEHICLE MANAGEMENT</Text>
        <SettingsRow icon={{ ios: 'doc.text', android: 'description', web: 'description' }} title="Documents & compliance" description="RC, insurance, fitness, permit and PUC records" value="PLANNED" darkMode={darkMode} />
        <SettingsRow icon={{ ios: 'wrench.and.screwdriver', android: 'build', web: 'build' }} title="Maintenance" description="Service history, costs and next service reminders" value="PLANNED" darkMode={darkMode} />
      </View>

      <View style={[styles.settingsGroup, darkMode && styles.darkCard]}>
        <Text style={[styles.groupTitle, darkMode && styles.darkMuted]}>ACCOUNT</Text>
        <Text style={[styles.accountEmail, darkMode && styles.darkText]}>{session?.user.email ?? 'Signed-in owner'}</Text>
        {signOutError ? <Text style={styles.errorText}>{signOutError}</Text> : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setSignOutError('');
            void signOut().catch((error: unknown) => {
              setSignOutError(error instanceof Error ? error.message : 'Could not sign out.');
            });
          }}
          style={({ pressed }) => [styles.signOutButton, pressed && styles.pressed]}
        >
          <Text style={styles.signOutButtonText}>Sign out of Truck Desk</Text>
        </Pressable>
      </View>

      <View style={[styles.settingsGroup, darkMode && styles.darkCard]}>
        <Text style={[styles.groupTitle, darkMode && styles.darkMuted]}>ABOUT</Text>
        <SettingsRow icon={{ ios: 'truck.box', android: 'local_shipping', web: 'local_shipping' }} title="Truck Desk" description="Truck operations and trip finance records" value="MVP" darkMode={darkMode} />
        <Text style={[styles.aboutNote, darkMode && styles.darkMuted]}>Built for owner-operated transport businesses. Financial figures are based on information entered by the owner and are not audited accounts or official compliance status.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  darkScreen: { backgroundColor: '#0B1421' },
  darkCard: { backgroundColor: '#111E2E', borderColor: '#29394B' },
  darkSubtle: { backgroundColor: '#18283A' },
  darkText: { color: '#E4EBF3' },
  darkMuted: { color: '#9AABC0' },
  content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 14 },
  eyebrow: { color: '#8290A3', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#14243A', fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: '#718096', fontSize: 13, lineHeight: 20, marginBottom: 2 },
  errorText: { color: '#A52D2D', fontSize: 12, lineHeight: 18 },
  section: { backgroundColor: '#FFFFFF', borderRadius: 17, borderWidth: 1, borderColor: '#E4EAF1', padding: 15, gap: 13 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  sectionIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#EAF1F8', alignItems: 'center', justifyContent: 'center' },
  sectionHeadingText: { flex: 1, gap: 3 },
  sectionTitle: { color: '#24364D', fontSize: 14, fontWeight: '900' },
  sectionSubtitle: { color: '#8A97A8', fontSize: 10 },
  statusTag: { borderRadius: 7, paddingHorizontal: 8, paddingVertical: 5 },
  savedTag: { backgroundColor: '#E8F4EC' },
  setupTag: { backgroundColor: '#FFF4E4' },
  statusTagText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  savedTagText: { color: '#23734F' },
  setupTagText: { color: '#98651E' },
  loading: { minHeight: 66, alignItems: 'center', justifyContent: 'center', gap: 7 },
  loadingText: { color: '#718096', fontSize: 11 },
  profileSummary: { backgroundColor: '#F7F9FC', borderRadius: 12, padding: 13, gap: 4 },
  registrationRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profileRegistration: { color: '#172B43', fontSize: 18, fontWeight: '900', letterSpacing: 0.3 },
  profileNickname: { color: '#718096', fontSize: 11 },
  profileDivider: { height: 1, backgroundColor: '#E7ECF2', marginVertical: 7 },
  profileMetaLabel: { color: '#8995A5', fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  profileDriver: { color: '#24364D', fontSize: 13, fontWeight: '800' },
  profilePhone: { color: '#718096', fontSize: 10 },
  emptyProfile: { backgroundColor: '#F7F9FC', borderRadius: 12, padding: 13 },
  rowDescription: { color: '#8491A1', fontSize: 10, lineHeight: 15 },
  primaryButton: { minHeight: 47, backgroundColor: '#244C75', borderRadius: 11, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', flex: 1 },
  pressed: { opacity: 0.78 },
  settingsGroup: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9EDF2', paddingHorizontal: 14, paddingVertical: 12, gap: 0 },
  groupTitle: { color: '#8290A3', fontSize: 9, fontWeight: '900', letterSpacing: 1.2, marginBottom: 5 },
  settingsRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 64, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F0F2F5' },
  preferenceBlock: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F0F2F5', gap: 6 },
  preferenceOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingTop: 5 },
  preferenceOption: { borderWidth: 1, borderColor: '#E1E7EE', backgroundColor: '#F7F9FC', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 },
  preferenceOptionSelected: { borderColor: '#315F91', backgroundColor: '#EAF1F8' },
  preferenceOptionText: { color: '#718096', fontSize: 10, fontWeight: '800' },
  preferenceOptionTextSelected: { color: '#244C75' },
  rowIcon: { width: 30, alignItems: 'center' },
  rowContent: { flex: 1, gap: 3 },
  rowTitle: { color: '#24364D', fontSize: 12, fontWeight: '800' },
  rowValue: { color: '#718096', fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  aboutNote: { color: '#7D8999', fontSize: 10, lineHeight: 16, paddingTop: 9 },
  accountEmail: { color: '#24364D', fontSize: 12, fontWeight: '700', paddingVertical: 10 },
  signOutButton: { minHeight: 44, borderWidth: 1, borderColor: '#E4B9B5', borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 3 },
  signOutButtonText: { color: '#A52D2D', fontSize: 11, fontWeight: '900' },
});
