import { useCallback, useState } from 'react';
import { router, Stack, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { useSQLiteContext } from 'expo-sqlite';
import { formatMoney } from '@truck-desk/domain';
import { formatTripNumber } from '@/lib/database';
import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';
import { useAuth } from '@/lib/auth';
import { useAppTheme } from '@/lib/theme';
import { getLocalSyncStatus, listDeletedItems, restoreDeletedItem, type DeletedItemRecord, type DeletedItemType, type LocalSyncStatus } from '@/lib/database';

const LABELS: Record<DeletedItemType, string> = {
  trip: 'Trip', collection: 'Collection', expense: 'Expense',
  settlement: 'Driver settlement', payment: 'Driver payment',
};
function formatDeletedDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}
export default function DeletedItemsScreen() {
  const database = useSQLiteContext();
  const { isWorkspaceOwner } = useAuth();
  const { showAlert } = useAppAlert();
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [items, setItems] = useState<DeletedItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [syncStatus, setSyncStatus] = useState<LocalSyncStatus | null>(null);
  const refresh = useCallback(async () => {
    const [rows, status] = await Promise.all([listDeletedItems(database), getLocalSyncStatus(database).catch(() => null)]);
    setItems(rows);
    setSyncStatus(status);
    setError('');
  }, [database]);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } catch {
      setError('Could not refresh Deleted Items. Please try again.');
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    Promise.all([listDeletedItems(database), getLocalSyncStatus(database).catch(() => null)]).then(([rows, status]) => {
      if (active) { setItems(rows); setSyncStatus(status); setError(''); }
    }).catch(() => {
      if (active) setError('Could not load Deleted Items. Please try again.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [database]));
  function confirmRestore(item: DeletedItemRecord) {
    showAlert({
      title: item.type === 'trip' ? 'Restore this trip?' : item.type === 'settlement' ? 'Restore this settlement?' : 'Restore this record?',
      message: item.type === 'trip'
        ? 'The trip and linked records deleted with it will return to active records.'
        : item.type === 'settlement'
          ? 'The settlement and its payment history will return to the trip.'
          : 'This record will return to active totals and history.',
      actions: [
        { label: 'Cancel', style: 'cancel' },
        { label: 'Restore', onPress: () => {
          setRestoringId(item.id);
          void restoreDeletedItem(database, item.type, item.id).then(async () => {
            showAlert({
              title: 'Record restored',
              message: 'Restored on this device. Truck Desk will sync the change automatically when a connection is available.',
            });
            await refresh().catch(() => setError('The record was restored, but the list could not refresh. Pull down to try again.'));
          }).catch((reason: unknown) => {
            showAlert({ title: 'Could not restore record', message: reason instanceof Error ? reason.message : 'Please try again.' });
          }).finally(() => setRestoringId(null));
        }},
      ],
    });
  }
  if (!isWorkspaceOwner) {
    return (
      <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
        <View style={styles.content}>
          <Text style={styles.muted}>Only the workspace owner can restore deleted records.</Text>
          <Pressable accessibilityRole="button" onPress={() => router.replace('/(tabs)/settings')} style={styles.backLink}>
            <Text style={styles.backLinkText}>Back to Settings</Text>
          </Pressable>
        </View>
      </SafeAreaView>
      </>
    );
  }
  return (
    <>
    <Stack.Screen options={{ headerShown: false }} />
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}
      >
        <ScreenHeader backHref="/(tabs)/settings" backLabel="Settings" eyebrow="ACCOUNT" title="Deleted Items" subtitle="Restore trips and financial records you deleted." />
        <View style={styles.infoCard}>
          <SymbolView name={{ ios: 'clock.arrow.circlepath', android: 'history', web: 'history' }} tintColor={theme.primary} size={20} />
          <Text style={styles.infoText}>Deleted records stay here until restored. They are excluded from active totals and reports. Changes save locally first and sync automatically when a connection is available.</Text>
        </View>
        {syncStatus ? (
          <View style={styles.syncCard}>
            <View style={styles.syncIcon}>
              <SymbolView
                name={{ ios: syncStatus.failedUploads + syncStatus.failedDownloads > 0 ? 'exclamationmark.icloud' : 'icloud.and.arrow.up', android: syncStatus.failedUploads + syncStatus.failedDownloads > 0 ? 'cloud_off' : 'cloud_upload', web: syncStatus.failedUploads + syncStatus.failedDownloads > 0 ? 'cloud_off' : 'cloud_upload' }}
                tintColor={syncStatus.failedUploads + syncStatus.failedDownloads > 0 ? theme.warning : theme.primary}
                size={19}
              />
            </View>
            <View style={styles.syncContent}>
              <Text style={styles.syncTitle}>
                {syncStatus.failedUploads + syncStatus.failedDownloads > 0
                  ? 'Sync needs attention'
                  : syncStatus.pendingUploads + syncStatus.pendingDownloads > 0
                    ? 'Sync pending'
                    : syncStatus.lastSuccessfulSyncAt
                      ? 'Sync up to date'
                      : 'No pending changes'}
              </Text>
              <Text style={styles.syncText}>
                {syncStatus.failedUploads + syncStatus.failedDownloads > 0
                  ? 'Some changes have not reached the cloud yet. Your records are safe on this device; Truck Desk will retry automatically.'
                  : syncStatus.pendingUploads + syncStatus.pendingDownloads > 0
                    ? `${syncStatus.pendingUploads + syncStatus.pendingDownloads} change${syncStatus.pendingUploads + syncStatus.pendingDownloads === 1 ? '' : 's'} are still being synchronized.`
                    : syncStatus.lastSuccessfulSyncAt
                      ? `Last successful sync: ${formatDeletedDate(syncStatus.lastSuccessfulSyncAt)}`
                      : 'No changes are waiting to sync.'}
              </Text>
            </View>
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {loading ? (
          <View style={styles.state}><ActivityIndicator color={theme.primary} /><Text style={styles.muted}>Loading deleted records…</Text></View>
        ) : items.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}><SymbolView name={{ ios: 'trash.slash', android: 'delete_outline', web: 'delete_outline' }} tintColor={theme.muted} size={25} /></View>
            <Text style={styles.emptyTitle}>Nothing deleted</Text>
            <Text style={styles.muted}>Records you delete will appear here, ready to restore.</Text>
          </View>
        ) : (
          <>
            <View style={styles.countRow}><Text style={styles.sectionTitle}>Recently deleted</Text><Text style={styles.count}>{items.length} {items.length === 1 ? 'record' : 'records'}</Text></View>
            {items.map((item) => (
              <View key={item.type + ':' + item.id} style={styles.itemCard}>
                <View style={styles.itemTop}>
                  <View style={styles.typePill}><Text style={styles.typeText}>{LABELS[item.type]}</Text></View>
                  <Text style={styles.deletedDate}>{formatDeletedDate(item.deletedAt)}</Text>
                </View>
                {item.type === 'trip' && item.tripNumber !== null ? <Text style={styles.tripNumber}>TRIP {formatTripNumber(item.tripNumber)}</Text> : null}
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.itemSubtitle}>{item.subtitle}</Text>
                <View style={styles.itemBottom}>
                  <View style={styles.amountBlock}>
                    {item.amountPaise !== null ? <Text style={styles.amount}>{formatMoney(item.amountPaise, item.currencyCode)}</Text> : null}
                    {item.type === 'trip' || item.type === 'settlement' ? <Text style={styles.linkedText}>{item.linkedCount} linked {item.linkedCount === 1 ? 'record' : 'records'}</Text> : null}
                  </View>
                  <Pressable accessibilityRole="button" disabled={restoringId === item.id} onPress={() => confirmRestore(item)}
                    style={[styles.restoreButton, restoringId === item.id && styles.disabled]}>
                    <SymbolView name={{ ios: 'arrow.uturn.backward', android: 'restore', web: 'restore' }} tintColor={theme.primaryText} size={15} />
                    <Text style={styles.restoreText}>{restoringId === item.id ? 'Restoring…' : 'Restore'}</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
    </>
  );
}
function createStyles(theme: ReturnType<typeof useAppTheme>) {
  return StyleSheet.create({
    screen: { flex: 1 }, content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 12 },
    infoCard: { borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 15, backgroundColor: theme.surface, flexDirection: 'row', alignItems: 'center', gap: 12 },
    infoText: { flex: 1, color: theme.muted, fontSize: 12, lineHeight: 18 },
    syncCard: { borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 14, backgroundColor: theme.surface, flexDirection: 'row', alignItems: 'center', gap: 11 },
    syncIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
    syncContent: { flex: 1, gap: 4 }, syncTitle: { color: theme.text, fontSize: 12, fontWeight: '900' },
    syncText: { color: theme.muted, fontSize: 11, lineHeight: 16 }, state: { padding: 30, alignItems: 'center', gap: 10 },
    muted: { color: theme.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' }, error: { color: theme.danger, fontSize: 12, lineHeight: 18 },
    countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, sectionTitle: { color: theme.heading, fontSize: 16, fontWeight: '900' },
    count: { color: theme.muted, fontSize: 11, fontWeight: '800' }, itemCard: { borderRadius: 17, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, padding: 15, gap: 10 },
    itemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, typePill: { backgroundColor: theme.subtle, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 },
    typeText: { color: theme.primary, fontSize: 9, fontWeight: '900', letterSpacing: 0.35 }, deletedDate: { color: theme.muted, fontSize: 10, fontWeight: '700' },
    tripNumber: { color: theme.primary, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
    itemTitle: { color: theme.heading, fontSize: 15, fontWeight: '900' }, itemSubtitle: { color: theme.muted, fontSize: 12, lineHeight: 18 },
    itemBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 3 }, amountBlock: { flex: 1, gap: 4 },
    amount: { color: theme.text, fontSize: 15, fontWeight: '900' }, linkedText: { color: theme.muted, fontSize: 10, fontWeight: '700' },
    restoreButton: { minHeight: 44, borderRadius: 11, paddingHorizontal: 14, backgroundColor: theme.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    restoreText: { color: theme.primaryText, fontSize: 12, fontWeight: '900' }, disabled: { opacity: 0.55 },
    emptyCard: { borderRadius: 17, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, padding: 26, alignItems: 'center', gap: 10 },
    emptyIcon: { width: 52, height: 52, borderRadius: 15, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
    emptyTitle: { color: theme.heading, fontSize: 16, fontWeight: '900' }, backLink: { alignItems: 'center', paddingVertical: 12 },
    backLinkText: { color: theme.primary, fontSize: 12, fontWeight: '800' },
  });
}
