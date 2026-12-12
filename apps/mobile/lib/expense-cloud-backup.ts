import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@truck-desk/domain';
import { assertCloudBackupAllowed } from './cloud-backup-safety.ts';

type BackupState = {
  user_id: string;
  workspace_id: string;
  device_id: string;
};

type LocalExpense = {
  id: string;
  trip_id: string;
  truck_id: string;
  amount_paise: number;
  category: 'diesel' | 'toll' | 'driver_allowance' | 'food' | 'loading_unloading' | 'repair_maintenance' | 'other';
  incurred_at: string;
  note: string | null;
  created_at: string;
  updated_at: string;
};

type ExpenseCheckpoint = {
  expense_id: string;
  source_record_id: string;
  remote_id: string;
  last_local_updated_at: string;
  last_remote_created_at: string;
};

type LocalLink = { local_id: string; remote_id: string };
type TripLink = { trip_id: string; remote_id: string };

export type CloudExpenseBackupResult = {
  expensesBackedUp: number;
  backedUpAt: string;
};

function sameNullable(left: string | null, right: string | null): boolean {
  return (left ?? null) === (right ?? null);
}

function sameTimestamp(left: string, right: string): boolean {
  return new Date(left).getTime() === new Date(right).getTime();
}

function expenseBackupError(message?: string): Error {
  if (message?.includes('23505') || message?.includes('duplicate key')) {
    return new Error('A matching expense already exists in the cloud. Backup paused to prevent a duplicate.');
  }
  return new Error('Trip expense backup could not be completed. Local expense records are unchanged; check your connection and retry.');
}

/**
 * One-way backup of trip operating expenses into the separate cloud expenses ledger.
 * It requires profile and trip links, never edits an existing cloud expense, and
 * preserves cloud-side voids. A local edit or deletion after backup pauses the run.
 */
