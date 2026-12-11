import type { SQLiteDatabase } from 'expo-sqlite';

export const CLOUD_RECONCILIATION_TOKEN = Symbol('truck-desk-cloud-reconciliation');

/**
 * Restored local records have no trusted device-scoped cloud checkpoints.
 * Keep every cloud backup path closed after restore. The private reconciliation
 * capability permits only the orchestrator to replay source-key checks; it never
 * clears the durable marker itself.
 */
export async function assertCloudBackupAllowed(database: SQLiteDatabase, reconciliationToken?: symbol): Promise<void> {
  const state = await database.getFirstAsync<{ restore_requires_cloud_reconciliation: number }>(
    'SELECT restore_requires_cloud_reconciliation FROM app_safety_state WHERE id = 1',
  );
  if (state?.restore_requires_cloud_reconciliation === 1 && reconciliationToken !== CLOUD_RECONCILIATION_TOKEN) {
    throw new Error('Cloud backup is paused because this device contains restored data. Complete cloud reconciliation before backing up to avoid duplicate business and financial records.');
  }
}
