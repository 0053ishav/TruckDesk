import { useCallback, useState, type ComponentProps } from 'react';
import { useFocusEffect, router } from 'expo-router';
import { ActivityIndicator, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useSQLiteContext } from 'expo-sqlite';
import { Directory } from 'expo-file-system';

import { exportLocalBusinessData, getTruckDriverProfile } from '@/lib/database';
import { useAuth } from '@/lib/auth';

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
}: {
  icon: ComponentProps<typeof SymbolView>['name'];
  title: string;
  description: string;
  value?: string;
}) {
  return (
    <View style={styles.settingsRow}>
      <View style={styles.rowIcon}>
        <SymbolView name={icon} tintColor="#536F91" size={19} />
      </View>
      <View style={styles.rowContent}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDescription}>{description}</Text>
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
    </View>
  );
}

export default function TruckScreen() {
  const database = useSQLiteContext();
  const { session, signOut, isWorkspaceOwner } = useAuth();
  const [signOutError, setSignOutError] = useState('');
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportSuccess, setExportSuccess] = useState('');
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  async function handleExportData() {
    setExportLoading(true);
    setExportError('');
    setExportSuccess('');
    try {
      const exportData = await exportLocalBusinessData(database);
      const json = JSON.stringify(exportData, null, 2);
      if (Platform.OS === 'android') {
        const directory = await Directory.pickDirectoryAsync();
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const fileName = `truck-desk-export-${timestamp}.json`;
        const file = directory.createFile(fileName, 'application/json');
        await file.write(json);
        setExportSuccess(`Saved ${fileName} to your selected folder. You can select this file in Restore business records.`);
      } else {
        await Share.share({
          title: 'Truck Desk local data export',
          message: json,
        });
        setExportSuccess('The JSON export was shared as text. Save it as a .json file before using Restore business records.');
      }
    } catch (error) {
      if (error instanceof Error && /cancelled|canceled|picker_cancelled/i.test(error.message)) return;
      setExportError(error instanceof Error ? error.message : 'Could not prepare the local data export.');
    } finally {
      setExportLoading(false);
    }
  }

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
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.eyebrow}>TRUCK DESK</Text>
      <Text style={styles.title}>Settings</Text>
      <Text style={styles.subtitle}>Manage your vehicle, driver and app information from one place.</Text>

      {loadError ? <Text style={styles.errorText}>{loadError}</Text> : null}

      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <View style={styles.sectionIcon}>
            <SymbolView name={{ ios: 'truck.box.fill', android: 'local_shipping', web: 'local_shipping' }} tintColor="#315F91" size={22} />
          </View>
          <View style={styles.sectionHeadingText}>
            <Text style={styles.sectionTitle}>Truck & driver profile</Text>
            <Text style={styles.sectionSubtitle}>Vehicle identity and assigned driver</Text>
          </View>
          <View style={[styles.statusTag, profile ? styles.savedTag : styles.setupTag]}>
            <Text style={[styles.statusTagText, profile ? styles.savedTagText : styles.setupTagText]}>
              {loading ? '…' : profile ? 'SAVED' : 'SETUP'}
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.loading}><ActivityIndicator color="#315F91" /><Text style={styles.loadingText}>Loading profile…</Text></View>
        ) : profile ? (
          <View style={styles.profileSummary}>
            <View style={styles.registrationRow}>
              <Text style={styles.profileRegistration}>{profile.registrationNumber}</Text>
              <SymbolView name={{ ios: 'checkmark.seal.fill', android: 'verified', web: 'verified' }} tintColor="#25845B" size={17} />
            </View>
            {profile.nickname ? <Text style={styles.profileNickname}>{profile.nickname}</Text> : null}
            <View style={styles.profileDivider} />
            <Text style={styles.profileMetaLabel}>ASSIGNED DRIVER</Text>
            <Text style={styles.profileDriver}>{profile.driverName || 'Driver not set'}</Text>
            {profile.driverPhone ? <Text style={styles.profilePhone}>{profile.driverPhone}</Text> : null}
          </View>
        ) : (
          <View style={styles.emptyProfile}>
            <Text style={styles.rowDescription}>Add your truck registration and assigned driver to get started.</Text>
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

      <View style={styles.settingsGroup}>
        <Text style={styles.groupTitle}>PREFERENCES</Text>
        <SettingsRow icon={{ ios: 'globe', android: 'language', web: 'language' }} title="Language" description="English is active · Hindi is planned" value="EN" />
        <SettingsRow icon={{ ios: 'paintbrush.pointed', android: 'palette', web: 'palette' }} title="Appearance" description="Truck Desk light theme" value="LIGHT" />
      </View>

      <View style={styles.settingsGroup}>
        <Text style={styles.groupTitle}>VEHICLE MANAGEMENT</Text>
        <SettingsRow icon={{ ios: 'doc.text', android: 'description', web: 'description' }} title="Documents & compliance" description="RC, insurance, fitness, permit and PUC records" value="PLANNED" />
        <SettingsRow icon={{ ios: 'wrench.and.screwdriver', android: 'build', web: 'build' }} title="Maintenance" description="Service history, costs and next service reminders" value="PLANNED" />
      </View>

      <View style={styles.settingsGroup}>
        <Text style={styles.groupTitle}>DATA & PRIVACY</Text>
        <SettingsRow icon={{ ios: 'iphone', android: 'smartphone', web: 'smartphone' }} title="Storage location" description="Local SQLite is primary; staged one-way cloud backup is available" value="LOCAL + CLOUD" />
        <View style={styles.exportCard}>
          <Text style={styles.exportTitle}>Export your business records</Text>
          <Text style={styles.exportText}>Prepare a versioned JSON export of the truck, driver register, assignment history, trips, collections, expenses and driver payments stored on this device.</Text>
          <Pressable
            accessibilityRole="button"
            disabled={exportLoading}
            onPress={() => { void handleExportData(); }}
            style={({ pressed }) => [styles.exportButton, (pressed || exportLoading) && styles.pressed]}
          >
            {exportLoading ? <ActivityIndicator color="#FFFFFF" size="small" /> : <SymbolView name={{ ios: 'square.and.arrow.up', android: 'ios_share', web: 'share' }} tintColor="#FFFFFF" size={16} />}
            <Text style={styles.exportButtonText}>{exportLoading ? 'Preparing export…' : 'Create JSON export'}</Text>
          </Pressable>
          {exportError ? <Text style={styles.errorText}>{exportError}</Text> : null}
          {exportSuccess ? <Text style={styles.exportSuccess}>{exportSuccess}</Text> : null}
          <Text style={styles.exportFootnote}>{Platform.OS === 'android'
            ? 'On Android, choose a trusted folder to save a .json file. Keep the file private; it contains driver contact details and financial records.'
            : 'On this platform, the export is shared as JSON text. Save the complete text as a .json file before restoring it.'}</Text>
        </View>
        <View style={styles.exportCard}>
          <Text style={styles.exportTitle}>Restore business records</Text>
          <Text style={styles.exportText}>Recover a Truck Desk JSON export onto an empty device. Restore is restricted to the verified workspace owner and pauses cloud backup until reconciliation.</Text>
          {isWorkspaceOwner === true ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/local-restore')}
              style={({ pressed }) => [styles.exportButton, pressed && styles.pressed]}
            >
              <SymbolView name={{ ios: 'arrow.down.doc', android: 'file_download', web: 'file_download' }} tintColor="#FFFFFF" size={16} />
              <Text style={styles.exportButtonText}>Open restore workflow</Text>
            </Pressable>
          ) : (
            <Text style={styles.exportFootnote}>
              {isWorkspaceOwner === false ? 'Restore is available to the workspace owner only.' : 'Checking workspace owner access…'}
            </Text>
          )}
        </View>
        <View style={styles.warningCard}>
          <Text style={styles.warningTitle}>Cloud backup is manual and partial</Text>
          <Text style={styles.warningText}>Separate actions back up the truck and driver register, trips, freight collections, trip expenses, driver settlement obligations and actual payments. Run them in order from Truck profile. Cloud backup is one-way: assignment history, restore to a new device and web-to-mobile sync are not supported yet. Keep this device&apos;s data and a separate export safe.</Text>
        </View>
        <View style={styles.privacyCard}>
          <Text style={styles.privacyTitle}>Keep sensitive documents out</Text>
          <Text style={styles.privacyText}>Do not enter Aadhaar details, licence images, passwords or other identity documents in this prototype.</Text>
        </View>
      </View>

      <View style={styles.settingsGroup}>
        <Text style={styles.groupTitle}>ACCOUNT</Text>
        <Text style={styles.accountEmail}>{session?.user.email ?? 'Signed-in owner'}</Text>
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

      <View style={styles.settingsGroup}>
        <Text style={styles.groupTitle}>ABOUT</Text>
        <SettingsRow icon={{ ios: 'truck.box', android: 'local_shipping', web: 'local_shipping' }} title="Truck Desk" description="Truck operations and trip finance records" value="MVP" />
        <Text style={styles.aboutNote}>Built for owner-operated transport businesses. Financial figures are based on information entered by the owner and are not audited accounts or official compliance status.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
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
  rowIcon: { width: 30, alignItems: 'center' },
  rowContent: { flex: 1, gap: 3 },
  rowTitle: { color: '#24364D', fontSize: 12, fontWeight: '800' },
  rowValue: { color: '#718096', fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  exportCard: { backgroundColor: '#F7F9FC', borderColor: '#DCE5EF', borderWidth: 1, borderRadius: 12, padding: 12, gap: 8, marginTop: 9 },
  exportTitle: { color: '#24364D', fontSize: 12, fontWeight: '900' },
  exportText: { color: '#718096', fontSize: 10, lineHeight: 16 },
  exportButton: { minHeight: 42, backgroundColor: '#244C75', borderRadius: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  exportButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  exportFootnote: { color: '#8793A2', fontSize: 9, lineHeight: 14 },
  exportSuccess: { color: '#23734F', fontSize: 10, lineHeight: 16, fontWeight: '700' },
  warningCard: { backgroundColor: '#FFF6E8', borderColor: '#F2D7A8', borderWidth: 1, borderRadius: 12, padding: 12, gap: 5, marginTop: 9 },
  warningTitle: { color: '#80551B', fontSize: 11, fontWeight: '900' },
  warningText: { color: '#805F32', fontSize: 10, lineHeight: 16 },
  privacyCard: { backgroundColor: '#F7F9FC', borderRadius: 12, padding: 12, gap: 5, marginTop: 9 },
  privacyTitle: { color: '#24364D', fontSize: 11, fontWeight: '900' },
  privacyText: { color: '#7D8999', fontSize: 10, lineHeight: 16 },
  aboutNote: { color: '#7D8999', fontSize: 10, lineHeight: 16, paddingTop: 9 },
  accountEmail: { color: '#24364D', fontSize: 12, fontWeight: '700', paddingVertical: 10 },
  signOutButton: { minHeight: 44, borderWidth: 1, borderColor: '#E4B9B5', borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 3 },
  signOutButtonText: { color: '#A52D2D', fontSize: 11, fontWeight: '900' },
});
