import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { File } from 'expo-file-system';
import { useSQLiteContext } from 'expo-sqlite';

import {
  getCloudReconciliationStatus,
  getLocalRestoreTargetStatus,
  inspectLocalBusinessExport,
  restoreLocalBusinessData,
  type LocalRestorePreview,
  type LocalRestoreResult,
  type CloudReconciliationStatus,
  type LocalRestoreTargetStatus,
} from '@/lib/local-export-restore';
import { verifyCurrentOwnerWorkspace } from '@/lib/restore-owner';
import { reconcileRestoredCloudBackup } from '@/lib/cloud-reconciliation';
import { useAuth } from '@/lib/auth';

function formatRupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatTimestamp(value: string): string {
  return new Date(value).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function CountRow({ label, count }: { label: string; count: number }) {
  return (
    <View style={styles.dataRow}>
      <Text style={styles.dataLabel}>{label}</Text>
      <Text style={styles.dataValue}>{count.toLocaleString('en-IN')}</Text>
    </View>
  );
}

function MoneyRow({ label, amount }: { label: string; amount: number }) {
  return (
    <View style={styles.dataRow}>
      <Text style={styles.dataLabel}>{label}</Text>
      <Text style={styles.moneyValue}>{formatRupees(amount)}</Text>
    </View>
  );
}

export default function LocalRestoreScreen() {
  const database = useSQLiteContext();
  const { session, isWorkspaceOwner, workspaceId, workspaceError } = useAuth();
  const [targetStatus, setTargetStatus] = useState<LocalRestoreTargetStatus | null>(null);
  const [cloudReconciliationStatus, setCloudReconciliationStatus] = useState<CloudReconciliationStatus | null>(null);
  const [targetLoading, setTargetLoading] = useState(true);
  const [fileLoading, setFileLoading] = useState(false);
  const [restoreLoading, setRestoreLoading] = useState(false);
  const [reconcileLoading, setReconcileLoading] = useState(false);
  const [fileSelected, setFileSelected] = useState(false);
  const [preview, setPreview] = useState<LocalRestorePreview | null>(null);
  const [payload, setPayload] = useState<unknown>(null);
  const [result, setResult] = useState<LocalRestoreResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      getLocalRestoreTargetStatus(database),
      getCloudReconciliationStatus(database),
    ])
      .then(([status, reconciliation]) => {
        if (!active) return;
        setTargetStatus(status);
        setCloudReconciliationStatus(reconciliation);
      })
      .catch((reason: unknown) => {
        if (active) {
          setTargetStatus({
            canRestore: false,
            reason: reason instanceof Error ? reason.message : 'Could not inspect this device.',
          });
          setCloudReconciliationStatus(null);
        }
      })
      .finally(() => {
        if (active) setTargetLoading(false);
      });
    return () => { active = false; };
  }, [database]);

  async function handleChooseFile() {
    setError('');
    if (!session || isWorkspaceOwner !== true || !workspaceId) {
      setError('Only a signed-in, verified workspace owner can select a restore file.');
      return;
    }
    if (Platform.OS === 'web') {
      setError('The native file picker is available in the Android and iOS app, not the web companion.');
      return;
    }
    if (!targetStatus?.canRestore) {
      setError(targetStatus?.reason ?? 'This device is not ready for a restore.');
      return;
    }

    setFileLoading(true);
    setPreview(null);
    setPayload(null);
    setFileSelected(false);
    try {
      const selection = await File.pickFileAsync({
        mimeTypes: ['application/json', 'text/json', 'text/plain'],
      });
      if (selection.canceled) return;

      const fileText = await selection.result.text();
      const parsed: unknown = JSON.parse(fileText);
      const nextPreview = inspectLocalBusinessExport(parsed);

      setPayload(parsed);
      setPreview(nextPreview);
      setFileSelected(true);
    } catch (reason) {
      setError(reason instanceof Error
        ? reason.message
        : 'Could not read this file. Select a valid Truck Desk JSON export.');
    } finally {
      setFileLoading(false);
    }
  }

  async function performRestore() {
    if (!payload || !preview || !workspaceId || !session || isWorkspaceOwner !== true) {
      setError('The restore preview or verified owner session is no longer available.');
      return;
    }

    setRestoreLoading(true);
    setError('');
    try {
      await verifyCurrentOwnerWorkspace(workspaceId);
      const restored = await restoreLocalBusinessData(database, payload);
      setResult(restored);
      setCloudReconciliationStatus({ required: true, available: restored.cloudReconciliationAvailable });
      setPayload(null);
      setPreview(null);
      setFileSelected(false);
      setTargetStatus({
        canRestore: false,
        reason: 'Restored records are local-only until cloud reconciliation is completed.',
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Restore failed. No records were imported.');
    } finally {
      setRestoreLoading(false);
    }
  }

  async function performCloudReconciliation() {
    if (!cloudReconciliationStatus?.required || !cloudReconciliationStatus.available || !session || !workspaceId || isWorkspaceOwner !== true) {
      setError('This restore has no usable source-device identity or verified owner session.');
      return;
    }
    setReconcileLoading(true);
    setError('');
    try {
      await verifyCurrentOwnerWorkspace(workspaceId);
      await reconcileRestoredCloudBackup(database, session.user.id, workspaceId);
      setCloudReconciliationStatus({ required: false, available: false });
      setResult((current) => current ? { ...current, cloudBackupPaused: false, cloudReconciliationAvailable: false } : current);
    } catch (reason) {
      setError(reason instanceof Error
        ? reason.message
        : 'Cloud reconciliation could not be completed. Backup remains paused; retry after reviewing the message.');
    } finally {
      setReconcileLoading(false);
    }
  }

  function confirmCloudReconciliation() {
    Alert.alert(
      'Reconcile with this cloud workspace?',
      'Truck Desk will compare the restored records using their original device-scoped source keys, then rebuild local cloud checkpoints. Existing cloud changes or mismatched records will stop the process. The cloud-backup safety lock is removed only after every ledger completes successfully.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reconcile cloud records', onPress: () => { void performCloudReconciliation(); } },
      ],
    );
  }

  function confirmRestore() {
    Alert.alert(
      'Restore these business records?',
      'This export has no cryptographic proof of origin. Confirm that it belongs to this business workspace. It will be written only to an empty local database; it cannot merge with existing records. After a successful restore, every cloud backup action will remain paused until a separate reconciliation process is completed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore records',
          style: 'destructive',
          onPress: () => { void performRestore(); },
        },
      ],
    );
  }

  const ownerReady = Boolean(session && isWorkspaceOwner === true && workspaceId);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backButton}>
        <Text style={styles.backText}>‹  Settings</Text>
      </Pressable>

      <Text style={styles.eyebrow}>DATA & PRIVACY</Text>
      <Text style={styles.title}>Restore business records</Text>
      <Text style={styles.subtitle}>
        Recover a Truck Desk JSON export onto an empty device database. The selected file stays on this device.
      </Text>

      <View style={styles.warningCard}>
        <Text style={styles.warningTitle}>Read before continuing</Text>
        <Text style={styles.warningText}>
          Restore does not merge or overwrite. All local business tables must be empty. The export does not prove which workspace created it; only restore a file that belongs to this business. A successful restore pauses cloud backup. Version 2 exports retain the original device-scoped identity and can reconcile automatically only when every cloud record matches; older exports without that identity remain local-only.
        </Text>
      </View>

      {!ownerReady ? (
        <View style={styles.blockCard}>
          <Text style={styles.blockTitle}>Workspace owner access required</Text>
          <Text style={styles.bodyText}>
            {workspaceError || 'Sign in with the account that owns this Truck Desk workspace. Managers and viewers cannot restore business data.'}
          </Text>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>1. Check this device</Text>
          <Text style={styles.metaText}>Owner access verified for {session?.user.email ?? 'the signed-in account'}.</Text>
          {targetLoading ? (
            <View style={styles.inlineLoading}>
              <ActivityIndicator color="#315F91" />
              <Text style={styles.bodyText}>Checking local database…</Text>
            </View>
          ) : targetStatus?.canRestore ? (
            <Text style={styles.readyText}>Ready: all business tables and cloud checkpoints are empty.</Text>
          ) : (
            <Text style={styles.errorText}>{targetStatus?.reason ?? 'This device is not ready for restore.'}</Text>
          )}
          <Text style={styles.cardTitle}>2. Select your JSON export</Text>
          <Pressable
            accessibilityRole="button"
            disabled={fileLoading || restoreLoading || targetLoading || !targetStatus?.canRestore}
            onPress={() => { void handleChooseFile(); }}
            style={({ pressed }) => [
              styles.primaryButton,
              (pressed || fileLoading || !targetStatus?.canRestore) && styles.buttonMuted,
            ]}
          >
            {fileLoading ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
            <Text style={styles.primaryButtonText}>
              {fileLoading ? 'Reading export…' : fileSelected ? 'Choose a different file' : 'Choose JSON export'}
            </Text>
          </Pressable>
          <Text style={styles.footnote}>
            Choose a file created by Truck Desk. The entire file is validated before any database write begins.
          </Text>
        </View>
      )}

      {preview ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>3. Review before restore</Text>
          <Text style={styles.metaText}>Exported {formatTimestamp(preview.exportedAt)} · Schema v{preview.databaseSchemaVersion}</Text>
          <Text style={styles.metaText}>{preview.cloudReconciliationAvailable ? 'Original cloud backup identity found.' : 'No original device identity; automatic cloud reconciliation will not be available.'}</Text>
          <Text style={styles.sectionLabel}>RECORDS TO RESTORE</Text>
          <CountRow label="Trucks" count={preview.counts.trucks} />
          <CountRow label="Drivers" count={preview.counts.drivers} />
          <CountRow label="Truck/driver assignments" count={preview.counts.truck_driver_assignments} />
          <CountRow label="Trips" count={preview.counts.trips} />
          <CountRow label="Freight collections" count={preview.counts.trip_collections} />
          <CountRow label="Trip expenses" count={preview.counts.trip_expenses} />
          <CountRow label="Driver settlements" count={preview.counts.driver_settlements} />
          <CountRow label="Driver payments" count={preview.counts.driver_settlement_payments} />

          <Text style={styles.sectionLabel}>FINANCIAL TOTALS</Text>
          <MoneyRow label="Agreed freight" amount={preview.totalsPaise.agreedFreight} />
          <MoneyRow label="Collections" amount={preview.totalsPaise.collections} />
          <MoneyRow label="Trip expenses" amount={preview.totalsPaise.expenses} />
          <MoneyRow label="Driver amount due" amount={preview.totalsPaise.driverDue} />
          <MoneyRow label="Driver payments" amount={preview.totalsPaise.driverPayments} />

          <Pressable
            accessibilityRole="button"
            disabled={restoreLoading || !targetStatus?.canRestore || !ownerReady}
            onPress={confirmRestore}
            style={({ pressed }) => [styles.restoreButton, pressed && styles.buttonMuted]}
          >
            {restoreLoading ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
            <Text style={styles.primaryButtonText}>
              {restoreLoading ? 'Restoring records…' : 'Confirm and restore'}
            </Text>
          </Pressable>
          <Text style={styles.footnote}>
            Confirm only if these totals and record counts match the export you intended to recover.
          </Text>
        </View>
      ) : null}

      {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}

      {result ? (
        <View style={styles.successCard}>
          <Text style={styles.successTitle}>Restore completed</Text>
          <Text style={styles.bodyText}>Restored {Object.values(result.counts).reduce((sum, count) => sum + count, 0).toLocaleString('en-IN')} records on {formatTimestamp(result.restoredAt)}.</Text>
          <MoneyRow label="Collections" amount={result.totalsPaise.collections} />
          <MoneyRow label="Trip expenses" amount={result.totalsPaise.expenses} />
          <MoneyRow label="Driver amount due" amount={result.totalsPaise.driverDue} />
          <MoneyRow label="Driver payments" amount={result.totalsPaise.driverPayments} />
          {result.cloudBackupPaused ? (
            <Text style={styles.warningText}>
              Cloud backup remains paused until the reconciliation status below is resolved.
            </Text>
          ) : (
            <Text style={styles.readyText}>Cloud reconciliation completed. Normal backup is enabled.</Text>
          )}
        </View>
      ) : null}

      {cloudReconciliationStatus?.required ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Cloud reconciliation required</Text>
          {cloudReconciliationStatus.available ? (
            <>
              <Text style={styles.bodyText}>
                The original device identity is available. Truck Desk will replay the existing source-key checks for every ledger. A mismatch or partial failure keeps backup paused; you can safely retry after resolving the reported issue.
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={reconcileLoading || !ownerReady}
                onPress={confirmCloudReconciliation}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonMuted]}
              >
                {reconcileLoading ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
                <Text style={styles.primaryButtonText}>
                  {reconcileLoading ? 'Reconciling cloud records…' : 'Reconcile and link cloud records'}
                </Text>
              </Pressable>
            </>
          ) : (
            <Text style={styles.warningText}>
              This export has no original device identity. Automatic reconciliation is unsafe; cloud backup remains paused. Review the existing cloud workspace before creating any copies.
            </Text>
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  content: { padding: 20, paddingTop: 22, paddingBottom: 40, gap: 14 },
  backButton: { alignSelf: 'flex-start', paddingVertical: 4, paddingRight: 12 },
  backText: { color: '#315F91', fontSize: 13, fontWeight: '800' },
  eyebrow: { color: '#8290A3', fontSize: 10, fontWeight: '900', letterSpacing: 1.3 },
  title: { color: '#14243A', fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  subtitle: { color: '#718096', fontSize: 12, lineHeight: 19 },
  warningCard: { backgroundColor: '#FFF6E8', borderColor: '#F2D7A8', borderWidth: 1, borderRadius: 13, padding: 13, gap: 6 },
  warningTitle: { color: '#80551B', fontSize: 12, fontWeight: '900' },
  warningText: { color: '#805F32', fontSize: 11, lineHeight: 17 },
  blockCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 15, gap: 7, borderWidth: 1, borderColor: '#E4EAF1' },
  blockTitle: { color: '#24364D', fontSize: 14, fontWeight: '900' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 15, gap: 11, borderWidth: 1, borderColor: '#E4EAF1' },
  cardTitle: { color: '#24364D', fontSize: 13, fontWeight: '900', marginTop: 3 },
  bodyText: { color: '#718096', fontSize: 11, lineHeight: 17 },
  inlineLoading: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 5 },
  readyText: { color: '#23734F', fontSize: 11, lineHeight: 17, fontWeight: '700' },
  errorText: { color: '#A52D2D', fontSize: 11, lineHeight: 17 },
  primaryButton: { minHeight: 47, borderRadius: 11, backgroundColor: '#244C75', paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9 },
  restoreButton: { minHeight: 48, borderRadius: 11, backgroundColor: '#9A3C32', paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9, marginTop: 8 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  buttonMuted: { opacity: 0.55 },
  footnote: { color: '#8793A2', fontSize: 9, lineHeight: 14 },
  metaText: { color: '#8793A2', fontSize: 10 },
  sectionLabel: { color: '#8290A3', fontSize: 9, fontWeight: '900', letterSpacing: 1.1, marginTop: 8 },
  dataRow: { minHeight: 29, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#F0F2F5', gap: 12 },
  dataLabel: { color: '#718096', fontSize: 10, flex: 1 },
  dataValue: { color: '#24364D', fontSize: 11, fontWeight: '800' },
  moneyValue: { color: '#24364D', fontSize: 10, fontWeight: '800', fontVariant: ['tabular-nums'] },
  successCard: { backgroundColor: '#FFFFFF', borderColor: '#B8DCC7', borderWidth: 1, borderRadius: 14, padding: 15, gap: 8 },
  successTitle: { color: '#23734F', fontSize: 15, fontWeight: '900' },
});