export async function backupTripExpensesToCloud(
  database: SQLiteDatabase,
  supabase: SupabaseClient<Database>,
  userId: string,
  reconciliationToken?: symbol,
): Promise<CloudExpenseBackupResult> {
  await assertCloudBackupAllowed(database, reconciliationToken);
  const state = await database.getFirstAsync<BackupState>(
    'SELECT user_id, workspace_id, device_id FROM cloud_backup_state WHERE id = 1',
  );
  if (!state) {
    throw new Error('Back up the truck and driver register first. Expense backup needs those cloud links.');
  }
  if (state.user_id !== userId) {
    throw new Error('This device is linked to a different Truck Desk account. Expense backup is blocked.');
  }

  const { data: membership, error: membershipError } = await supabase
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .eq('workspace_id', state.workspace_id)
    .eq('role', 'owner')
    .maybeSingle();
  if (membershipError || !membership) {
    throw new Error('Your owner workspace could not be verified. Expense backup is blocked.');
  }

  const expenses = await database.getAllAsync<LocalExpense>(`
    SELECT e.id, e.trip_id, t.truck_id, e.amount_paise, e.category,
           e.incurred_at, e.note, e.created_at, e.updated_at
    FROM trip_expenses e
    INNER JOIN trips t ON t.id = e.trip_id
    ORDER BY e.created_at ASC, e.id ASC
  `);

  const checkpoints = await database.getAllAsync<ExpenseCheckpoint>(`
    SELECT expense_id, source_record_id, remote_id,
           last_local_updated_at, last_remote_created_at
    FROM cloud_trip_expense_backup_records
  `);
  const localExpenseIds = new Set(expenses.map((expense) => expense.id));
  for (const checkpoint of checkpoints) {
    if (!localExpenseIds.has(checkpoint.expense_id)) {
      throw new Error('A previously backed-up expense was deleted on this device. Backup paused to protect the financial history.');
    }
  }

  if (expenses.length === 0) {
    const backedUpAt = new Date().toISOString();
    await database.runAsync(
      'UPDATE cloud_backup_state SET last_expense_backup_at = ? WHERE id = 1',
      backedUpAt,
    );
    return { expensesBackedUp: 0, backedUpAt };
  }

  const tripLinks = await database.getAllAsync<TripLink>(
    'SELECT trip_id, remote_id FROM cloud_trip_backup_records',
  );
  const remoteTripByLocalId = new Map(tripLinks.map((link) => [link.trip_id, link.remote_id]));
  const vehicleLinks = await database.getAllAsync<LocalLink>(
    "SELECT local_id, remote_id FROM cloud_backup_records WHERE entity_type = 'vehicle'",
  );
  const remoteVehicleByLocalId = new Map(vehicleLinks.map((link) => [link.local_id, link.remote_id]));

  async function getCheckpoint(expenseId: string): Promise<ExpenseCheckpoint | null> {
    return database.getFirstAsync<ExpenseCheckpoint>(
      `SELECT expense_id, source_record_id, remote_id,
              last_local_updated_at, last_remote_created_at
       FROM cloud_trip_expense_backup_records WHERE expense_id = ?`,
      expenseId,
    );
  }

  async function saveCheckpoint(
    expense: LocalExpense,
    sourceRecordId: string,
    remoteId: string,
    remoteCreatedAt: string,
  ): Promise<void> {
    await database.runAsync(
      `INSERT INTO cloud_trip_expense_backup_records (
        expense_id, source_record_id, remote_id,
        last_local_updated_at, last_remote_created_at
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(expense_id) DO UPDATE SET
        source_record_id = excluded.source_record_id,
        remote_id = excluded.remote_id,
        last_local_updated_at = excluded.last_local_updated_at,
        last_remote_created_at = excluded.last_remote_created_at`,
      expense.id,
      sourceRecordId,
      remoteId,
      expense.updated_at,
      remoteCreatedAt,
    );
  }

  let backedUpCount = 0;

  for (const expense of expenses) {
    const remoteTripId = remoteTripByLocalId.get(expense.trip_id);
    const remoteVehicleId = remoteVehicleByLocalId.get(expense.truck_id);
    if (!remoteTripId || !remoteVehicleId) {
      throw new Error('An expense belongs to a trip or truck that has not been backed up. Back up the profile and all trip records first.');
    }

    const sourceRecordId = `${state.device_id}:trip_expense:${expense.id}`;
    const previous = await getCheckpoint(expense.id);
    const { data: remote, error: remoteError } = await supabase
      .from('expenses')
      .select('id, source_record_id, trip_id, vehicle_id, category, amount_paise, expense_date, notes, created_at, voided_at, void_reason')
      .eq('workspace_id', state.workspace_id)
      .eq('source_record_id', sourceRecordId)
      .maybeSingle();

    if (remoteError) throw expenseBackupError(remoteError.message);
    if (previous && !remote) {
      throw new Error('A previously backed-up expense is missing from the cloud. Backup paused to avoid creating a duplicate.');
    }

    const matchesLocal = remote
      ? remote.trip_id === remoteTripId &&
        remote.vehicle_id === remoteVehicleId &&
        remote.category === expense.category &&
        remote.amount_paise === expense.amount_paise &&
        remote.expense_date === expense.incurred_at.slice(0, 10) &&
        sameNullable(remote.notes, expense.note) &&
        sameTimestamp(remote.created_at, expense.created_at)
      : false;

    if (remote && !matchesLocal) {
      throw new Error('A cloud expense with this device key has different details. Backup paused to protect the financial record.');
    }

    if (remote && previous) {
      const localChanged = expense.updated_at !== previous.last_local_updated_at;
      const remoteCreatedAtChanged = !sameTimestamp(remote.created_at, previous.last_remote_created_at);
      if (localChanged || remoteCreatedAtChanged) {
        throw new Error('This expense changed after its last backup. Backup paused to protect the expense history.');
      }
      // A cloud-side void is intentional and is never reversed by mobile backup.
      backedUpCount += 1;
      continue;
    }

    if (remote) {
      // Recover if the cloud insert succeeded but saving the local checkpoint failed.
      await saveCheckpoint(expense, sourceRecordId, remote.id, remote.created_at);
      backedUpCount += 1;
      continue;
    }

    const { data: possibleDuplicate, error: duplicateError } = await supabase
      .from('expenses')
      .select('id, source_record_id')
      .eq('workspace_id', state.workspace_id)
      .eq('trip_id', remoteTripId)
      .eq('category', expense.category)
      .eq('amount_paise', expense.amount_paise)
      .eq('expense_date', expense.incurred_at.slice(0, 10))
      .maybeSingle();
    if (duplicateError) throw expenseBackupError(duplicateError.message);
    if (possibleDuplicate) {
      throw new Error('A cloud expense already matches this trip, category, amount and date. Review the expense ledger before retrying; no duplicate expense was created.');
    }

    const { data, error } = await supabase.from('expenses').insert({
      workspace_id: state.workspace_id,
      trip_id: remoteTripId,
      vehicle_id: remoteVehicleId,
      source_record_id: sourceRecordId,
      category: expense.category,
      amount_paise: expense.amount_paise,
      expense_date: expense.incurred_at.slice(0, 10),
      notes: expense.note,
      created_at: expense.created_at,
    }).select('id, created_at').single();

    if (error || !data) throw expenseBackupError(error?.message);
    await saveCheckpoint(expense, sourceRecordId, data.id, data.created_at);
    backedUpCount += 1;
  }

  const backedUpAt = new Date().toISOString();
  await database.runAsync(
    'UPDATE cloud_backup_state SET last_expense_backup_at = ? WHERE id = 1',
    backedUpAt,
  );

  return { expensesBackedUp: backedUpCount, backedUpAt };
}
