import type { SQLiteDatabase } from 'expo-sqlite';
import type { TruckDeskLocalExport } from './database';
import type { CurrencyCode } from '@truck-desk/domain';
import { validateTruckDeskLocalExport } from './local-export-validation.ts';

type OperationalTable =
  | 'trucks'
  | 'drivers'
  | 'truck_driver_assignments'
  | 'trips'
  | 'trip_collections'
  | 'trip_expenses'
  | 'driver_settlements'
  | 'driver_settlement_payments';

type ExportRow = Record<string, string | number | null>;

const TABLES: readonly {
  exportKey: keyof TruckDeskLocalExport['data'];
  table: OperationalTable;
  columns: readonly string[];
}[] = [
  {
    exportKey: 'trucks',
    table: 'trucks',
    columns: ['id', 'registration_number', 'nickname', 'notes', 'created_at', 'updated_at'],
  },
  {
    exportKey: 'drivers',
    table: 'drivers',
    columns: ['id', 'name', 'phone', 'notes', 'is_active', 'created_at', 'updated_at'],
  },
  {
    exportKey: 'truckDriverAssignments',
    table: 'truck_driver_assignments',
    columns: ['id', 'truck_id', 'driver_id', 'assigned_at', 'ended_at'],
  },
  {
    exportKey: 'trips',
    table: 'trips',
    columns: [
      'id', 'truck_id', 'driver_id', 'origin', 'destination', 'trip_date',
      'agreed_freight_paise', 'currency_code', 'status', 'notes', 'completed_at', 'created_at', 'updated_at', 'deleted_at',
    ],
  },
  {
    exportKey: 'tripCollections',
    table: 'trip_collections',
    columns: [
      'id', 'trip_id', 'amount_paise', 'collection_type', 'collected_at', 'note',
      'created_at', 'updated_at', 'voided_at', 'void_reason', 'deleted_at',
    ],
  },
  {
    exportKey: 'tripExpenses',
    table: 'trip_expenses',
    columns: [
      'id', 'trip_id', 'amount_paise', 'category', 'incurred_at', 'note',
      'created_at', 'updated_at', 'voided_at', 'void_reason', 'deleted_at',
    ],
  },
  {
    exportKey: 'driverSettlements',
    table: 'driver_settlements',
    columns: ['id', 'trip_id', 'amount_due_paise', 'note', 'created_at', 'updated_at', 'voided_at', 'void_reason', 'deleted_at'],
  },
  {
    exportKey: 'driverSettlementPayments',
    table: 'driver_settlement_payments',
    columns: ['id', 'settlement_id', 'amount_paise', 'paid_at', 'note', 'created_at', 'voided_at', 'void_reason', 'deleted_at'],
  },
] as const;

const CLOUD_CHECKPOINT_TABLES = [
  'cloud_backup_state',
  'cloud_backup_records',
  'cloud_trip_backup_records',
  'cloud_trip_collection_backup_records',
  'cloud_trip_expense_backup_records',
  'cloud_driver_settlement_backup_records',
  'cloud_driver_settlement_payment_backup_records',
] as const;

export interface RestoreCurrencyTotals {
  currencyCode: CurrencyCode;
  agreedFreightMinorUnits: number;
  collectionsMinorUnits: number;
  expensesMinorUnits: number;
  driverDueMinorUnits: number;
  driverPaymentsMinorUnits: number;
}

export interface LocalRestoreResult {
  restoredAt: string;
  counts: Record<OperationalTable, number>;
  totalsByCurrency: RestoreCurrencyTotals[];
  cloudBackupPaused: boolean;
  cloudReconciliationAvailable: boolean;
}

