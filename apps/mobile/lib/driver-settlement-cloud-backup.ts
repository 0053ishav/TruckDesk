import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@truck-desk/domain';
import { assertCloudBackupAllowed } from './cloud-backup-safety.ts';

type BackupState = {
  user_id: string;
  workspace_id: string;
  device_id: string;
};

type LocalSettlement = {
  id: string;
  trip_id: string;
  driver_id: string | null;
  amount_due_paise: number;
  note: string | null;
  created_at: string;
  updated_at: string;
};

type LocalPayment = {
  id: string;
  settlement_id: string;
  amount_paise: number;
  paid_at: string;
  note: string | null;
  created_at: string;
};

type SettlementCheckpoint = {
  settlement_id: string;
  source_record_id: string;
  remote_id: string;
  last_local_updated_at: string;
  last_remote_created_at: string;
};

type PaymentCheckpoint = {
  payment_id: string;
  source_record_id: string;
  remote_id: string;
  last_local_created_at: string;
  last_remote_created_at: string;
};

type LocalLink = { local_id: string; remote_id: string };
type TripLink = { trip_id: string; remote_id: string };

export type CloudDriverSettlementBackupResult = {
  settlementsBackedUp: number;
  paymentsBackedUp: number;
  backedUpAt: string;
};

function sameNullable(left: string | null, right: string | null): boolean {
  return (left ?? null) === (right ?? null);
}

function sameTimestamp(left: string, right: string): boolean {
  return new Date(left).getTime() === new Date(right).getTime();
}

function settlementBackupError(message?: string): Error {
  if (message?.includes('23505') || message?.includes('duplicate key')) {
    return new Error('A matching driver settlement or payment already exists in the cloud. Backup paused to prevent a duplicate.');
  }
  return new Error('Driver settlement backup could not be completed. Local settlement and payment records are unchanged; check your connection and retry.');
}

/**
 * One-way backup of driver payment obligations and actual payments.
 * The obligation is backed up first, then each payment as an independent ledger row.
 * Existing cloud voids are preserved; changed or missing records pause the backup.
 */
