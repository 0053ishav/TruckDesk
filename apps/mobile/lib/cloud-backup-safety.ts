import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Restored local records have no trusted device-scoped cloud checkpoints.
 * Keep every cloud backup path closed until a future reconciliation flow clears
 * the durable restore marker after verifying and linking the owner's workspace.
 */
export async function assertCloudBackupAllowed(database: SQLiteDatabase): Promise<void> {
  const state = await database.getFirstAsync<{ restore_requires_cloud_reconciliation: number }>(
    'SELECT restore_requires_cloud_reconciliation FROM app_safety_state WHERE id = 1',
  );
  if (state?.restore_requires_cloud_reconciliation === 1) {
    throw new Error('Cloud backup is paused because this device contains restored data. Complete cloud reconciliation before backing up to avoid duplicate business and financial records.');
  }
}