function buildCurrencyTotals(data: {
  trips: ExportRow[];
  tripCollections: ExportRow[];
  tripExpenses: ExportRow[];
  driverSettlements: ExportRow[];
  driverSettlementPayments: ExportRow[];
}): RestoreCurrencyTotals[] {
  const tripCurrencies = new Map<string, CurrencyCode>();
  const settlementTrips = new Map<string, string>();
  const totals = new Map<CurrencyCode, RestoreCurrencyTotals>();
  const ensure = (currencyCode: CurrencyCode) => {
    let item = totals.get(currencyCode);
    if (!item) {
      item = {
        currencyCode,
        agreedFreightMinorUnits: 0,
        collectionsMinorUnits: 0,
        expensesMinorUnits: 0,
        driverDueMinorUnits: 0,
        driverPaymentsMinorUnits: 0,
      };
      totals.set(currencyCode, item);
    }
    return item;
  };
  for (const trip of data.trips) {
    if (trip.deleted_at) continue;
    const currency = (trip.currency_code ?? 'INR') as CurrencyCode;
    tripCurrencies.set(trip.id as string, currency);
    ensure(currency).agreedFreightMinorUnits += trip.agreed_freight_paise as number;
  }
  for (const item of data.tripCollections) {
    if (item.voided_at || item.deleted_at) continue;
    const currency = tripCurrencies.get(item.trip_id as string);
    if (currency) ensure(currency).collectionsMinorUnits += item.amount_paise as number;
  }
  for (const item of data.tripExpenses) {
    if (item.voided_at || item.deleted_at) continue;
    const currency = tripCurrencies.get(item.trip_id as string);
    if (currency) ensure(currency).expensesMinorUnits += item.amount_paise as number;
  }
  for (const item of data.driverSettlements) {
    if (item.voided_at || item.deleted_at) continue;
    settlementTrips.set(item.id as string, item.trip_id as string);
    const currency = tripCurrencies.get(item.trip_id as string);
    if (currency) ensure(currency).driverDueMinorUnits += item.amount_due_paise as number;
  }
  for (const item of data.driverSettlementPayments) {
    if (item.voided_at || item.deleted_at) continue;
    const tripId = settlementTrips.get(item.settlement_id as string);
    const currency = tripId ? tripCurrencies.get(tripId) : undefined;
    if (currency) ensure(currency).driverPaymentsMinorUnits += item.amount_paise as number;
  }
  return [...totals.values()].sort((a, b) => a.currencyCode.localeCompare(b.currencyCode));
}

export interface CloudReconciliationStatus {
  required: boolean;
  available: boolean;
}

export async function getCloudReconciliationStatus(
  database: SQLiteDatabase,
): Promise<CloudReconciliationStatus> {
  const safety = await database.getFirstAsync<{
    restore_requires_cloud_reconciliation: number;
    restore_source_device_id: string | null;
  }>(
    'SELECT restore_requires_cloud_reconciliation, restore_source_device_id FROM app_safety_state WHERE id = 1',
  );
  const required = safety?.restore_requires_cloud_reconciliation === 1;
  return {
    required,
    available: required && Boolean(safety?.restore_source_device_id),
  };
}

export interface LocalRestoreTargetStatus {
  canRestore: boolean;
  reason: string | null;
}

