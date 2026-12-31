import { useCallback, useState, type ComponentProps } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { getLocalSyncStatus, getTruckDriverProfile } from '@/lib/database';
import { useAuth } from '@/lib/auth';
import { usePreferences } from '@/lib/preferences';
import { useWorkspace } from '@/lib/workspace';
import { useWorkspaceSync } from '@/lib/workspace-sync';
import { useSQLiteQuery } from '@/lib/sqlite-query';
import { useAppTheme } from '@/lib/theme';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '@truck-desk/domain';

type ProfileSummary = {
  registrationNumber: string;
  nickname: string | null;
  driverName: string | null;
  driverPhone: string | null;
};

function SectionTitle({ children }: { children: string }) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  return <Text style={styles.groupTitle}>{children}</Text>;
}

function SettingsRow({
  icon,
  title,
  description,
  value,
  onPress,
}: {
  icon: ComponentProps<typeof SymbolView>['name'];
  title: string;
  description: string;
  value?: string;
  onPress?: () => void;
}) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const content = (
    <>
      <View style={styles.rowIcon}><SymbolView name={icon} tintColor={theme.primary} size={19} /></View>
      <View style={styles.rowContent}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDescription}>{description}</Text>
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {onPress ? <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={theme.muted} size={17} /> : null}
    </>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.settingsRow, pressed && styles.pressed]}>{content}</Pressable>
  ) : <View style={styles.settingsRow}>{content}</View>;
}