export async function backupDriverSettlementsToCloud(
  database: SQLiteDatabase,
  supabase: SupabaseClient<Database>,
  userId: string,
  reconciliationToken?: symbol,
): Promise<CloudDriverSettlementBackupResult> {
  await assertCloudBackupAllowed(database, reconciliationToken);
  const state = await database.getFirstAsync<BackupState>(
    'SELECT user_id, workspace_id, device_id FROM cloud_backup_state WHERE id = 1',
  );
  if (!state) {
    throw new Error('Back up the truck and driver register first. Driver settlement backup needs those cloud links.');
  }
  if (state.user_id !== userId) {
    throw new Error('This device is linked to a different Truck Desk account. Driver settlement backup is blocked.');
  }

  const { data: membership, error: membershipError } = await supabase
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .eq('workspace_id', state.workspace_id)
    .eq('role', 'owner')
    .maybeSingle();
  if (membershipError || !membership) {
    throw new Error('Your owner workspace could not be verified. Driver settlement backup is blocked.');
  }

  const settlements = await database.getAllAsync<LocalSettlement>(`
    SELECT s.id, s.trip_id, t.driver_id, s.amount_due_paise,
           s.note, s.created_at, s.updated_at
    FROM driver_settlements s
    INNER JOIN trips t ON t.id = s.trip_id
    ORDER BY s.created_at ASC, s.id ASC
  `);
  const payments = await database.getAllAsync<LocalPayment>(`
    SELECT p.id, p.settlement_id, p.amount_paise, p.paid_at,
           p.note, p.created_at
    FROM driver_settlement_payments p
    INNER JOIN driver_settlements s ON s.id = p.settlement_id
    ORDER BY p.created_at ASC, p.id ASC
  `);

  const settlementCheckpoints = await database.getAllAsync<SettlementCheckpoint>(`
    SELECT settlement_id, source_record_id, remote_id,
           last_local_updated_at, last_remote_created_at
    FROM cloud_driver_settlement_backup_records
  `);
  const paymentCheckpoints = await database.getAllAsync<PaymentCheckpoint>(`
    SELECT payment_id, source_record_id, remote_id,
           last_local_created_at, last_remote_created_at
    FROM cloud_driver_settlement_payment_backup_records
  `);

  const localSettlementIds = new Set(settlements.map((settlement) => settlement.id));
  const localPaymentIds = new Set(payments.map((payment) => payment.id));
  for (const checkpoint of settlementCheckpoints) {
    if (!localSettlementIds.has(checkpoint.settlement_id)) {
      throw new Error('A previously backed-up driver settlement was deleted on this device. Backup paused to protect the financial history.');
    }
  }
  for (const checkpoint of paymentCheckpoints) {
    if (!localPaymentIds.has(checkpoint.payment_id)) {
      throw new Error('A previously backed-up driver payment was deleted on this device. Backup paused to protect the payment history.');
    }
  }

  if (settlements.length === 0 && payments.length === 0) {
    const backedUpAt = new Date().toISOString();
    await database.runAsync(
      'UPDATE cloud_backup_state SET last_driver_settlement_backup_at = ? WHERE id = 1',
      backedUpAt,
    );
    return { settlementsBackedUp: 0, paymentsBackedUp: 0, backedUpAt };
  }

  const tripLinks = await database.getAllAsync<TripLink>(
    'SELECT trip_id, remote_id FROM cloud_trip_backup_records',
  );
  const remoteTripByLocalId = new Map(tripLinks.map((link) => [link.trip_id, link.remote_id]));
  const driverLinks = await database.getAllAsync<LocalLink>(
    "SELECT local_id, remote_id FROM cloud_backup_records WHERE entity_type = 'driver'",
  );
  const remoteDriverByLocalId = new Map(driverLinks.map((link) => [link.local_id, link.remote_id]));

  async function getSettlementCheckpoint(settlementId: string): Promise<SettlementCheckpoint | null> {
    return database.getFirstAsync<SettlementCheckpoint>(
      `SELECT settlement_id, source_record_id, remote_id,
              last_local_updated_at, last_remote_created_at
       FROM cloud_driver_settlement_backup_records WHERE settlement_id = ?`,
      settlementId,
    );
  }

  async function saveSettlementCheckpoint(
    settlement: LocalSettlement,
    sourceRecordId: string,
    remoteId: string,
    remoteCreatedAt: string,
  ): Promise<void> {
    await database.runAsync(
      `INSERT INTO cloud_driver_settlement_backup_records (
        settlement_id, source_record_id, remote_id,
        last_local_updated_at, last_remote_created_at
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(settlement_id) DO UPDATE SET
        source_record_id = excluded.source_record_id,
        remote_id = excluded.remote_id,
        last_local_updated_at = excluded.last_local_updated_at,
        last_remote_created_at = excluded.last_remote_created_at`,
      settlement.id,
      sourceRecordId,
      remoteId,
      settlement.updated_at,
      remoteCreatedAt,
    );
  }

  async function getPaymentCheckpoint(paymentId: string): Promise<PaymentCheckpoint | null> {
    return database.getFirstAsync<PaymentCheckpoint>(
      `SELECT payment_id, source_record_id, remote_id,
              last_local_created_at, last_remote_created_at
       FROM cloud_driver_settlement_payment_backup_records WHERE payment_id = ?`,
      paymentId,
    );
  }

  async function savePaymentCheckpoint(
    payment: LocalPayment,
    sourceRecordId: string,
    remoteId: string,
    remoteCreatedAt: string,
  ): Promise<void> {
    await database.runAsync(
      `INSERT INTO cloud_driver_settlement_payment_backup_records (
        payment_id, source_record_id, remote_id,
        last_local_created_at, last_remote_created_at
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(payment_id) DO UPDATE SET
        source_record_id = excluded.source_record_id,
        remote_id = excluded.remote_id,
        last_local_created_at = excluded.last_local_created_at,
        last_remote_created_at = excluded.last_remote_created_at`,
      payment.id,
      sourceRecordId,
      remoteId,
      payment.created_at,
      remoteCreatedAt,
    );
  }

  const remoteSettlementByLocalId = new Map<string, {
    id: string;
    voided_at: string | null;
    amount_due_paise: number | null;
  }>();
  let settlementsBackedUp = 0;

  for (const settlement of settlements) {
    const remoteTripId = remoteTripByLocalId.get(settlement.trip_id);
    const remoteDriverId = settlement.driver_id
      ? remoteDriverByLocalId.get(settlement.driver_id)
      : undefined;
    if (!remoteTripId || !remoteDriverId) {
      throw new Error('A driver settlement belongs to a trip or driver that has not been backed up. Back up the truck, drivers and trip records first.');
    }

    const sourceRecordId = `${state.device_id}:driver_settlement:${settlement.id}`;
    const previous = await getSettlementCheckpoint(settlement.id);
    const { data: remote, error: remoteError } = await supabase
      .from('driver_settlements')
      .select('id, source_record_id, trip_id, driver_id, amount_due_paise, notes, created_at, voided_at, void_reason')
      .eq('workspace_id', state.workspace_id)
      .eq('source_record_id', sourceRecordId)
      .maybeSingle();

    if (remoteError) throw settlementBackupError(remoteError.message);
    if (previous && !remote) {
      throw new Error('A previously backed-up driver settlement is missing from the cloud. Backup paused to avoid creating a duplicate.');
    }

    const matchesLocal = remote
      ? remote.trip_id === remoteTripId &&
        remote.driver_id === remoteDriverId &&
        remote.amount_due_paise === settlement.amount_due_paise &&
        sameNullable(remote.notes, settlement.note) &&
        sameTimestamp(remote.created_at, settlement.created_at)
      : false;

    if (remote && !matchesLocal) {
      throw new Error('A cloud driver settlement with this device key has different details. Backup paused to protect the financial record.');
    }

    if (remote && previous) {
      const localChanged = settlement.updated_at !== previous.last_local_updated_at;
      const remoteCreatedAtChanged = !sameTimestamp(remote.created_at, previous.last_remote_created_at);
      if (localChanged || remoteCreatedAtChanged) {
        throw new Error('This driver payment due changed after its last backup. Backup paused to protect the settlement history.');
      }
      remoteSettlementByLocalId.set(settlement.id, {
        id: remote.id,
        voided_at: remote.voided_at,
        amount_due_paise: remote.amount_due_paise,
      });
      settlementsBackedUp += 1;
      continue;
    }

    if (remote) {
      await saveSettlementCheckpoint(settlement, sourceRecordId, remote.id, remote.created_at);
      remoteSettlementByLocalId.set(settlement.id, {
        id: remote.id,
        voided_at: remote.voided_at,
        amount_due_paise: remote.amount_due_paise,
      });
      settlementsBackedUp += 1;
      continue;
    }

    const { data: possibleDuplicate, error: duplicateError } = await supabase
      .from('driver_settlements')
      .select('id, source_record_id')
      .eq('workspace_id', state.workspace_id)
      .eq('trip_id', remoteTripId)
      .maybeSingle();
    if (duplicateError) throw settlementBackupError(duplicateError.message);
    if (possibleDuplicate) {
      throw new Error('A driver settlement already exists for this trip in the cloud. Review that obligation before retrying; no duplicate settlement was created.');
    }

    const { data, error } = await supabase.from('driver_settlements').insert({
      workspace_id: state.workspace_id,
      trip_id: remoteTripId,
      driver_id: remoteDriverId,
      source_record_id: sourceRecordId,
      amount_due_paise: settlement.amount_due_paise,
      notes: settlement.note,
      created_at: settlement.created_at,
    }).select('id, created_at, amount_due_paise, voided_at').single();

    if (error || !data) throw settlementBackupError(error?.message);
    await saveSettlementCheckpoint(settlement, sourceRecordId, data.id, data.created_at);
    remoteSettlementByLocalId.set(settlement.id, {
      id: data.id,
      voided_at: data.voided_at ?? null,
      amount_due_paise: data.amount_due_paise,
    });
    settlementsBackedUp += 1;
  }

  let paymentsBackedUp = 0;
  for (const payment of payments) {
    const parent = remoteSettlementByLocalId.get(payment.settlement_id);
    if (!parent) {
      throw new Error('A driver payment belongs to a settlement that has not been backed up. Back up driver payment due first.');
    }

    const sourceRecordId = `${state.device_id}:driver_settlement_payment:${payment.id}`;
    const previous = await getPaymentCheckpoint(payment.id);
    const { data: remote, error: remoteError } = await supabase
      .from('driver_settlement_payments')
      .select('id, source_record_id, settlement_id, amount_paise, payment_date, reference, notes, created_at, voided_at, void_reason')
      .eq('workspace_id', state.workspace_id)
      .eq('source_record_id', sourceRecordId)
      .maybeSingle();

    if (remoteError) throw settlementBackupError(remoteError.message);
    if (previous && !remote) {
      throw new Error('A previously backed-up driver payment is missing from the cloud. Backup paused to avoid creating a duplicate.');
    }

    const matchesLocal = remote
      ? remote.settlement_id === parent.id &&
        remote.amount_paise === payment.amount_paise &&
        remote.payment_date === payment.paid_at.slice(0, 10) &&
        remote.reference === null &&
        sameNullable(remote.notes, payment.note) &&
        sameTimestamp(remote.created_at, payment.created_at)
      : false;

    if (remote && !matchesLocal) {
      throw new Error('A cloud driver payment with this device key has different details. Backup paused to protect the payment history.');
    }

    if (remote && previous) {
      const localChanged = !sameTimestamp(payment.created_at, previous.last_local_created_at);
      const remoteCreatedAtChanged = !sameTimestamp(remote.created_at, previous.last_remote_created_at);
      if (localChanged || remoteCreatedAtChanged) {
        throw new Error('This driver payment changed after its last backup. Backup paused to protect the payment history.');
      }
      paymentsBackedUp += 1;
      continue;
    }

    if (remote) {
      await savePaymentCheckpoint(payment, sourceRecordId, remote.id, remote.created_at);
      paymentsBackedUp += 1;
      continue;
    }

    if (parent.voided_at) {
      throw new Error('This driver settlement has been voided in the cloud. New local payments cannot be added to a voided settlement.');
    }

    const { data: cloudPayments, error: cloudPaymentsError } = await supabase
      .from('driver_settlement_payments')
      .select('amount_paise')
      .eq('workspace_id', state.workspace_id)
      .eq('settlement_id', parent.id)
      .is('voided_at', null);
    if (cloudPaymentsError || !cloudPayments) {
      throw settlementBackupError(cloudPaymentsError?.message);
    }
    const cloudPaidPaise = cloudPayments.reduce((total, item) => total + item.amount_paise, 0);
    const amountDuePaise = parent.amount_due_paise ?? 0;
    if (cloudPaidPaise + payment.amount_paise > amountDuePaise) {
      throw new Error('This payment would exceed the remaining driver payment due in the cloud. Backup paused; review the settlement before retrying.');
    }

    const { data: possibleDuplicatePayment, error: duplicatePaymentError } = await supabase
      .from('driver_settlement_payments')
      .select('id, source_record_id')
      .eq('workspace_id', state.workspace_id)
      .eq('settlement_id', parent.id)
      .eq('amount_paise', payment.amount_paise)
      .eq('payment_date', payment.paid_at.slice(0, 10))
      .maybeSingle();
    if (duplicatePaymentError) throw settlementBackupError(duplicatePaymentError.message);
    if (possibleDuplicatePayment) {
      throw new Error('A cloud driver payment already matches this settlement, amount and date. Review the payment ledger before retrying; no duplicate payment was created.');
    }

    const { data, error } = await supabase.from('driver_settlement_payments').insert({
      workspace_id: state.workspace_id,
      settlement_id: parent.id,
      source_record_id: sourceRecordId,
      amount_paise: payment.amount_paise,
      payment_date: payment.paid_at.slice(0, 10),
      reference: null,
      notes: payment.note,
      created_at: payment.created_at,
    }).select('id, created_at').single();

    if (error || !data) throw settlementBackupError(error?.message);
    await savePaymentCheckpoint(payment, sourceRecordId, data.id, data.created_at);
    paymentsBackedUp += 1;
  }

  const backedUpAt = new Date().toISOString();
  await database.runAsync(
    'UPDATE cloud_backup_state SET last_driver_settlement_backup_at = ? WHERE id = 1',
    backedUpAt,
  );

  return { settlementsBackedUp, paymentsBackedUp, backedUpAt };
}
