import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@truck-desk/domain';

import { getSupabaseClient } from '@/lib/supabase';
import { verifyCurrentOwnerWorkspace } from '@/lib/restore-owner';
import { CLOUD_RECONCILIATION_TOKEN } from './cloud-backup-safety.ts';
import { backupTruckProfileToCloud } from './cloud-backup.ts';
import { backupTripsToCloud } from './trip-cloud-backup.ts';
import { backupTripCollectionsToCloud } from './collection-cloud-backup.ts';
import { backupTripExpensesToCloud } from './expense-cloud-backup.ts';
import { backupDriverSettlementsToCloud } from './driver-settlement-cloud-backup.ts';

type RestoreSafetyState = {
  restore_requires_cloud_reconciliation: number;
  restore_source_device_id: string | null;
};

type CloudBackupState = {
  user_id: string;
  workspace_id: string;
  device_id: string;
};

export interface CloudReconciliationResult {
  vehicleBackedUp: boolean;
  driversBackedUp: number;
  tripsBackedUp: number;
  collectionsBackedUp: number;
  expensesBackedUp: number;
  settlementsBackedUp: number;
  paymentsBackedUp: number;
  reconciledAt: string;
}

/**
 * Rebuilds device-scoped checkpoints by replaying the existing idempotent
 * backup paths with the source device identity captured in the export.
 * The durable safety marker is cleared only after every ledger succeeds.
 */
export async function reconcileRestoredCloudBackup(
  database: SQLiteDatabase,
  userId: string,
  workspaceId: string,
): Promise<CloudReconciliationResult> {
  if (!userId || !workspaceId) {
    throw new Error('A signed-in owner and verified workspace are required for cloud reconciliation.');
  }

  const safety = await database.getFirstAsync<RestoreSafetyState>(
    'SELECT restore_requires_cloud_reconciliation, restore_source_device_id FROM app_safety_state WHERE id = 1',
  );
  if (safety?.restore_requires_cloud_reconciliation !== 1) {
    throw new Error('This device has no pending restore reconciliation.');
  }
  const sourceDeviceId = safety.restore_source_device_id;
  if (!sourceDeviceId) {
    throw new Error('This export has no source-device identity. Automatic cloud reconciliation is unsafe; keep backup paused and review the cloud workspace before taking further action.');
  }

  await verifyCurrentOwnerWorkspace(workspaceId);
  const supabase: SupabaseClient<Database> = getSupabaseClient();
  const { data: membership, error: membershipError } = await supabase
    .from('workspace_members')
    .select('user_id')
    .eq('workspace_id', workspaceId)
    .eq('role', 'owner')
    .maybeSingle();
  if (membershipError || !membership || membership.user_id !== userId) {
    throw new Error('The signed-in Clerk account changed. Sign in as the owner of this workspace and retry reconciliation.');
  }

  const existing = await database.getFirstAsync<CloudBackupState>(
    'SELECT user_id, workspace_id, device_id FROM cloud_backup_state WHERE id = 1',
  );
  if (existing && (
    existing.user_id !== userId ||
    existing.workspace_id !== workspaceId ||
    existing.device_id !== sourceDeviceId
  )) {
    throw new Error('This device already has a different cloud backup identity. Reconciliation is blocked to protect the existing account and records.');
  }

  if (!existing) {
    await database.runAsync(
      'INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id, last_backup_at) VALUES (1, ?, ?, ?, NULL)',
      userId,
      workspaceId,
      sourceDeviceId,
    );
  }

  // These functions already compare source keys and record snapshots. They
  // are replay-safe: a partial failure leaves the marker set and can be retried.
  const profile = await backupTruckProfileToCloud(
    database, supabase, userId, CLOUD_RECONCILIATION_TOKEN,
  );
  const trips = await backupTripsToCloud(
    database, supabase, userId, CLOUD_RECONCILIATION_TOKEN,
  );
  const collections = await backupTripCollectionsToCloud(
    database, supabase, userId, CLOUD_RECONCILIATION_TOKEN,
  );
  const expenses = await backupTripExpensesToCloud(
    database, supabase, userId, CLOUD_RECONCILIATION_TOKEN,
  );
  const settlements = await backupDriverSettlementsToCloud(
    database, supabase, userId, CLOUD_RECONCILIATION_TOKEN,
  );

  await database.withExclusiveTransactionAsync(async (transaction) => {
    const current = await transaction.getFirstAsync<RestoreSafetyState>(
      'SELECT restore_requires_cloud_reconciliation, restore_source_device_id FROM app_safety_state WHERE id = 1',
    );
    if (current?.restore_requires_cloud_reconciliation !== 1 ||
        current.restore_source_device_id !== sourceDeviceId) {
      throw new Error('Restore safety state changed during reconciliation. Cloud backup remains paused.');
    }

    await transaction.runAsync(
      'UPDATE app_safety_state SET restore_requires_cloud_reconciliation = 0, restore_source_device_id = NULL WHERE id = 1',
    );
    const verified = await transaction.getFirstAsync<RestoreSafetyState>(
      'SELECT restore_requires_cloud_reconciliation, restore_source_device_id FROM app_safety_state WHERE id = 1',
    );
    if (verified?.restore_requires_cloud_reconciliation !== 0 || verified.restore_source_device_id !== null) {
      throw new Error('Could not safely finish cloud reconciliation. Cloud backup remains paused.');
    }
  });

  return {
    vehicleBackedUp: profile.vehicleBackedUp,
    driversBackedUp: profile.driversBackedUp,
    tripsBackedUp: trips.tripsBackedUp,
    collectionsBackedUp: collections.collectionsBackedUp,
    expensesBackedUp: expenses.expensesBackedUp,
    settlementsBackedUp: settlements.settlementsBackedUp,
    paymentsBackedUp: settlements.paymentsBackedUp,
    reconciledAt: new Date().toISOString(),
  };
}