function PreferenceChoices({ title, description, selected, options, onSelect, disabled = false }: {
  title: string;
  description: string;
  selected: string;
  options: readonly { label: string; value: string }[];
  onSelect: (value: string) => void;
  disabled?: boolean;
}) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  return (
    <View style={styles.preferenceBlock}>
      <Text style={styles.rowTitle}>{title}</Text>
      <Text style={styles.rowDescription}>{description}</Text>
      <View style={styles.preferenceOptions}>
        {options.map((option) => (
          <Pressable key={option.value} disabled={disabled} accessibilityRole="button"
            accessibilityState={{ selected: selected === option.value, disabled }}
            onPress={() => onSelect(option.value)}
            style={[styles.preferenceOption, selected === option.value && styles.preferenceOptionSelected, disabled && styles.disabled]}>
            <Text style={[styles.preferenceOptionText, selected === option.value && styles.preferenceOptionTextSelected]}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function WorkspaceNameEditor({ workspaceId, workspaceName, onSave }: {
  workspaceId: string;
  workspaceName: string;
  onSave: (name: string) => Promise<void>;
}) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [draft, setDraft] = useState(workspaceName);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [failed, setFailed] = useState(false);
  const dirty = draft.trim() !== workspaceName;
  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    setFeedback('');
    try {
      await onSave(draft);
      setFeedback('Workspace name saved.');
      setFailed(false);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not save workspace name.');
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={styles.workspaceEditor} key={workspaceId}>
      <Text style={styles.fieldLabel}>WORKSPACE NAME</Text>
      <TextInput value={draft} onChangeText={setDraft} editable={!saving}
        accessibilityLabel="Workspace name" placeholder="Enter workspace name"
        placeholderTextColor={theme.faint} maxLength={120} returnKeyType="done"
        onSubmitEditing={() => { void save(); }}
        style={styles.textInput} />
      <View style={styles.saveRow}>
        <Text style={[styles.feedback, failed && styles.errorText]}>{feedback || 'Visible to workspace members.'}</Text>
        <Pressable accessibilityRole="button" disabled={!dirty || saving}
          onPress={() => { void save(); }}
          style={[styles.smallButton, (!dirty || saving) && styles.disabled]}>
          {saving ? <ActivityIndicator size="small" color={theme.primaryText} /> : <Text style={styles.smallButtonText}>Save</Text>}
        </Pressable>
      </View>
    </View>
  );
}

export default function SettingsScreen() {
  const { session, signOut, isWorkspaceOwner } = useAuth();
  const preferences = usePreferences();
  const workspace = useWorkspace();
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const syncNow = useWorkspaceSync();
  const [signOutError, setSignOutError] = useState('');
  const [workspaceFeedback, setWorkspaceFeedback] = useState('');
  const [workspaceFailed, setWorkspaceFailed] = useState(false);
  const [appearanceFeedback, setAppearanceFeedback] = useState('');
  const [appearanceFailed, setAppearanceFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState('');
  const [syncFailed, setSyncFailed] = useState(false);

  const profileQuery = useCallback((database: Parameters<typeof getTruckDriverProfile>[0]) => getTruckDriverProfile(database), []);
  const { data: savedProfile, loading: profileLoading } = useSQLiteQuery(
    profileQuery, ['trucks', 'drivers', 'truck_driver_assignments'],
  );
  const syncStatusQuery = useCallback((database: Parameters<typeof getLocalSyncStatus>[0]) => getLocalSyncStatus(database), []);
  const { data: localSyncStatus } = useSQLiteQuery(
    syncStatusQuery, ['sync_outbox', 'sync_inbox', 'sync_runtime_state'],
  );
  const profile: ProfileSummary | null = savedProfile ? {
    registrationNumber: savedProfile.registrationNumber,
    nickname: savedProfile.nickname,
    driverName: savedProfile.driverName,
    driverPhone: savedProfile.driverPhone,
  } : null;

  const saveTheme = async (value: string) => {
    setAppearanceFeedback('');
    try {
      await preferences.setTheme(value as 'light' | 'dark' | 'system');
      setAppearanceFeedback('Appearance preference saved.');
      setAppearanceFailed(false);
    } catch {
      setAppearanceFeedback('Could not fully save this preference. Check your connection and try again.');
      setAppearanceFailed(true);
    }
  };
  const saveCurrency = async (value: string) => {
    setWorkspaceFeedback('');
    try {
      await workspace.updateWorkspace({ businessCurrency: value as CurrencyCode });
      setWorkspaceFeedback('Default trip currency saved for this workspace.');
      setWorkspaceFailed(false);
    } catch (error) {
      setWorkspaceFeedback(error instanceof Error ? error.message : 'Could not save the workspace currency.');
      setWorkspaceFailed(true);
    }
  };
  const saveWorkspaceName = async (name: string) => {
    await workspace.updateWorkspace({ name });
  };
  const runSync = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncFeedback('');
    try {
      const result = await syncNow();
      if (result.pendingUploads > 0) {
        const details = result.pendingUploadIssues
          .map((issue) => issue.lastError || `${issue.entityType}: waiting to sync`)
          .filter(Boolean)
          .slice(0, 3);
        setSyncFeedback(
          `${result.pendingUploads} upload(s) still pending.${details.length ? ` ${details.join(' · ')}` : ' The app will retry automatically.'}`,
        );
      } else {
        setSyncFeedback(`Everything is synced · ${result.downloaded} received · ${result.applied} applied.`);
      }
      setSyncFailed(result.pendingUploads > 0);
    } catch (error) {
      setSyncFeedback(error instanceof Error ? error.message : 'Cloud sync could not be completed.');
      setSyncFailed(true);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader eyebrow="TRUCK DESK" title="Settings" subtitle="Your workspace, vehicle, preferences and account." />

        <View style={styles.group}>
          <SectionTitle>WORKSPACE</SectionTitle>
          <View style={styles.workspaceHeading}>
            <View style={styles.largeIcon}><SymbolView name={{ ios: 'building.2.fill', android: 'business', web: 'business' }} tintColor={theme.primary} size={21} /></View>
            <View style={styles.rowContent}>
              <Text style={styles.workspaceName}>{workspace.workspace?.name || 'Loading workspace…'}</Text>
              <Text style={styles.rowDescription}>{isWorkspaceOwner ? 'Owner workspace' : 'Workspace member'} · Shared business settings</Text>
            </View>
          </View>
          {workspace.isLoading && !workspace.workspace ? <ActivityIndicator color={theme.primary} /> : null}
          {workspace.error ? <Text style={styles.errorText}>{workspace.error}</Text> : null}
          {workspace.workspace && isWorkspaceOwner ? (
            <WorkspaceNameEditor key={workspace.workspace.id + workspace.workspace.name}
              workspaceId={workspace.workspace.id} workspaceName={workspace.workspace.name} onSave={saveWorkspaceName} />
          ) : null}
          <PreferenceChoices title="Default currency for new trips"
            description={isWorkspaceOwner ? 'New trips use this default. You can choose another currency on an individual trip.' : 'Only the workspace owner can change this default.'}
            selected={workspace.businessCurrency}
            options={SUPPORTED_CURRENCIES.map((currency) => ({ label: currency, value: currency }))}
            disabled={!isWorkspaceOwner || workspace.isLoading}
            onSelect={(value) => { void saveCurrency(value); }} />
          <Text style={styles.aboutNote}>Each trip keeps its own currency. Truck Desk does not convert or combine different currencies.</Text>
          {workspaceFeedback ? <Text style={[styles.feedback, workspaceFailed && styles.errorText]}>{workspaceFeedback}</Text> : null}
        </View>

        <View style={styles.group}>
          <SectionTitle>VEHICLE</SectionTitle>
          <View style={styles.vehicleHeading}>
            <View style={styles.largeIcon}><SymbolView name={{ ios: 'truck.box.fill', android: 'local_shipping', web: 'local_shipping' }} tintColor={theme.primary} size={22} /></View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Truck & driver profile</Text>
              <Text style={styles.rowDescription}>Vehicle identity and assigned driver</Text>
            </View>
            <View style={[styles.statusTag, profile ? styles.savedTag : styles.setupTag]}>
              <Text style={[styles.statusTagText, profile ? styles.savedTagText : styles.setupTagText]}>{profileLoading ? '…' : profile ? 'SAVED' : 'SETUP'}</Text>
            </View>
          </View>
          {profileLoading ? (
            <View style={styles.loading}><ActivityIndicator color={theme.primary} /><Text style={styles.rowDescription}>Loading profile…</Text></View>
          ) : profile ? (
            <View style={styles.profileSummary}>
              <Text style={styles.profileRegistration}>{profile.registrationNumber}</Text>
              {profile.nickname ? <Text style={styles.rowDescription}>{profile.nickname}</Text> : null}
              <View style={styles.profileDivider} />
              <Text style={styles.fieldLabel}>ASSIGNED DRIVER</Text>
              <Text style={styles.rowTitle}>{profile.driverName || 'Driver not set'}</Text>
              {profile.driverPhone ? <Text style={styles.rowDescription}>{profile.driverPhone}</Text> : null}
            </View>
          ) : (
            <Text style={styles.rowDescription}>Add your truck registration and assigned driver to get started.</Text>
          )}
          <Pressable accessibilityRole="button" onPress={() => router.push('/truck-profile')} style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
            <Text style={styles.primaryButtonText}>{profile ? 'Edit truck & driver profile' : 'Set up truck & driver'}</Text>
            <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={theme.primaryText} size={17} />
          </Pressable>
          <View style={styles.divider} />
          <SettingsRow icon={{ ios: 'doc.text', android: 'description', web: 'description' }} title="Documents & compliance" description="RC, insurance, fitness, permit and PUC records" value="COMING LATER" />
          <SettingsRow icon={{ ios: 'wrench.and.screwdriver', android: 'build', web: 'build' }} title="Maintenance" description="Service history, costs and reminders" value="COMING LATER" />
        </View>

        <View style={styles.group}>
          <SectionTitle>APP PREFERENCES</SectionTitle>
          <PreferenceChoices title="Appearance" description="Choose light, dark or follow your device setting."
            selected={preferences.theme}
            options={[{ label: 'Light', value: 'light' }, { label: 'Dark', value: 'dark' }, { label: 'System', value: 'system' }]}
            onSelect={(value) => { void saveTheme(value); }} />
          {appearanceFeedback ? <Text style={[styles.feedback, appearanceFailed && styles.errorText]}>{appearanceFeedback}</Text> : null}
        </View>

        <View style={styles.group}>
          <SectionTitle>DATA & SYNC</SectionTitle>
          {isWorkspaceOwner ? (
            <SettingsRow icon={{ ios: 'trash', android: 'delete_outline', web: 'delete_outline' }} title="Deleted Items" description="Restore trips and financial records you deleted" onPress={() => router.push('/deleted-items')} />
          ) : null}
          <View style={styles.syncRow}>
            <View style={styles.rowIcon}><SymbolView name={{ ios: 'arrow.triangle.2.circlepath', android: 'sync', web: 'sync' }} tintColor={theme.primary} size={20} /></View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Cloud sync</Text>
              <Text style={styles.rowDescription}>Syncs automatically when you’re online. Use this button to retry now.</Text>
            </View>
            <Pressable accessibilityRole="button" disabled={syncing} onPress={() => { void runSync(); }} style={[styles.smallButton, syncing && styles.disabled]}>
              {syncing ? <ActivityIndicator size="small" color={theme.primaryText} /> : <Text style={styles.smallButtonText}>Sync now</Text>}
            </Pressable>
          </View>
          {localSyncStatus?.pendingUploads ? (
            <Text style={styles.errorText}>
              {localSyncStatus.pendingUploads} upload(s) waiting.
              {localSyncStatus.latestUploadEntityType ? ` ${localSyncStatus.latestUploadEntityType}: ` : ' '}
              {localSyncStatus.latestUploadError || 'Truck Desk will retry automatically when the connection is available.'}
            </Text>
          ) : localSyncStatus?.lastSuccessfulSyncAt ? (
            <Text style={styles.feedback}>Cloud data is up to date. Last synced {new Date(localSyncStatus.lastSuccessfulSyncAt).toLocaleString()}.</Text>
          ) : (
            <Text style={styles.aboutNote}>Automatic sync will start when your workspace connection is ready.</Text>
          )}
          {syncFeedback ? <Text style={[styles.feedback, syncFailed && styles.errorText]}>{syncFeedback}</Text> : null}
          <Text style={styles.aboutNote}>Your records remain stored on this device. Sync requires a verified workspace connection.</Text>
        </View>

        <View style={styles.group}>
          <SectionTitle>ACCOUNT</SectionTitle>
          <SettingsRow icon={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }} title="Signed in as" description={session?.user.email ?? 'Signed-in account'} />
          {signOutError ? <Text style={styles.errorText}>{signOutError}</Text> : null}
          <Pressable accessibilityRole="button" onPress={() => {
            setSignOutError('');
            void signOut().catch((error: unknown) => setSignOutError(error instanceof Error ? error.message : 'Could not sign out.'));
          }} style={({ pressed }) => [styles.signOutButton, pressed && styles.pressed]}>
            <Text style={styles.signOutButtonText}>Sign out of Truck Desk</Text>
          </Pressable>
        </View>

        <View style={styles.group}>
          <SectionTitle>ABOUT TRUCK DESK</SectionTitle>
          <SettingsRow icon={{ ios: 'truck.box', android: 'local_shipping', web: 'local_shipping' }} title="Truck Desk" description="Truck operations and trip finance records" value="MVP" />
          <Text style={styles.aboutNote}>Financial figures are based on information entered by the owner. They are not audited accounts or official compliance status.</Text>
          <Text style={styles.aboutNote}>Documents, maintenance, language selection and in-app support are not available yet.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.page },
    content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 14 },
    group: { backgroundColor: theme.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 15, paddingVertical: 13 },
    groupTitle: { color: theme.muted, fontSize: 9, fontWeight: '900', letterSpacing: 1.2, marginBottom: 12 },
    workspaceHeading: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingBottom: 13 },
    vehicleHeading: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingBottom: 12 },
    largeIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
    workspaceName: { color: theme.heading, fontSize: 15, fontWeight: '900' },
    rowIcon: { width: 30, alignItems: 'center' },
    rowContent: { flex: 1, gap: 3 },
    rowTitle: { color: theme.text, fontSize: 12, fontWeight: '800' },
    rowDescription: { color: theme.muted, fontSize: 10, lineHeight: 15 },
    rowValue: { color: theme.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
    settingsRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 60, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: theme.line },
    preferenceBlock: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: theme.line, gap: 6 },
    preferenceOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingTop: 5 },
    preferenceOption: { borderWidth: 1, borderColor: theme.line, backgroundColor: theme.subtle, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9 },
    preferenceOptionSelected: { borderColor: theme.primary },
    preferenceOptionText: { color: theme.muted, fontSize: 10, fontWeight: '800' },
    preferenceOptionTextSelected: { color: theme.primary },
    disabled: { opacity: 0.5 },
    workspaceEditor: { gap: 7, paddingVertical: 11, borderTopWidth: 1, borderTopColor: theme.line },
    fieldLabel: { color: theme.faint, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
    textInput: { minHeight: 43, borderWidth: 1, borderColor: theme.line, borderRadius: 9, paddingHorizontal: 11, color: theme.text, backgroundColor: theme.page, fontSize: 12 },
    saveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    feedback: { flex: 1, color: theme.success, fontSize: 10, lineHeight: 15 },
    errorText: { color: theme.danger, fontSize: 10, lineHeight: 15 },
    smallButton: { minWidth: 66, minHeight: 34, borderRadius: 8, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 11 },
    smallButtonText: { color: theme.primaryText, fontSize: 10, fontWeight: '900' },
    aboutNote: { color: theme.muted, fontSize: 10, lineHeight: 16, paddingTop: 8 },
    statusTag: { borderRadius: 7, paddingHorizontal: 8, paddingVertical: 5, backgroundColor: theme.subtle },
    savedTag: { borderWidth: 1, borderColor: theme.success },
    setupTag: { borderWidth: 1, borderColor: theme.warning },
    statusTagText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
    savedTagText: { color: theme.success },
    setupTagText: { color: theme.warning },
    loading: { minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 7 },
    profileSummary: { backgroundColor: theme.subtle, borderRadius: 11, padding: 12, gap: 5, marginBottom: 11 },
    profileRegistration: { color: theme.heading, fontSize: 17, fontWeight: '900', letterSpacing: 0.3 },
    profileDivider: { height: 1, backgroundColor: theme.line, marginVertical: 5 },
    primaryButton: { minHeight: 45, backgroundColor: theme.primary, borderRadius: 10, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
    primaryButtonText: { color: theme.primaryText, fontSize: 11, fontWeight: '900' },
    divider: { height: 1, backgroundColor: theme.line, marginTop: 12 },
    syncRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 9 },
    signOutButton: { minHeight: 44, borderWidth: 1, borderColor: theme.danger, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 9 },
    signOutButtonText: { color: theme.danger, fontSize: 11, fontWeight: '900' },
    pressed: { opacity: 0.72 },
  });
}