export async function getLocalRestoreTargetStatus(
  database: SQLiteDatabase,
): Promise<LocalRestoreTargetStatus> {
  const version = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (version?.user_version !== 20) {
    return { canRestore: false, reason: 'Restore requires the current database schema version 20.' };
  }

  for (const { table } of TABLES) {
    const row = await database.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM ${table}`,
    );
    if ((row?.count ?? 0) !== 0) {
      return {
        canRestore: false,
        reason: 'Restore is allowed only when all local business tables are empty.',
      };
    }
  }

  for (const table of CLOUD_CHECKPOINT_TABLES) {
    const row = await database.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM ${table}`,
    );
    if ((row?.count ?? 0) !== 0) {
      return {
        canRestore: false,
        reason: 'Restore is blocked because this device already has cloud backup checkpoints.',
      };
    }
  }

  const syncState = await database.getFirstAsync<{
    sync_workspace_id: string | null;
    last_pull_cursor: string | null;
  }>(
    'SELECT sync_workspace_id, last_pull_cursor FROM sync_runtime_state WHERE id = 1',
  );
  if (syncState?.sync_workspace_id || syncState?.last_pull_cursor) {
    return {
      canRestore: false,
      reason: 'Restore is blocked because this device is already bound to cloud synchronization.',
    };
  }

  for (const table of ['sync_outbox', 'sync_inbox']) {
    const row = await database.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM ${table}`,
    );
    if ((row?.count ?? 0) !== 0) {
      return {
        canRestore: false,
        reason: 'Restore is blocked because this device already has pending synchronization records.',
      };
    }
  }

  const safety = await database.getFirstAsync<{
    restore_requires_cloud_reconciliation: number;
  }>(
    'SELECT restore_requires_cloud_reconciliation FROM app_safety_state WHERE id = 1',
  );
  if (!safety || safety.restore_requires_cloud_reconciliation !== 0) {
    return {
      canRestore: false,
      reason: 'Restore is blocked because the local restore safety state is not clean.',
    };
  }

  return { canRestore: true, reason: null };
}

async function assertEmptyTarget(transaction: SQLiteDatabase): Promise<void> {
  const status = await getLocalRestoreTargetStatus(transaction);
  if (!status.canRestore) throw new Error(status.reason ?? 'Restore target is not available.');
}

function buildResult(payload: TruckDeskLocalExport): Omit<LocalRestoreResult, 'restoredAt'> {
  const data = payload.data;
  const counts = {} as Record<OperationalTable, number>;
  for (const { exportKey, table } of TABLES) {
    counts[table] = data[exportKey].length;
  }

  return {
    counts,
    totalsByCurrency: buildCurrencyTotals({
      trips: data.trips as ExportRow[],
      tripCollections: data.tripCollections as ExportRow[],
      tripExpenses: data.tripExpenses as ExportRow[],
      driverSettlements: data.driverSettlements as ExportRow[],
      driverSettlementPayments: data.driverSettlementPayments as ExportRow[],
    }),
    cloudBackupPaused: true,
    cloudReconciliationAvailable: Boolean(payload.sourceDeviceId),
  };
}

export interface LocalRestorePreview {
  exportedAt: string;
  databaseSchemaVersion: number;
  counts: Record<OperationalTable, number>;
  totalsByCurrency: RestoreCurrencyTotals[];
  cloudReconciliationAvailable: boolean;
}

export function inspectLocalBusinessExport(value: unknown): LocalRestorePreview {
  validateTruckDeskLocalExport(value);
  const payload = value as TruckDeskLocalExport;
  const summary = buildResult(payload);
  return {
    exportedAt: payload.exportedAt,
    databaseSchemaVersion: payload.databaseSchemaVersion,
    counts: summary.counts,
    totalsByCurrency: summary.totalsByCurrency,
    cloudReconciliationAvailable: summary.cloudReconciliationAvailable,
  };
}

/**
 * Restores a validated local export into an empty schema-v20 database.
 * The data and durable cloud-backup pause marker commit or roll back together.
 */
export async function restoreLocalBusinessData(
  database: SQLiteDatabase,
  value: unknown,
): Promise<LocalRestoreResult> {
  validateTruckDeskLocalExport(value);
  const payload = value as TruckDeskLocalExport;
  const summary = buildResult(payload);

  let verifiedTotalsByCurrency = summary.totalsByCurrency;

  await database.withExclusiveTransactionAsync(async (transaction) => {
    const version = await transaction.getFirstAsync<{ user_version: number }>(
      'PRAGMA user_version',
    );
    if (version?.user_version !== 20) {
      throw new Error('Restore requires the current database schema version 20.');
    }

    await assertEmptyTarget(transaction);
    await transaction.runAsync('UPDATE sync_runtime_state SET suppress_outbox = 1 WHERE id = 1');

    for (const { exportKey, table, columns } of TABLES) {
      const rows = payload.data[exportKey] as unknown as ExportRow[];
      if (rows.length === 0) continue;
      let restoreColumns = [...columns];
      if (exportKey === 'trips' && payload.databaseSchemaVersion >= 19) {
        restoreColumns = [...restoreColumns, 'status_override'];
      }
      if (exportKey === 'trucks' && payload.databaseSchemaVersion >= 16) {
        restoreColumns = [...restoreColumns, 'is_active'];
      }
      if (exportKey === 'trips' && payload.databaseSchemaVersion < 17) {
        restoreColumns = restoreColumns.filter((column) => column !== 'currency_code');
      }
      if (exportKey === 'trips' && payload.databaseSchemaVersion < 19) {
        restoreColumns = restoreColumns.filter((column) => column !== 'status_override');
      }
      const placeholders = restoreColumns.map(() => '?').join(', ');
      const sql = `INSERT INTO ${table} (${restoreColumns.join(', ')}) VALUES (${placeholders})`;
      for (const row of rows) {
        await transaction.runAsync(sql, ...restoreColumns.map((column) => row[column] ?? null));
      }
    }

    for (const { table } of TABLES) {
      const row = await transaction.getFirstAsync<{ count: number }>(
        `SELECT COUNT(*) AS count FROM ${table}`,
      );
      if ((row?.count ?? 0) !== summary.counts[table]) {
        throw new Error(`Restore verification failed for ${table}; the transaction will be rolled back.`);
      }
    }

    const [trips, collections, expenses, settlements, payments] = await Promise.all([
      transaction.getAllAsync<ExportRow>('SELECT id, currency_code, agreed_freight_paise, deleted_at FROM trips'),
      transaction.getAllAsync<ExportRow>('SELECT trip_id, amount_paise, voided_at, deleted_at FROM trip_collections'),
      transaction.getAllAsync<ExportRow>('SELECT trip_id, amount_paise, voided_at, deleted_at FROM trip_expenses'),
      transaction.getAllAsync<ExportRow>('SELECT id, trip_id, amount_due_paise, voided_at, deleted_at FROM driver_settlements'),
      transaction.getAllAsync<ExportRow>('SELECT p.settlement_id, p.amount_paise, p.voided_at, p.deleted_at FROM driver_settlement_payments p JOIN driver_settlements s ON s.id = p.settlement_id WHERE s.voided_at IS NULL'),
    ]);
    verifiedTotalsByCurrency = buildCurrencyTotals({
      trips,
      tripCollections: collections,
      tripExpenses: expenses,
      driverSettlements: settlements,
      driverSettlementPayments: payments,
    });
    if (JSON.stringify(verifiedTotalsByCurrency) !== JSON.stringify(summary.totalsByCurrency)) {
      throw new Error('Restore financial reconciliation by currency failed; the transaction will be rolled back.');
    }

    const foreignKeyErrors = await transaction.getAllAsync<{ table: string }>('PRAGMA foreign_key_check');
    if (foreignKeyErrors.length > 0) {
      throw new Error('Restore verification found broken relationships; the transaction will be rolled back.');
    }

    await transaction.runAsync(
      'UPDATE app_safety_state SET restore_requires_cloud_reconciliation = 1, restore_source_device_id = ? WHERE id = 1',
      payload.sourceDeviceId ?? null,
    );
    const safety = await transaction.getFirstAsync<{
      restore_requires_cloud_reconciliation: number;
      restore_source_device_id: string | null;
    }>(
      'SELECT restore_requires_cloud_reconciliation, restore_source_device_id FROM app_safety_state WHERE id = 1',
    );
    if (safety?.restore_requires_cloud_reconciliation !== 1 ||
        (safety.restore_source_device_id ?? null) !== (payload.sourceDeviceId ?? null)) {
      throw new Error('Could not activate the cloud-backup safety lock; the transaction will be rolled back.');
    }
    await transaction.runAsync('UPDATE sync_runtime_state SET suppress_outbox = 0 WHERE id = 1');
  });

  return { ...summary, totalsByCurrency: verifiedTotalsByCurrency, cloudReconciliationAvailable: Boolean(payload.sourceDeviceId), restoredAt: new Date().toISOString() };
}
