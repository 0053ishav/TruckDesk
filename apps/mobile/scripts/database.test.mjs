import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { calculateTripFinancials } from '../../../packages/domain/src/finance.ts';
import { formatRupeeInput } from '../lib/money-input.ts';
import { backupTruckProfileToCloud } from '../lib/cloud-backup.ts';
import { applyCloudChange, normalizeRegistration, runAutomaticWorkspaceSync } from '../lib/automatic-sync.ts';
import { backupTripsToCloud } from '../lib/trip-cloud-backup.ts';
import { backupTripCollectionsToCloud } from '../lib/collection-cloud-backup.ts';
import { backupTripExpensesToCloud } from '../lib/expense-cloud-backup.ts';
import { backupDriverSettlementsToCloud } from '../lib/driver-settlement-cloud-backup.ts';
import { validateTruckDeskLocalExport } from '../lib/local-export-validation.ts';
import { assertCloudBackupAllowed, CLOUD_RECONCILIATION_TOKEN } from '../lib/cloud-backup-safety.ts';
import { listPendingCloudChanges, markCloudChangesApplied, pullWorkspaceChangesToInbox, recordCloudChangeApplyFailure } from '../lib/sync-inbox.ts';
import { getCloudReconciliationStatus, getLocalRestoreTargetStatus, inspectLocalBusinessExport, restoreLocalBusinessData } from '../lib/local-export-restore.ts';

import {
  DATABASE_MIGRATIONS,
  listPendingSyncChanges,
  listOpenSyncConflicts,
  markSyncChangesDelivered,
  recordSyncChangeFailure,
  setSyncOutboxSuppressed,
  getDashboardSummary,
  getLocalSyncStatus,
  createTripExpense,
  createDriverSettlementPayment,
  listDriverSettlementPayments,
  listDriverSettlements,
  saveDriverSettlement,
  updateTripExpense,
  deleteTripExpense,
  softDeleteTrip,
  softDeleteTripCollection,
  softDeleteDriverSettlementPayment,
  softDeleteDriverSettlement,
  restoreDeletedItem,
  listDeletedItems,
  listTripExpenses,
  completeTrip,
  createDriver,
  updateDriver,
  archiveDriver,
  createTrip,
  createTripCollection,
  listTripCollections,
  getTruckDriverProfile,
  exportLocalBusinessData,
  initializeDatabase,
  listTrips,
  countCompletedTrips,
  listDrivers,
  saveTruckDriverProfile,
  updateTrip,
} from '../lib/database.ts';

class NodeSqliteAdapter {
  constructor(path = ':memory:') {
    this.database = new DatabaseSync(path);
  }

  async execAsync(sql) {
    this.database.exec(sql);
  }

  async getFirstAsync(sql, ...params) {
    return this.database.prepare(sql).get(...params);
  }

  async getAllAsync(sql, ...params) {
    return this.database.prepare(sql).all(...params);
  }

  async runAsync(sql, ...params) {
    return this.database.prepare(sql).run(...params);
  }

  async withExclusiveTransactionAsync(callback) {
    return this.withTransactionAsync(() => callback(this));
  }

  async withTransactionAsync(callback) {
    this.database.exec('BEGIN');
    try {
      await callback();
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  close() {
    this.database.close();
  }
}

class FakeSupabaseQuery {
  constructor(client, table) {
    this.client = client;
    this.table = table;
    this.filters = [];
    this.pendingInsert = null;
    this.pendingUpdate = null;
    this.inserted = false;
  }

  select() { return this; }

  eq(column, value) {
    this.filters.push([column, value]);
    return this;
  }

  is(column, value) {
    this.filters.push([column, value]);
    return this;
  }

  limit() { return this; }

  insert(values) {
    this.pendingInsert = values;
    return this;
  }

  matchingRows() {
    return this.client.tables[this.table].filter((row) =>
      this.filters.every(([column, value]) => row[column] === value),
    );
  }

  async maybeSingle() {
    const row = this.matchingRows()[0] ?? null;
    if (row && this.pendingUpdate && this.client.beforeUpdate) {
      const beforeUpdate = this.client.beforeUpdate;
      this.client.beforeUpdate = null;
      await beforeUpdate(this.table);
    }
    if (row && this.pendingUpdate) {
      Object.assign(row, this.pendingUpdate);
      row.sync_version = Number(row.sync_version ?? 1) + 1;
    }
    return { data: row, error: null };
  }

  update(values) {
    this.pendingUpdate = values;
    return this;
  }

  persistInsert() {
    if (!this.pendingInsert || this.inserted) return;
    const prefix = {
      trip_collections: 'collection', expenses: 'expense', driver_settlements: 'settlement',
      driver_settlement_payments: 'payment', vehicles: 'vehicle', drivers: 'driver', trips: 'trip',
      vehicle_driver_assignments: 'assignment',
    }[this.table] ?? 'record';
    const createdAt = this.pendingInsert.created_at ?? '2026-12-07T12:00:00.000Z';
    this.client.tables[this.table].push({
      ...this.pendingInsert,
      id: this.pendingInsert.id ?? `remote-${prefix}-${this.client.tables[this.table].length + 1}`,
      created_at: createdAt,
      updated_at: this.pendingInsert.updated_at ?? createdAt,
      sync_version: 1,
      voided_at: this.pendingInsert.voided_at ?? null,
      void_reason: this.pendingInsert.void_reason ?? null,
    });
    this.inserted = true;
  }

  then(resolve, reject) {
    if (this.pendingInsert && this.client.failNextInsertFor.has(this.table)) {
      this.client.failNextInsertFor.delete(this.table);
      return Promise.resolve({ data: null, error: { message: 'Simulated temporary network failure' } }).then(resolve, reject);
    }
    this.persistInsert();
    const rows = this.matchingRows();
    if (this.pendingUpdate) for (const row of rows) {
      Object.assign(row, this.pendingUpdate);
      row.sync_version = Number(row.sync_version ?? 1) + 1;
    }
    return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
  }

  async single() {
    const rowCountBeforeInsert = this.client.tables[this.table].length;
    this.persistInsert();
    if (this.client.tables[this.table].length > rowCountBeforeInsert) {
      return { data: this.client.tables[this.table].at(-1), error: null };
    }
    const rows = this.matchingRows();
    if (this.pendingUpdate) for (const row of rows) {
      Object.assign(row, this.pendingUpdate);
      row.sync_version = Number(row.sync_version ?? 1) + 1;
    }
    if (rows.length !== 1) {
      return { data: null, error: { message: rows.length ? 'Multiple rows returned' : 'No rows found' } };
    }
    return { data: rows[0], error: null };
  }
}

class FakeSupabase {
  constructor(userId, workspaceId) {
    this.failNextInsertFor = new Set();
    this.beforeUpdate = null;
    this.tables = {
      workspace_members: [{ user_id: userId, workspace_id: workspaceId, role: 'owner' }],
      vehicles: [],
      drivers: [],
      trips: [],
      trip_collections: [],
      expenses: [],
      driver_settlements: [],
      driver_settlement_payments: [],
      vehicle_driver_assignments: [],
    };
  }

  from(table) {
    return new FakeSupabaseQuery(this, table);
  }

  async rpc(name, args) {
    assert.equal(name, 'pull_workspace_changes');
    return { data: { workspace_id: args.p_workspace_id, next_cursor: args.p_after_revision, changes: [] }, error: null };
  }
}

async function seedTruckAndDriver(database) {
  await saveTruckDriverProfile(database, {
    registrationNumber: 'HR 00 AB 1234',
    nickname: 'Pilot truck',
    truckNotes: '',
    driverName: 'Test Driver',
    driverPhone: '',
    driverNotes: '',
  });
}


test('local sync status distinguishes pending work from server-confirmed sync', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const pending = await getLocalSyncStatus(database);
    assert.ok(pending.pendingUploads > 0);
    assert.equal(pending.pendingDownloads, 0);
    assert.equal(pending.failedUploads, 0);
    assert.equal(pending.failedDownloads, 0);

    const supabase = new FakeSupabase('owner-1', 'workspace-1');
    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');
    const synced = await getLocalSyncStatus(database);
    assert.equal(synced.pendingUploads, 0);
    assert.equal(synced.pendingDownloads, 0);
    assert.ok(synced.lastSuccessfulSyncAt);
  } finally {
    database.close();
  }
});

test('automatic sync never rebinds another Clerk account local records', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    await database.runAsync(
      'INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id) VALUES (1, ?, ?, ?)',
      'owner-account-a', 'workspace-a', 'device-a',
    );
    await database.runAsync(
      'UPDATE sync_runtime_state SET sync_workspace_id = ?, last_pull_cursor = ? WHERE id = 1',
      'workspace-a', '42',
    );

    const supabase = new FakeSupabase('owner-account-b', 'workspace-b');
    await assert.rejects(
      runAutomaticWorkspaceSync(database, supabase, 'owner-account-b', 'workspace-b'),
      /Local records are linked to a different workspace/,
    );

    const state = await database.getFirstAsync(
      'SELECT user_id, workspace_id, device_id FROM cloud_backup_state WHERE id = 1',
    );
    assert.deepEqual({ ...state }, {
      user_id: 'owner-account-a',
      workspace_id: 'workspace-a',
      device_id: 'device-a',
    });
    assert.equal((await database.getFirstAsync('SELECT COUNT(*) AS count FROM trucks')).count, 1);
    assert.ok((await database.getFirstAsync(
      'SELECT COUNT(*) AS count FROM sync_outbox WHERE delivered_at IS NULL',
    )).count > 0);
  } finally {
    database.close();
  }
});

test('automatic sync retains failed outbox rows and retries them without duplicates', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const supabase = new FakeSupabase('owner-1', 'workspace-1');
    supabase.failNextInsertFor.add('vehicles');

    const firstSync = await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');
    assert.equal(firstSync.pendingUploads, 2);
    assert.ok(firstSync.pendingUploadIssues.some((issue) => /Simulated temporary network failure/.test(issue.lastError ?? '')),
      'sync result should expose the actual upload failure for Settings and diagnostics');

    const failed = await database.getFirstAsync(
      "SELECT attempts, last_error, delivered_at FROM sync_outbox WHERE entity_type = 'truck' AND delivered_at IS NULL ORDER BY sequence LIMIT 1",
    );
    assert.equal(failed.attempts, 1);
    assert.match(failed.last_error, /Simulated temporary network failure/);
    assert.equal(failed.delivered_at, null);
    assert.equal(supabase.tables.vehicles.length, 0);
    const status = await getLocalSyncStatus(database);
    assert.equal(status.latestUploadEntityType, 'truck');
    assert.match(status.latestUploadError ?? '', /Simulated temporary network failure/);

    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');

    assert.equal(supabase.tables.vehicles.length, 1);
    const remaining = await database.getFirstAsync(
      "SELECT COUNT(*) AS count FROM sync_outbox WHERE entity_type = 'truck' AND delivered_at IS NULL",
    );
    assert.equal(remaining.count, 0);
    const retried = await database.getFirstAsync(
      "SELECT attempts, last_error, delivered_at FROM sync_outbox WHERE entity_type = 'truck' ORDER BY sequence LIMIT 1",
    );
    assert.equal(retried.attempts, 1);
    assert.equal(retried.last_error, null);
    assert.ok(retried.delivered_at);
  } finally {
    database.close();
  }
});

test('automatic sync preserves both versions when the same record changed locally and remotely', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-15',
      agreedFreightPaise: 1000000,
      notes: '',
    });
    const collectionId = await createTripCollection(database, tripId, {
      amountPaise: 250000,
      collectionType: 'advance',
      collectionDate: '2026-12-15',
      note: 'Original collection',
    });
    const supabase = new FakeSupabase('owner-1', 'workspace-1');

    // First sync establishes the remote mapping and version checkpoint.
    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');
    const truck = await database.getFirstAsync(
      "SELECT id, updated_at FROM trucks WHERE id = 'primary-truck'",
    );
    const mapping = await database.getFirstAsync(
      "SELECT remote_id FROM sync_record_mappings WHERE workspace_id = 'workspace-1' AND entity_type = 'vehicle' AND local_id = ?",
      truck.id,
    );
    const remote = supabase.tables.vehicles.find((row) => row.id === mapping.remote_id);
    assert.ok(remote);
    const collection = await database.getFirstAsync(
      'SELECT id, updated_at FROM trip_collections WHERE id = ?', collectionId,
    );
    const collectionMapping = await database.getFirstAsync(
      "SELECT remote_id FROM sync_record_mappings WHERE workspace_id = 'workspace-1' AND entity_type = 'collection' AND local_id = ?",
      collectionId,
    );
    const remoteCollection = supabase.tables.trip_collections.find((row) => row.id === collectionMapping.remote_id);
    assert.ok(remoteCollection);

    // Both devices edit the same records from the same prior checkpoint.
    const localTime = '2026-12-16T10:00:00.000Z';
    const remoteTime = '2026-12-16T11:00:00.000Z';
    await database.runAsync(
      'UPDATE trucks SET nickname = ?, updated_at = ? WHERE id = ?',
      'Local edit', localTime, truck.id,
    );
    remote.nickname = 'Cloud edit';
    remote.updated_at = remoteTime;
    remote.sync_version = Number(remote.sync_version ?? 1) + 1;
    await database.runAsync(
      'UPDATE trip_collections SET note = ?, updated_at = ? WHERE id = ?',
      'Local collection correction', localTime, collectionId,
    );
    remoteCollection.notes = 'Cloud collection correction';
    remoteCollection.updated_at = remoteTime;
    remoteCollection.sync_version = Number(remoteCollection.sync_version ?? 1) + 1;

    // The real sync order downloads before uploading. Feed those cloud edits
    // first so the test proves local changes are snapshotted before overwrite.
    let changeFeedPending = true;
    supabase.rpc = async (_name, args) => {
      if (changeFeedPending && args.p_after_revision === '0') {
        changeFeedPending = false;
        return {
          data: {
            workspace_id: 'workspace-1',
            next_cursor: '2',
            changes: [
              {
                revision: '1', table_name: 'vehicles', record_id: remote.id,
                operation: 'UPDATE', payload: { ...remote }, created_at: remoteTime,
              },
              {
                revision: '2', table_name: 'trip_collections', record_id: remoteCollection.id,
                operation: 'UPDATE', payload: { ...remoteCollection }, created_at: remoteTime,
              },
            ],
          },
          error: null,
        };
      }
      return {
        data: { workspace_id: 'workspace-1', next_cursor: args.p_after_revision, changes: [] },
        error: null,
      };
    };

    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');

    const conflict = await database.getFirstAsync(
      "SELECT workspace_id, entity_type, record_id, local_updated_at, remote_updated_at, local_payload_json, remote_payload_json, status, resolution, resolved_at FROM sync_conflicts WHERE workspace_id = 'workspace-1' AND entity_type = 'vehicle'",
    );
    assert.equal(conflict.record_id, truck.id);
    assert.equal(conflict.local_updated_at, localTime);
    assert.equal(conflict.remote_updated_at, remoteTime);
    assert.equal(JSON.parse(conflict.local_payload_json).nickname, 'Local edit');
    assert.equal(JSON.parse(conflict.remote_payload_json).nickname, 'Cloud edit');
    assert.equal(conflict.status, 'resolved');
    assert.equal(conflict.resolution, 'remote_version_applied_local_snapshot_retained');
    assert.ok(conflict.resolved_at);

    const activeTruck = await database.getFirstAsync('SELECT nickname FROM trucks WHERE id = ?', truck.id);
    assert.equal(activeTruck.nickname, 'Cloud edit');

    const financialConflict = await database.getFirstAsync(
      "SELECT record_id, local_payload_json, remote_payload_json, status, resolution, resolved_at FROM sync_conflicts WHERE workspace_id = 'workspace-1' AND entity_type = 'collection'",
    );
    assert.equal(financialConflict.record_id, collectionId);
    assert.equal(JSON.parse(financialConflict.local_payload_json).note, 'Local collection correction');
    assert.equal(JSON.parse(financialConflict.remote_payload_json).notes, 'Cloud collection correction');
    assert.equal(financialConflict.status, 'resolved');
    assert.equal(financialConflict.resolution, 'remote_version_applied_local_snapshot_retained_financial_record_identity_preserved');
    assert.ok(financialConflict.resolved_at);

    const activeCollection = await database.getFirstAsync('SELECT note FROM trip_collections WHERE id = ?', collectionId);
    assert.equal(activeCollection.note, 'Cloud collection correction');

    const openConflicts = await listOpenSyncConflicts(database, 'workspace-1');
    assert.equal(openConflicts.length, 0);

    // Re-running sync must not create duplicate conflict records.
    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');
    const count = await database.getFirstAsync(
      "SELECT COUNT(*) AS count FROM sync_conflicts WHERE workspace_id = 'workspace-1'",
    );
    assert.equal(count.count, 2);
  } finally {
    database.close();
  }
});

test('automatic sync uploads a driver payment void using its mutable void timestamp', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-10',
      agreedFreightPaise: 1000000,
      notes: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 500000,
      note: 'Driver due',
    });
    const paymentId = await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 200000,
      paidDate: '2026-12-10',
      note: 'Part payment',
    });
    const settlement = await database.getFirstAsync(
      'SELECT created_at, updated_at FROM driver_settlements WHERE id = ?', settlementId,
    );
    const payment = await database.getFirstAsync(
      'SELECT created_at FROM driver_settlement_payments WHERE id = ?', paymentId,
    );
    const remoteUpdatedAt = '2026-12-10T10:00:00.000Z';
    const voidedAt = '2026-12-11T10:00:00.000Z';
    const workspaceId = 'workspace-1';

    await database.runAsync(
      `INSERT INTO sync_record_mappings (
        workspace_id, entity_type, local_id, remote_id, last_local_updated_at, last_remote_updated_at
      ) VALUES (?, 'settlement', ?, 'remote-settlement-1', ?, ?)`,
      workspaceId, settlementId, settlement.updated_at, settlement.updated_at,
    );
    await database.runAsync(
      `INSERT INTO sync_record_mappings (
        workspace_id, entity_type, local_id, remote_id, last_local_updated_at, last_remote_updated_at
      ) VALUES (?, 'payment', ?, 'remote-payment-1', ?, ?)`,
      workspaceId, paymentId, payment.created_at, remoteUpdatedAt,
    );

    const supabase = new FakeSupabase('owner-1', workspaceId);
    supabase.tables.driver_settlements.push({
      id: 'remote-settlement-1', workspace_id: workspaceId, trip_id: 'remote-trip-1',
      driver_id: 'remote-driver-1', amount_due_paise: 500000, created_at: settlement.created_at,
      updated_at: settlement.updated_at, voided_at: null, void_reason: null,
    });
    supabase.tables.driver_settlement_payments.push({
      id: 'remote-payment-1', workspace_id: workspaceId, settlement_id: 'remote-settlement-1',
      amount_paise: 200000, payment_date: '2026-12-10', notes: 'Part payment',
      created_at: payment.created_at, updated_at: remoteUpdatedAt, voided_at: null, void_reason: null,
    });

    await database.runAsync(
      'UPDATE driver_settlement_payments SET voided_at = ?, void_reason = ? WHERE id = ?',
      voidedAt, 'Entered against the wrong settlement', paymentId,
    );

    const pendingBeforeSync = await database.getFirstAsync(
      "SELECT COUNT(*) AS count FROM sync_outbox WHERE entity_type = 'driver_settlement_payment' AND delivered_at IS NULL",
    );
    // Both the original payment insert and the later void update must be queued.
    assert.equal(pendingBeforeSync.count, 2);

    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', workspaceId);

    const cloudPayment = supabase.tables.driver_settlement_payments.find((row) => row.id === 'remote-payment-1');
    assert.equal(cloudPayment.voided_at, voidedAt);
    assert.equal(cloudPayment.void_reason, 'Entered against the wrong settlement');
    assert.ok(cloudPayment.updated_at > remoteUpdatedAt);

    const mapping = await database.getFirstAsync(
      "SELECT last_local_updated_at FROM sync_record_mappings WHERE workspace_id = ? AND entity_type = 'payment' AND local_id = ?",
      workspaceId, paymentId,
    );
    assert.equal(mapping.last_local_updated_at, voidedAt);

    const pendingAfterSync = await database.getFirstAsync(
      "SELECT COUNT(*) AS count FROM sync_outbox WHERE entity_type = 'driver_settlement_payment' AND delivered_at IS NULL",
    );
    assert.equal(pendingAfterSync.count, 0);
  } finally {
    database.close();
  }
});

test('truck profile and trip cloud backups are idempotent and keep local records intact', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    assert.ok(profile);

    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Mumbai',
      tripDate: '2026-12-10',
      agreedFreightPaise: 12500000,
      notes: 'Initial cloud backup test',
    });

    const supabase = new FakeSupabase('owner-1', 'workspace-1');
    const profileResult = await backupTruckProfileToCloud(database, supabase, 'owner-1');
    assert.equal(profileResult.vehicleBackedUp, true);
    assert.equal(profileResult.driversBackedUp, 1);
    assert.equal(supabase.tables.vehicles.length, 1);
    assert.equal(supabase.tables.drivers.length, 1);

    const firstTripBackup = await backupTripsToCloud(database, supabase, 'owner-1');
    assert.equal(firstTripBackup.tripsBackedUp, 1);
    assert.equal(supabase.tables.trips.length, 1);
    assert.equal(supabase.tables.trips[0].origin, 'Panipat');
    assert.equal(supabase.tables.trips[0].destination, 'Mumbai');
    assert.equal(supabase.tables.trips[0].agreed_freight_paise, 12500000);

    const secondProfileBackup = await backupTruckProfileToCloud(database, supabase, 'owner-1');
    const secondTripBackup = await backupTripsToCloud(database, supabase, 'owner-1');
    assert.equal(secondProfileBackup.vehicleBackedUp, true);
    assert.equal(secondProfileBackup.driversBackedUp, 1);
    assert.equal(secondTripBackup.tripsBackedUp, 1);
    assert.equal(supabase.tables.vehicles.length, 1);
    assert.equal(supabase.tables.drivers.length, 1);
    assert.equal(supabase.tables.trips.length, 1);

    const localTrips = await listTrips(database);
    assert.equal(localTrips.length, 1);
    assert.equal(localTrips[0].id, tripId);
    assert.equal(localTrips[0].agreedFreightPaise, 12500000);
  } finally {
    database.close();
  }
});

test('restore cloud lock can only be bypassed by the reconciliation capability and is not cleared by it', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await database.runAsync(
      'UPDATE app_safety_state SET restore_requires_cloud_reconciliation = 1, restore_source_device_id = ? WHERE id = 1',
      'source-device-1',
    );
    await assert.rejects(assertCloudBackupAllowed(database), /Cloud backup is paused/);
    await assert.doesNotReject(assertCloudBackupAllowed(database, CLOUD_RECONCILIATION_TOKEN));
    const state = await database.getFirstAsync(
      'SELECT restore_requires_cloud_reconciliation, restore_source_device_id FROM app_safety_state WHERE id = 1',
    );
    assert.equal(state.restore_requires_cloud_reconciliation, 1);
    assert.equal(state.restore_source_device_id, 'source-device-1');
  } finally {
    database.close();
  }
});

test('cloud backup blocks likely web-created duplicates across trips and financial ledgers', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    assert.ok(profile);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-10',
      agreedFreightPaise: 1000000,
      notes: 'Duplicate guard',
    });
    const collectionId = await createTripCollection(database, tripId, {
      amountPaise: 250000,
      collectionType: 'advance',
      collectionDate: '2026-12-10',
      note: 'Advance',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 50000,
      category: 'diesel',
      expenseDate: '2026-12-10',
      note: 'Diesel',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 200000,
      note: 'Driver due',
    });

    const supabase = new FakeSupabase('owner-1', 'workspace-1');
    await backupTruckProfileToCloud(database, supabase, 'owner-1');
    const vehicleId = supabase.tables.vehicles[0].id;
    const driverId = supabase.tables.drivers[0].id;

    supabase.tables.trips.push({
      id: 'web-trip-duplicate',
      workspace_id: 'workspace-1',
      source_record_id: null,
      vehicle_id: vehicleId,
      driver_id: driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      start_date: '2026-12-10',
      agreed_freight_paise: 1000000,
    });
    await assert.rejects(
      backupTripsToCloud(database, supabase, 'owner-1'),
      /same vehicle, driver, route, date and freight/,
    );
    assert.equal(supabase.tables.trips.length, 1);
    supabase.tables.trips.pop();

    await backupTripsToCloud(database, supabase, 'owner-1');
    const remoteTripId = supabase.tables.trips[0].id;

    supabase.tables.trip_collections.push({
      id: 'web-collection-duplicate',
      workspace_id: 'workspace-1',
      source_record_id: null,
      trip_id: remoteTripId,
      collection_type: 'advance',
      amount_paise: 250000,
      collection_date: '2026-12-10',
    });
    await assert.rejects(
      backupTripCollectionsToCloud(database, supabase, 'owner-1'),
      /already matches this trip, amount, type and date/,
    );
    assert.equal(supabase.tables.trip_collections.length, 1);
    supabase.tables.trip_collections.pop();

    supabase.tables.expenses.push({
      id: 'web-expense-duplicate',
      workspace_id: 'workspace-1',
      source_record_id: null,
      trip_id: remoteTripId,
      category: 'diesel',
      amount_paise: 50000,
      expense_date: '2026-12-10',
    });
    await assert.rejects(
      backupTripExpensesToCloud(database, supabase, 'owner-1'),
      /already matches this trip, category, amount and date/,
    );
    assert.equal(supabase.tables.expenses.length, 1);
    supabase.tables.expenses.pop();

    supabase.tables.driver_settlements.push({
      id: 'web-settlement-duplicate',
      workspace_id: 'workspace-1',
      source_record_id: null,
      trip_id: remoteTripId,
      driver_id: driverId,
      amount_due_paise: 200000,
    });
    await assert.rejects(
      backupDriverSettlementsToCloud(database, supabase, 'owner-1'),
      /already exists for this trip in the cloud/,
    );
    assert.equal(supabase.tables.driver_settlements.length, 1);
    supabase.tables.driver_settlements.pop();

    await backupDriverSettlementsToCloud(database, supabase, 'owner-1');
    const remoteSettlementId = supabase.tables.driver_settlements[0].id;
    await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 25000,
      paidDate: '2026-12-11',
      note: 'Part payment',
    });
    supabase.tables.driver_settlement_payments.push({
      id: 'web-payment-duplicate',
      workspace_id: 'workspace-1',
      source_record_id: null,
      settlement_id: remoteSettlementId,
      amount_paise: 25000,
      payment_date: '2026-12-11',
      voided_at: null,
    });
    await assert.rejects(
      backupDriverSettlementsToCloud(database, supabase, 'owner-1'),
      /already matches this settlement, amount and date/,
    );
    assert.equal(supabase.tables.driver_settlement_payments.length, 1);
    assert.ok(collectionId);
    assert.ok(expenseId);
  } finally {
    database.close();
  }
});


test('local sync outbox durably captures inserts, updates and financial voids', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    assert.equal(DATABASE_MIGRATIONS.at(-1).version, 21);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    assert.ok(profile);

    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-11',
      agreedFreightPaise: 500000,
      notes: 'Outbox test',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 25000,
      category: 'diesel',
      expenseDate: '2026-12-11',
      note: 'Fuel',
    });
    await updateTripExpense(database, expenseId, {
      amountPaise: 30000,
      category: 'diesel',
      expenseDate: '2026-12-11',
      note: 'Fuel correction',
    });
    await deleteTripExpense(database, expenseId);

    const pending = await listPendingSyncChanges(database, 500);
    const entities = new Set(pending.map((change) => change.entity_type));
    for (const entity of ['truck', 'driver', 'truck_driver_assignment', 'trip', 'trip_expense']) {
      assert.ok(entities.has(entity), `missing ${entity} event`);
    }

    const expenseEvents = pending.filter((change) => change.entity_type === 'trip_expense');
    assert.deepEqual(expenseEvents.map((change) => change.operation), ['insert', 'update', 'update']);
    assert.equal(JSON.parse(expenseEvents[0].payload_json).amount_paise, 25000);
    assert.equal(JSON.parse(expenseEvents[1].payload_json).amount_paise, 30000);
    assert.equal(JSON.parse(expenseEvents[2].payload_json).id, expenseId);
    assert.ok(JSON.parse(expenseEvents[2].payload_json).deleted_at);
    assert.equal((await listTripExpenses(database, tripId)).length, 0);

    const firstEventId = pending[0].event_id;
    await recordSyncChangeFailure(database, firstEventId, 'temporary network error');
    const retried = await listPendingSyncChanges(database, 500);
    assert.equal(retried.find((change) => change.event_id === firstEventId).attempts, 1);
    assert.equal(retried.find((change) => change.event_id === firstEventId).last_error, 'temporary network error');

    await markSyncChangesDelivered(database, [firstEventId]);
    assert.equal((await listPendingSyncChanges(database, 500)).some((change) => change.event_id === firstEventId), false);

    const beforeSuppressedWrite = (await listPendingSyncChanges(database, 500)).length;
    await setSyncOutboxSuppressed(database, true);
    await database.runAsync("UPDATE trips SET notes = 'cloud refresh' WHERE id = ?", tripId);
    await setSyncOutboxSuppressed(database, false);
    assert.equal((await listPendingSyncChanges(database, 500)).length, beforeSuppressedWrite);
  } finally {
    database.close();
  }
});


test('cloud change pages are validated and durably inboxed before the cursor advances', async () => {
  const database = new NodeSqliteAdapter();
  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const vehicleId = '22222222-2222-4222-8222-222222222222';
  const tripId = '33333333-3333-4333-8333-333333333333';
  const payload = (id, extra = {}) => ({
    id,
    workspace_id: workspaceId,
    created_at: '2026-12-11T09:00:00.000Z',
    updated_at: '2026-12-11T09:00:00.000Z',
    ...extra,
  });
  const pages = [
    {
      data: {
        workspace_id: workspaceId,
        next_cursor: '2',
        changes: [
          {
            revision: '1',
            table_name: 'vehicles',
            record_id: vehicleId,
            operation: 'INSERT',
            payload: payload(vehicleId, { registration_number_display: 'HR00AB1234' }),
            created_at: '2026-12-11T09:00:00.000Z',
          },
          {
            revision: '2',
            table_name: 'trips',
            record_id: tripId,
            operation: 'INSERT',
            payload: payload(tripId, { origin: 'Panipat', destination: 'Delhi' }),
            created_at: '2026-12-11T09:01:00.000Z',
          },
        ],
      },
      error: null,
    },
    {
      data: { workspace_id: workspaceId, next_cursor: '2', changes: [] },
      error: null,
    },
  ];
  const calls = [];
  const supabase = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return pages.shift();
    },
  };

  try {
    await initializeDatabase(database);
    const first = await pullWorkspaceChangesToInbox(database, supabase, workspaceId, 2);
    assert.deepEqual(first, { received: 2, cursor: '2', workspaceId });
    assert.equal(calls[0].name, 'pull_workspace_changes');
    assert.equal(calls[0].args.p_workspace_id, workspaceId);
    assert.equal(calls[0].args.p_after_revision, '0');
    assert.equal(calls[0].args.p_limit, 2);

    const pending = await listPendingCloudChanges(database, workspaceId);
    assert.equal(pending.length, 2);
    assert.equal(pending[0].revision, '1');
    assert.equal(pending[0].table_name, 'vehicles');
    assert.equal(JSON.parse(pending[1].payload_json).origin, 'Panipat');

    const second = await pullWorkspaceChangesToInbox(database, supabase, workspaceId, 2);
    assert.equal(second.received, 0);
    assert.equal(calls[1].args.p_after_revision, '2');
    const runtime = await database.getFirstAsync(
      'SELECT sync_workspace_id, last_pull_cursor FROM sync_runtime_state WHERE id = 1',
    );
    assert.equal(runtime.sync_workspace_id, workspaceId);
    assert.equal(runtime.last_pull_cursor, '2');

    await recordCloudChangeApplyFailure(database, workspaceId, '1', 'parent not applied yet');
    const failed = await listPendingCloudChanges(database, workspaceId);
    assert.equal(failed[0].last_error, 'parent not applied yet');
    await markCloudChangesApplied(database, workspaceId, ['1', '2']);
    assert.equal((await listPendingCloudChanges(database, workspaceId)).length, 0);
  } finally {
    database.close();
  }
});

test('download recovery applies parents before children even when child revisions are older', async () => {
  const database = new NodeSqliteAdapter();
  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const vehicleId = '22222222-2222-4222-8222-222222222222';
  const driverId = '33333333-3333-4333-8333-333333333333';
  const tripId = '44444444-4444-4444-8444-444444444444';
  const timestamp = '2026-12-11T09:00:00.000Z';
  const addInboxChange = async (revision, table, id, payload) => {
    await database.runAsync(
      `INSERT INTO sync_inbox (
        workspace_id, revision, table_name, record_id, operation,
        payload_json, change_created_at, received_at
      ) VALUES (?, ?, ?, ?, 'INSERT', ?, ?, ?)`,
      workspaceId, revision, table, id, JSON.stringify({
        id, workspace_id: workspaceId, created_at: timestamp, updated_at: timestamp, ...payload,
      }), timestamp, timestamp,
    );
  };

  try {
    await initializeDatabase(database);
    // Deliberately persist the child first to simulate interrupted/out-of-order
    // delivery across pages or a previously failed parent application.
    await addInboxChange('1', 'trips', tripId, {
      vehicle_id: vehicleId, driver_id: driverId, origin: 'Panipat',
      destination: 'Delhi', start_date: '2026-12-11', status: 'in_progress',
      agreed_freight_paise: 500000, currency_code: 'INR', notes: null, completed_at: null,
    });
    await addInboxChange('2', 'vehicles', vehicleId, {
      registration_number_display: 'HR 00 AB 1234', registration_number_normalized: 'HR00AB1234',
      nickname: 'Recovery truck', notes: null, archived_at: null,
    });
    await addInboxChange('3', 'drivers', driverId, {
      name: 'Recovery Driver', phone: null, notes: null, archived_at: null,
    });

    const supabase = new FakeSupabase('owner-1', workspaceId);
    const result = await runAutomaticWorkspaceSync(database, supabase, 'owner-1', workspaceId);
    assert.equal(result.applied, 3);

    const truck = await database.getFirstAsync('SELECT id, registration_number FROM trucks WHERE id = ?', 'primary-truck');
    const driver = await database.getFirstAsync('SELECT id, name FROM drivers WHERE id = ?', driverId);
    const trip = await database.getFirstAsync('SELECT id, truck_id, driver_id FROM trips WHERE id = ?', tripId);
    assert.equal(truck.registration_number, 'HR 00 AB 1234');
    assert.equal(driver.name, 'Recovery Driver');
    assert.deepEqual({ ...trip }, { id: tripId, truck_id: 'primary-truck', driver_id: driverId });
    assert.equal((await database.getFirstAsync(
      'SELECT COUNT(*) AS count FROM sync_inbox WHERE workspace_id = ? AND applied_at IS NULL',
      workspaceId,
    )).count, 0);
  } finally {
    database.close();
  }
});

test('download cursor does not advance when the local inbox transaction fails', async () => {
  const database = new NodeSqliteAdapter();
  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const vehicleId = '22222222-2222-4222-8222-222222222222';
  const supabase = {
    rpc: async () => ({
      data: {
        workspace_id: workspaceId,
        next_cursor: '1',
        changes: [{
          revision: '1',
          table_name: 'vehicles',
          record_id: vehicleId,
          operation: 'INSERT',
          payload: {
            id: vehicleId, workspace_id: workspaceId,
            registration_number_display: 'HR00AB1234',
            created_at: '2026-12-11T09:00:00.000Z',
            updated_at: '2026-12-11T09:00:00.000Z',
          },
          created_at: '2026-12-11T09:00:00.000Z',
        }],
      },
      error: null,
    }),
  };

  try {
    await initializeDatabase(database);
    await database.execAsync(`
      CREATE TRIGGER reject_inbox_write
      BEFORE INSERT ON sync_inbox
      BEGIN
        SELECT RAISE(ABORT, 'simulated local storage failure');
      END;
    `);
    await assert.rejects(
      pullWorkspaceChangesToInbox(database, supabase, workspaceId),
      /simulated local storage failure/,
    );
    const runtime = await database.getFirstAsync(
      'SELECT last_pull_cursor FROM sync_runtime_state WHERE id = 1',
    );
    assert.equal(runtime.last_pull_cursor, '0');
    assert.equal((await database.getFirstAsync('SELECT COUNT(*) AS count FROM sync_inbox')).count, 0);
  } finally {
    database.close();
  }
});

test('cloud pull rejects foreign-workspace payloads without advancing the cursor', async () => {
  const database = new NodeSqliteAdapter();
  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const otherWorkspaceId = '99999999-9999-4999-8999-999999999999';
  const recordId = '22222222-2222-4222-8222-222222222222';
  const supabase = {
    rpc: async () => ({
      data: {
        workspace_id: workspaceId,
        next_cursor: '1',
        changes: [{
          revision: '1',
          table_name: 'vehicles',
          record_id: recordId,
          operation: 'INSERT',
          payload: {
            id: recordId,
            workspace_id: otherWorkspaceId,
            created_at: '2026-12-11T09:00:00.000Z',
          },
          created_at: '2026-12-11T09:00:00.000Z',
        }],
      },
      error: null,
    }),
  };
  try {
    await initializeDatabase(database);
    await assert.rejects(
      pullWorkspaceChangesToInbox(database, supabase, workspaceId),
      /outside the expected workspace/,
    );
    const runtime = await database.getFirstAsync(
      'SELECT last_pull_cursor FROM sync_runtime_state WHERE id = 1',
    );
    assert.equal(runtime.last_pull_cursor, '0');
    assert.equal((await listPendingCloudChanges(database, workspaceId)).length, 0);
  } finally {
    database.close();
  }
});

test('device cannot switch cloud workspaces while local business data exists', async () => {
  const database = new NodeSqliteAdapter();
  const workspaceA = '11111111-1111-4111-8111-111111111111';
  const workspaceB = '99999999-9999-4999-8999-999999999999';
  const supabase = {
    rpc: async (_name, args) => ({
      data: { workspace_id: args.p_after_revision ? workspaceA : workspaceA, next_cursor: '0', changes: [] },
      error: null,
    }),
  };
  try {
    await initializeDatabase(database);
    await pullWorkspaceChangesToInbox(database, supabase, workspaceA);
    await seedTruckAndDriver(database);
    await assert.rejects(
      pullWorkspaceChangesToInbox(database, supabase, workspaceB),
      /Local records are linked to a different workspace/,
    );
    const runtime = await database.getFirstAsync(
      'SELECT sync_workspace_id FROM sync_runtime_state WHERE id = 1',
    );
    assert.equal(runtime.sync_workspace_id, workspaceA);
  } finally {
    database.close();
  }
});


test('local restore is blocked after cloud sync has been bound or queued', async () => {
  const database = new NodeSqliteAdapter();
  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const recordId = '22222222-2222-4222-8222-222222222222';
  try {
    await initializeDatabase(database);
    assert.equal((await getLocalRestoreTargetStatus(database)).canRestore, true);

    await database.runAsync(
      `INSERT INTO sync_inbox (
        workspace_id, revision, table_name, record_id, operation,
        payload_json, change_created_at, received_at
      ) VALUES (?, '1', 'vehicles', ?, 'INSERT', ?, ?, ?)`,
      workspaceId,
      recordId,
      JSON.stringify({ id: recordId, workspace_id: workspaceId }),
      '2026-12-11T09:00:00.000Z',
      '2026-12-11T09:00:00.000Z',
    );
    assert.equal((await getLocalRestoreTargetStatus(database)).canRestore, false);

    await database.runAsync('DELETE FROM sync_inbox');
    await database.runAsync(
      "UPDATE sync_runtime_state SET sync_workspace_id = ?, last_pull_cursor = '0' WHERE id = 1",
      workspaceId,
    );
    assert.equal((await getLocalRestoreTargetStatus(database)).canRestore, false);
  } finally {
    database.close();
  }
});

test('local business export is versioned and includes every operational ledger', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    assert.ok(profile);

    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Mumbai',
      tripDate: '2026-12-10',
      agreedFreightPaise: 12500000,
      notes: 'Export test',
    });
    await createTripCollection(database, tripId, {
      amountPaise: 2500000,
      collectionType: 'advance',
      collectionDate: '2026-12-10',
      note: 'Advance',
    });
    await createTripExpense(database, tripId, {
      amountPaise: 500000,
      category: 'diesel',
      expenseDate: '2026-12-10',
      note: 'Diesel',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 1500000,
      note: 'Trip settlement',
    });
    await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 300000,
      paidDate: '2026-12-10',
      note: 'Partial payment',
    });

    await database.runAsync(
      'INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id) VALUES (1, ?, ?, ?)',
      'owner-1', 'workspace-1', 'source-device-1',
    );
    const exported = await exportLocalBusinessData(database);
    assert.equal(exported.format, 'truck-desk-local-export');
    assert.equal(exported.formatVersion, 3);
    assert.equal(exported.databaseSchemaVersion, 21);
    assert.equal(exported.moneyUnit, 'currency-specific minor units');
    assert.equal(exported.source, 'local-device-sqlite');
    assert.equal(exported.sourceDeviceId, 'source-device-1');
    assert.ok(Number.isNaN(Date.parse(exported.exportedAt)) === false);
    assert.equal(exported.data.trucks.length, 1);
    assert.equal(exported.data.trucks[0].is_active, 1);
    assert.equal(exported.data.drivers.length, 1);
    assert.equal(exported.data.truckDriverAssignments.length, 1);
    assert.equal(exported.data.trips[0].agreed_freight_paise, 12500000);
    assert.equal(exported.data.tripCollections[0].amount_paise, 2500000);
    assert.equal(exported.data.tripExpenses[0].amount_paise, 500000);
    assert.equal(exported.data.driverSettlements[0].amount_due_paise, 1500000);
    assert.equal(exported.data.driverSettlementPayments[0].amount_paise, 300000);
    assert.equal('cloud_backup_state' in exported.data, false);
  } finally {
    database.close();
  }
});


test('local export validator rejects unsupported versions, unknown fields, duplicate IDs and broken references', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    assert.ok(profile);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-11',
      agreedFreightPaise: 100000,
      notes: '',
    });
    const valid = await exportLocalBusinessData(database);
    assert.doesNotThrow(() => validateTruckDeskLocalExport(valid));

    const unsupported = structuredClone(valid);
    unsupported.databaseSchemaVersion = 22;
    assert.throws(() => validateTruckDeskLocalExport(unsupported), /schema version 17 through 21/);

    const legacy = structuredClone(valid);
    legacy.formatVersion = 1;
    legacy.databaseSchemaVersion = 11;
    legacy.moneyUnit = 'INR paise';
    delete legacy.sourceDeviceId;
    for (const row of legacy.data.trips) { delete row.currency_code; delete row.status_override; delete row.deleted_at; }
    for (const row of legacy.data.trucks) delete row.is_active;
    for (const key of ['tripCollections', 'tripExpenses', 'driverSettlements', 'driverSettlementPayments']) {
      for (const row of legacy.data[key]) { delete row.voided_at; delete row.void_reason; delete row.deleted_at; }
    }
    assert.doesNotThrow(() => validateTruckDeskLocalExport(legacy));

    const invalidDeviceId = structuredClone(valid);
    invalidDeviceId.sourceDeviceId = 'invalid device id';
    assert.throws(() => validateTruckDeskLocalExport(invalidDeviceId), /sourceDeviceId/);

    const unknownField = structuredClone(valid);
    unknownField.data.trucks[0].unrecognized = true;
    assert.throws(() => validateTruckDeskLocalExport(unknownField), /unsupported field/);

    const duplicateId = structuredClone(valid);
    duplicateId.data.trucks.push({ ...duplicateId.data.trucks[0] });
    assert.throws(() => validateTruckDeskLocalExport(duplicateId), /duplicate id/);

    const brokenReference = structuredClone(valid);
    brokenReference.data.trips[0].truck_id = 'missing-truck';
    assert.throws(() => validateTruckDeskLocalExport(brokenReference), /missing truck or driver/);
    assert.ok(tripId);
  } finally {
    database.close();
  }
});

test('local export validator rejects unsafe money and driver payments above settlement due', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    assert.ok(profile);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-11',
      agreedFreightPaise: 100000,
      notes: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, { amountDuePaise: 1000, note: '' });
    const valid = await exportLocalBusinessData(database);
    const invalidMoney = structuredClone(valid);
    invalidMoney.data.trips[0].agreed_freight_paise = 1.5;
    assert.throws(() => validateTruckDeskLocalExport(invalidMoney), /safe integer/);

    const overpaid = structuredClone(valid);
    overpaid.data.driverSettlementPayments.push({
      id: 'overpayment',
      settlement_id: settlementId,
      amount_paise: 1001,
      paid_at: '2026-12-11',
      note: null,
      created_at: '2026-12-11T10:00:00.000Z',
      voided_at: null,
      void_reason: null,
      deleted_at: null,
    });
    assert.throws(() => validateTruckDeskLocalExport(overpaid), /payments exceed the due amount/);
  } finally {
    database.close();
  }
});

test('restored-data marker fails closed across every cloud backup entry point', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    const initial = await database.getFirstAsync(
      'SELECT restore_requires_cloud_reconciliation, restore_source_device_id FROM app_safety_state WHERE id = 1',
    );
    assert.equal(initial.restore_requires_cloud_reconciliation, 0);
    await database.runAsync(
      'UPDATE app_safety_state SET restore_requires_cloud_reconciliation = 1 WHERE id = 1',
    );

    const fakeSupabase = {};
    const backupActions = [
      backupTruckProfileToCloud,
      backupTripsToCloud,
      backupTripCollectionsToCloud,
      backupTripExpensesToCloud,
      backupDriverSettlementsToCloud,
    ];
    for (const backup of backupActions) {
      await assert.rejects(
        backup(database, fakeSupabase, 'test-user'),
        /Cloud backup is paused because this device contains restored data/,
      );
    }
  } finally {
    database.close();
  }
});

test('rupee amount input uses Indian comma grouping and preserves paise entry', () => {
  assert.equal(formatRupeeInput('45000'), '45,000');
  assert.equal(formatRupeeInput('100000'), '1,00,000');
  assert.equal(formatRupeeInput('12345678'), '1,23,45,678');
  assert.equal(formatRupeeInput('1234567.5'), '12,34,567.5');
  assert.equal(formatRupeeInput('1234567.'), '12,34,567.');
  assert.equal(formatRupeeInput('12,34,567.89'), '12,34,567.89');
  assert.equal(formatRupeeInput(''), '');
});

test('fresh database applies all migrations and persists operational records after reopen', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'truck-desk-sqlite-'));
  const path = join(directory, 'truck-desk.db');
  let database = new NodeSqliteAdapter(path);

  try {
    await initializeDatabase(database);
    const version = await database.getFirstAsync('PRAGMA user_version');
    assert.equal(version.user_version, 21);

    await seedTruckAndDriver(database);

    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      'trip-1', 'primary-truck', 'primary-driver', 'Panipat', 'Mumbai',
      '2026-12-07', 12500000, 'in_progress',
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
    );

    await database.runAsync(
      `INSERT INTO trip_collections (
        id, trip_id, amount_paise, collection_type, collected_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      'collection-1', 'trip-1', 2500000, 'advance',
      '2026-12-07T09:00:00.000Z', '2026-12-07T09:00:00.000Z',
      '2026-12-07T09:00:00.000Z',
    );

    await database.runAsync(
      `INSERT INTO trip_expenses (
        id, trip_id, amount_paise, category, incurred_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      'expense-1', 'trip-1', 500000, 'diesel',
      '2026-12-07T10:00:00.000Z', '2026-12-07T10:00:00.000Z',
      '2026-12-07T10:00:00.000Z',
    );

    await database.runAsync(
      `INSERT INTO driver_settlements (
        id, trip_id, amount_due_paise, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?)`,
      'settlement-1', 'trip-1', 1500000,
      '2026-12-07T11:00:00.000Z', '2026-12-07T11:00:00.000Z',
    );

    await database.runAsync(
      `INSERT INTO driver_settlement_payments (
        id, settlement_id, amount_paise, paid_at, created_at
      ) VALUES (?, ?, ?, ?, ?)`,
      'payment-1', 'settlement-1', 500000,
      '2026-12-07T12:00:00.000Z', '2026-12-07T12:00:00.000Z',
    );

    database.close();
    database = new NodeSqliteAdapter(path);
    await initializeDatabase(database);

    const trip = await database.getFirstAsync(
      'SELECT agreed_freight_paise FROM trips WHERE id = ?', 'trip-1',
    );
    const collection = await database.getFirstAsync(
      'SELECT amount_paise FROM trip_collections WHERE id = ?', 'collection-1',
    );
    const expense = await database.getFirstAsync(
      'SELECT amount_paise FROM trip_expenses WHERE id = ?', 'expense-1',
    );
    const payment = await database.getFirstAsync(
      'SELECT amount_paise FROM driver_settlement_payments WHERE id = ?', 'payment-1',
    );
    const profile = await getTruckDriverProfile(database);

    assert.equal(trip.agreed_freight_paise, 12500000);
    assert.equal(collection.amount_paise, 2500000);
    assert.equal(expense.amount_paise, 500000);
    assert.equal(payment.amount_paise, 500000);
    assert.equal(profile.registrationNumber, 'HR 00 AB 1234');
    assert.equal(profile.driverName, 'Test Driver');
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('upgrading a version 1 database preserves truck and driver data', async () => {
  const database = new NodeSqliteAdapter();

  try {
    const versionOne = DATABASE_MIGRATIONS.find((migration) => migration.version === 1);
    assert.ok(versionOne);
    await database.execAsync(versionOne.sql);
    await database.execAsync('PRAGMA user_version = 1;');

    await database.runAsync(
      `INSERT INTO trucks (id, registration_number, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
      'primary-truck', 'HR 00 AB 1234',
      '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO drivers (id, name, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
      'primary-driver', 'Existing Driver',
      '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO truck_driver_assignments (id, truck_id, driver_id, assigned_at)
       VALUES (?, ?, ?, ?)`,
      'primary-assignment', 'primary-truck', 'primary-driver',
      '2026-12-01T00:00:00.000Z',
    );

    await initializeDatabase(database);

    const version = await database.getFirstAsync('PRAGMA user_version');
    const profile = await getTruckDriverProfile(database);
    const tripsTable = await database.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'trips'",
    );

    assert.equal(version.user_version, 21);
    assert.equal(profile.registrationNumber, 'HR 00 AB 1234');
    assert.equal(profile.driverName, 'Existing Driver');
    assert.equal(tripsTable.name, 'trips');
  } finally {
    database.close();
  }
});

test('multiple saved drivers can be selected per trip without changing earlier trip history', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const originalProfile = await getTruckDriverProfile(database);
    assert.ok(originalProfile);

    const firstTripId = await createTrip(database, {
      driverId: originalProfile.driverId,
      origin: 'Panipat',
      destination: 'Mumbai',
      tripDate: '2026-12-07',
      agreedFreightPaise: 4500000,
      notes: 'Driven by the primary driver',
    });

    const secondDriverId = await createDriver(database, {
      name: 'Second Driver',
      phone: '9999999999',
      notes: 'Additional saved driver',
    });
    const savedDrivers = await listDrivers(database);
    assert.equal(savedDrivers.length, 2);
    assert.equal(savedDrivers.find((driver) => driver.id === secondDriverId)?.name, 'Second Driver');

    const secondTripId = await createTrip(database, {
      driverId: secondDriverId,
      origin: 'Delhi',
      destination: 'Jaipur',
      tripDate: '2026-12-08',
      agreedFreightPaise: 3000000,
      notes: '',
    });

    const firstTrip = await database.getFirstAsync(
      `SELECT t.driver_id AS driverId, d.name AS driverName
       FROM trips t JOIN drivers d ON d.id = t.driver_id
       WHERE t.id = ?`,
      firstTripId,
    );
    const secondTrip = await database.getFirstAsync(
      `SELECT t.driver_id AS driverId, d.name AS driverName
       FROM trips t JOIN drivers d ON d.id = t.driver_id
       WHERE t.id = ?`,
      secondTripId,
    );

    assert.equal(firstTrip.driverId, originalProfile.driverId);
    assert.equal(firstTrip.driverName, 'Test Driver');
    assert.equal(secondTrip.driverId, secondDriverId);
    assert.equal(secondTrip.driverName, 'Second Driver');

    const activeAssignment = await database.getFirstAsync(
      'SELECT driver_id AS driverId, ended_at FROM truck_driver_assignments WHERE truck_id = ? AND ended_at IS NULL',
      originalProfile.truckId,
    );
    assert.equal(activeAssignment.driverId, originalProfile.driverId);
    assert.equal(activeAssignment.ended_at, null);

    const trips = await listTrips(database);
    assert.equal(trips.find((trip) => trip.id === firstTripId)?.driverName, 'Test Driver');
    assert.equal(trips.find((trip) => trip.id === secondTripId)?.driverName, 'Second Driver');
  } finally {
    database.close();
  }
});

test('drivers can be edited and removed from selection without deleting trip history', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    assert.ok(profile);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-07',
      agreedFreightPaise: 100000,
      notes: '',
    });

    await updateDriver(database, profile.driverId, {
      name: 'Updated Driver',
      phone: '9876543210',
      notes: 'Updated notes',
    });
    const updated = (await listDrivers(database)).find((driver) => driver.id === profile.driverId);
    assert.equal(updated?.name, 'Updated Driver');
    assert.equal(updated?.phone, '9876543210');
    assert.equal(updated?.notes, 'Updated notes');
    await assert.rejects(archiveDriver(database, profile.driverId), /current primary driver/);

    const secondaryDriverId = await createDriver(database, {
      name: 'Secondary Driver', phone: '', notes: '',
    });
    const secondaryTripId = await createTrip(database, {
      driverId: secondaryDriverId,
      origin: 'Delhi',
      destination: 'Jaipur',
      tripDate: '2026-12-08',
      agreedFreightPaise: 100000,
      notes: '',
    });
    await archiveDriver(database, secondaryDriverId);
    assert.equal((await listDrivers(database)).some((driver) => driver.id === secondaryDriverId), false);
    const historicalTrip = await database.getFirstAsync(
      'SELECT driver_id AS driverId FROM trips WHERE id = ?',
      secondaryTripId,
    );
    assert.equal(historicalTrip.driverId, secondaryDriverId);
    assert.equal((await listTrips(database)).some((trip) => trip.id === secondaryTripId), true);
    assert.equal((await getTruckDriverProfile(database))?.driverId, profile.driverId);
    await assert.rejects(archiveDriver(database, 'missing-driver'), /Driver not found/);
    await assert.rejects(updateDriver(database, 'missing-driver', {
      name: 'Missing', phone: '', notes: '',
    }), /Driver not found/);
    assert.equal((await listTrips(database)).find((trip) => trip.id === tripId)?.driverName, 'Updated Driver');
  } finally {
    database.close();
  }
});

test('driver creation requires a name and trip creation rejects unknown driver IDs', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    await assert.rejects(
      createDriver(database, { name: '  ', phone: '', notes: '' }),
      /Enter the driver name/,
    );
    await assert.rejects(
      createTrip(database, {
        driverId: 'missing-driver',
        origin: 'Panipat',
        destination: 'Delhi',
        tripDate: '2026-12-07',
        agreedFreightPaise: 100000,
        notes: '',
      }),
      /Choose a driver saved in the truck profile/,
    );
  } finally {
    database.close();
  }
});

test('trip status stays independent of date changes and completed trips can be reopened', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    assert.ok(profile);

    const offsetDate = (days) => {
      const date = new Date();
      date.setDate(date.getDate() + days);
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };
    const tripId = await createTrip(database, {
      driverId: profile.driverId, origin: 'Panipat', destination: 'Mumbai',
      tripDate: offsetDate(1), agreedFreightPaise: 100000, notes: '',
    });
    const original = await database.getFirstAsync('SELECT * FROM trips WHERE id = ?', tripId);
    const collectionId = await createTripCollection(database, tripId, {
      amountPaise: 25000, collectionType: 'advance', collectionDate: offsetDate(1), note: 'Advance',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 5000, category: 'diesel', expenseDate: offsetDate(1), note: 'Diesel',
    });
    const settlementId = await saveDriverSettlement(database, tripId, { amountDuePaise: 20000, note: 'Driver due' });
    const paymentId = await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 10000, paidDate: offsetDate(1), note: 'Part payment',
    });
    assert.equal((await listTrips(database)).find((trip) => trip.id === tripId)?.status, 'scheduled');

    await updateTrip(database, tripId, {
      driverId: profile.driverId, origin: 'Panipat', destination: 'Mumbai',
      tripDate: offsetDate(-1), agreedFreightPaise: 100000, notes: '', status: 'scheduled',
    });
    assert.equal((await listTrips(database)).find((trip) => trip.id === tripId)?.status, 'scheduled');

    await updateTrip(database, tripId, {
      driverId: profile.driverId, origin: 'Panipat', destination: 'Mumbai',
      tripDate: offsetDate(2), agreedFreightPaise: 100000, notes: '', status: 'in_progress',
    });
    assert.equal((await listTrips(database)).find((trip) => trip.id === tripId)?.status, 'in_progress');

    await completeTrip(database, tripId);
    const completed = await database.getFirstAsync('SELECT status, status_override, completed_at FROM trips WHERE id = ?', tripId);
    assert.equal(completed.status, 'completed');
    assert.equal(completed.status_override, 'completed');
    assert.ok(completed.completed_at);

    await updateTrip(database, tripId, {
      driverId: profile.driverId, origin: 'Panipat', destination: 'Mumbai',
      tripDate: offsetDate(-2), agreedFreightPaise: 100000, notes: '', status: 'in_progress',
    });
    const reopened = await database.getFirstAsync('SELECT status, status_override, completed_at FROM trips WHERE id = ?', tripId);
    assert.equal(reopened.status, 'in_progress');
    assert.equal(reopened.status_override, 'in_progress');
    assert.equal(reopened.completed_at, null);
    assert.equal((await listTrips(database)).find((trip) => trip.id === tripId)?.status, 'in_progress');
    assert.equal((await listTripCollections(database)).filter((item) => item.tripId === tripId && item.id === collectionId).length, 1);
    assert.equal((await listTripExpenses(database, tripId)).find((item) => item.id === expenseId)?.amountPaise, 5000);
    assert.equal((await listDriverSettlements(database)).find((item) => item.id === settlementId)?.totalPaidPaise, 10000);
    assert.equal((await listDriverSettlementPayments(database)).find((item) => item.id === paymentId)?.amountPaise, 10000);
    assert.equal(original.status, 'in_progress');
  } finally {
    database.close();
  }
});

test('trip history pagination keeps all active trips visible and pages completed trips without renumbering', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    const completedIds = [];
    const activeIds = [];

    for (let index = 0; index < 12; index += 1) {
      const tripId = await createTrip(database, {
        driverId: profile.driverId,
        origin: `Origin ${index + 1}`,
        destination: `Destination ${index + 1}`,
        tripDate: `2026-12-${String(index + 1).padStart(2, '0')}`,
        agreedFreightPaise: 100000,
        notes: '',
      });
      if (index < 10) {
        await completeTrip(database, tripId);
        completedIds.push(tripId);
      } else {
        activeIds.push(tripId);
      }
    }

    assert.equal(await countCompletedTrips(database), 10);

    const firstPage = await listTrips(database, 4, 0);
    const firstCompleted = firstPage.filter((trip) => trip.status === 'completed');
    assert.equal(firstPage.filter((trip) => trip.status === 'in_progress').length, 2);
    assert.equal(firstCompleted.length, 4);
    assert.deepEqual(firstCompleted.map((trip) => trip.id), completedIds.slice().reverse().slice(0, 4));

    const secondPage = await listTrips(database, 4, 4);
    const secondCompleted = secondPage.filter((trip) => trip.status === 'completed');
    assert.equal(secondCompleted.length, 4);
    assert.deepEqual(secondCompleted.map((trip) => trip.id), completedIds.slice().reverse().slice(4, 8));

    const finalPage = await listTrips(database, 4, 8);
    const finalCompleted = finalPage.filter((trip) => trip.status === 'completed');
    assert.equal(finalCompleted.length, 2);
    assert.deepEqual(finalCompleted.map((trip) => trip.id), completedIds.slice().reverse().slice(8));
    const allTrips = await listTrips(database);
    const sequenceById = new Map(allTrips.map((trip) => [trip.id, trip.sequenceNumber]));
    for (const trip of [...firstPage, ...secondPage, ...finalPage]) {
      assert.equal(trip.sequenceNumber, sequenceById.get(trip.id));
    }
    assert.deepEqual(
      finalPage.filter((trip) => trip.status === 'in_progress').map((trip) => trip.id),
      activeIds.slice().reverse(),
    );
    assert.equal(await countCompletedTrips(database), 10);
  } finally {
    database.close();
  }
});

test('version 5 to 10 migrations add account-bound backup metadata without changing operational records', async () => {
  const database = new NodeSqliteAdapter();

  try {
    for (const migration of DATABASE_MIGRATIONS.filter((item) => item.version <= 5)) {
      await database.execAsync(migration.sql);
    }
    await database.execAsync('PRAGMA user_version = 5;');
    await seedTruckAndDriver(database);
    const profileBefore = await getTruckDriverProfile(database);
    assert.ok(profileBefore);

    await initializeDatabase(database);

    const version = await database.getFirstAsync('PRAGMA user_version');
    const stateTable = await database.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cloud_backup_state'",
    );
    const recordsTable = await database.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cloud_backup_records'",
    );
    const profileAfter = await getTruckDriverProfile(database);

    assert.equal(version.user_version, 21);
    assert.equal(stateTable.name, 'cloud_backup_state');
    assert.equal(recordsTable.name, 'cloud_backup_records');
    assert.equal(profileAfter.registrationNumber, profileBefore.registrationNumber);
    assert.equal(profileAfter.driverName, profileBefore.driverName);
    assert.equal(await database.getFirstAsync('SELECT COUNT(*) AS count FROM cloud_backup_state').then((row) => row.count), 0);
  } finally {
    database.close();
  }
});

test('version 6 to 10 migrations add trip and collection backup checkpoints without changing saved records', async () => {
  const database = new NodeSqliteAdapter();

  try {
    for (const migration of DATABASE_MIGRATIONS.filter((item) => item.version <= 6)) {
      await database.execAsync(migration.sql);
    }
    await database.execAsync('PRAGMA user_version = 6;');
    await seedTruckAndDriver(database);
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      'trip-before-cloud-backup', 'primary-truck', 'primary-driver',
      'Panipat', 'Delhi', '2026-12-07', 125000, 'completed',
      '2026-12-07T08:00:00.000Z', '2026-12-07T09:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id, last_backup_at)
       VALUES (1, 'user-1', 'workspace-1', 'device-1', '2026-12-07T10:00:00.000Z')`,
    );

    await initializeDatabase(database);

    const version = await database.getFirstAsync('PRAGMA user_version');
    const checkpointTable = await database.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cloud_trip_backup_records'",
    );
    const trip = await database.getFirstAsync(
      'SELECT origin, destination, agreed_freight_paise, status FROM trips WHERE id = ?',
      'trip-before-cloud-backup',
    );
    const backupState = await database.getFirstAsync(
      'SELECT user_id, workspace_id, device_id, last_backup_at, last_trip_backup_at FROM cloud_backup_state WHERE id = 1',
    );

    assert.equal(version.user_version, 21);
    assert.equal(checkpointTable.name, 'cloud_trip_backup_records');
    assert.equal(trip.origin, 'Panipat');
    assert.equal(trip.destination, 'Delhi');
    assert.equal(trip.agreed_freight_paise, 125000);
    assert.equal(trip.status, 'completed');
    assert.equal(backupState.user_id, 'user-1');
    assert.equal(backupState.workspace_id, 'workspace-1');
    assert.equal(backupState.device_id, 'device-1');
    assert.equal(backupState.last_backup_at, '2026-12-07T10:00:00.000Z');
    assert.equal(backupState.last_trip_backup_at, null);
  } finally {
    database.close();
  }
});

test('version 7 to 10 migration adds collection backup checkpoints without changing saved collections', async () => {
  const database = new NodeSqliteAdapter();

  try {
    for (const migration of DATABASE_MIGRATIONS.filter((item) => item.version <= 7)) {
      await database.execAsync(migration.sql);
    }
    await database.execAsync('PRAGMA user_version = 7;');
    await seedTruckAndDriver(database);
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      'trip-collection-backup', 'primary-truck', 'primary-driver',
      'Panipat', 'Delhi', '2026-12-07', 125000, 'completed',
      '2026-12-07T08:00:00.000Z', '2026-12-07T09:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO trip_collections (
        id, trip_id, amount_paise, collection_type, collected_at, note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      'collection-before-cloud-backup', 'trip-collection-backup', 25000,
      'advance', '2026-12-07', 'Customer advance',
      '2026-12-07T09:00:00.000Z', '2026-12-07T09:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id, last_backup_at, last_trip_backup_at)
       VALUES (1, 'user-1', 'workspace-1', 'device-1', '2026-12-07T10:00:00.000Z', '2026-12-07T10:30:00.000Z')`,
    );

    await initializeDatabase(database);

    const version = await database.getFirstAsync('PRAGMA user_version');
    const checkpointTable = await database.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cloud_trip_collection_backup_records'",
    );
    const collection = await database.getFirstAsync(
      'SELECT trip_id, amount_paise, collection_type, collected_at, note FROM trip_collections WHERE id = ?',
      'collection-before-cloud-backup',
    );
    const backupState = await database.getFirstAsync(
      'SELECT last_trip_backup_at, last_collection_backup_at FROM cloud_backup_state WHERE id = 1',
    );

    assert.equal(version.user_version, 21);
    assert.equal(checkpointTable.name, 'cloud_trip_collection_backup_records');
    assert.equal(collection.trip_id, 'trip-collection-backup');
    assert.equal(collection.amount_paise, 25000);
    assert.equal(collection.collection_type, 'advance');
    assert.equal(collection.collected_at, '2026-12-07');
    assert.equal(collection.note, 'Customer advance');
    assert.equal(backupState.last_trip_backup_at, '2026-12-07T10:30:00.000Z');
    assert.equal(backupState.last_collection_backup_at, null);
  } finally {
    database.close();
  }
});

test('freight collection cloud backup is idempotent and preserves cloud voids', async () => {
  const database = new NodeSqliteAdapter();
  const userId = 'owner-user';
  const workspaceId = 'owner-workspace';
  const supabase = new FakeSupabase(userId, workspaceId);

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    assert.ok(profile);
    const tripId = 'migration-trip';
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, notes, completed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress', '', NULL, ?, ?)`,
      tripId, profile.truckId, profile.driverId, 'Panipat', 'Delhi', '2026-12-07',
      125000, '2026-12-07T10:00:00.000Z', '2026-12-07T10:00:00.000Z',
    );
    const collectionId = await createTripCollection(database, tripId, {
      amountPaise: 25000,
      collectionType: 'advance',
      collectionDate: '2026-12-07',
      note: 'Customer advance',
    });
    const trip = await database.getFirstAsync(
      'SELECT updated_at FROM trips WHERE id = ?', tripId,
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_state (
        id, user_id, workspace_id, device_id, last_backup_at, last_trip_backup_at
      ) VALUES (1, ?, ?, ?, ?, ?)`,
      userId, workspaceId, 'device-1',
      '2026-12-07T10:00:00.000Z', '2026-12-07T10:30:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_trip_backup_records (
        trip_id, source_record_id, remote_id, last_local_updated_at, last_remote_updated_at
      ) VALUES (?, ?, ?, ?, ?)`,
      tripId, 'device-1:trip:local-trip', 'remote-trip-1',
      trip.updated_at, '2026-12-07T10:00:00.000Z',
    );

    const first = await backupTripCollectionsToCloud(database, supabase, userId);
    assert.equal(first.collectionsBackedUp, 1);
    assert.equal(supabase.tables.trip_collections.length, 1);
    assert.equal(supabase.tables.trip_collections[0].trip_id, 'remote-trip-1');
    assert.equal(supabase.tables.trip_collections[0].amount_paise, 25000);
    assert.equal(supabase.tables.trip_collections[0].collection_type, 'advance');
    assert.equal(supabase.tables.trip_collections[0].collection_date, '2026-12-07');
    assert.equal(supabase.tables.trip_collections[0].notes, 'Customer advance');

    const second = await backupTripCollectionsToCloud(database, supabase, userId);
    assert.equal(second.collectionsBackedUp, 1);
    assert.equal(supabase.tables.trip_collections.length, 1);

    supabase.tables.trip_collections[0].voided_at = '2026-12-08T10:00:00.000Z';
    supabase.tables.trip_collections[0].void_reason = 'Duplicate receipt entered';
    const third = await backupTripCollectionsToCloud(database, supabase, userId);
    assert.equal(third.collectionsBackedUp, 1);
    assert.equal(supabase.tables.trip_collections.length, 1);
    assert.equal(supabase.tables.trip_collections[0].voided_at, '2026-12-08T10:00:00.000Z');
    assert.equal(supabase.tables.trip_collections[0].void_reason, 'Duplicate receipt entered');

    await database.runAsync(
      'UPDATE trip_collections SET amount_paise = ?, updated_at = ? WHERE id = ?',
      30000, '2026-12-09T10:00:00.000Z', collectionId,
    );
    await assert.rejects(
      backupTripCollectionsToCloud(database, supabase, userId),
      /different details/,
    );
    assert.equal(supabase.tables.trip_collections.length, 1);
  } finally {
    database.close();
  }
});

test('trip expense cloud backup is idempotent, keeps voids, and pauses after local edits', async () => {
  const database = new NodeSqliteAdapter();
  const userId = 'owner-user';
  const workspaceId = 'owner-workspace';
  const supabase = new FakeSupabase(userId, workspaceId);

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const truck = await database.getFirstAsync('SELECT id FROM trucks LIMIT 1');
    const driver = await database.getFirstAsync('SELECT id FROM drivers LIMIT 1');
    assert.ok(truck?.id);
    assert.ok(driver?.id);
    const tripId = 'migration-trip';
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, notes, completed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress', '', NULL, ?, ?)`,
      tripId, truck.id, driver.id, 'Panipat', 'Delhi', '2026-12-07',
      125000, '2026-12-07T10:00:00.000Z', '2026-12-07T10:00:00.000Z',
    );
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 500000,
      category: 'diesel',
      expenseDate: '2026-12-07',
      note: 'Fuel at highway pump',
    });
    const trip = await database.getFirstAsync(
      'SELECT updated_at FROM trips WHERE id = ?', tripId,
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_state (
        id, user_id, workspace_id, device_id, last_backup_at, last_trip_backup_at
      ) VALUES (1, ?, ?, ?, ?, ?)`,
      userId, workspaceId, 'device-1',
      '2026-12-07T10:00:00.000Z', '2026-12-07T10:30:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_records (
        entity_type, local_id, source_record_id, remote_id,
        last_local_updated_at, last_remote_updated_at
      ) VALUES ('vehicle', 'primary-truck', 'device-1:vehicle:primary-truck',
        'remote-vehicle-1', ?, ?)`,
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_trip_backup_records (
        trip_id, source_record_id, remote_id, last_local_updated_at, last_remote_updated_at
      ) VALUES (?, ?, ?, ?, ?)`,
      tripId, 'device-1:trip:local-trip', 'remote-trip-1',
      trip.updated_at, '2026-12-07T10:00:00.000Z',
    );

    const first = await backupTripExpensesToCloud(database, supabase, userId);
    assert.equal(first.expensesBackedUp, 1);
    assert.equal(supabase.tables.expenses.length, 1);
    assert.equal(supabase.tables.expenses[0].trip_id, 'remote-trip-1');
    assert.equal(supabase.tables.expenses[0].vehicle_id, 'remote-vehicle-1');
    assert.equal(supabase.tables.expenses[0].amount_paise, 500000);
    assert.equal(supabase.tables.expenses[0].category, 'diesel');
    assert.equal(supabase.tables.expenses[0].expense_date, '2026-12-07');
    assert.equal(supabase.tables.expenses[0].notes, 'Fuel at highway pump');

    const second = await backupTripExpensesToCloud(database, supabase, userId);
    assert.equal(second.expensesBackedUp, 1);
    assert.equal(supabase.tables.expenses.length, 1);

    supabase.tables.expenses[0].voided_at = '2026-12-08T10:00:00.000Z';
    supabase.tables.expenses[0].void_reason = 'Receipt entered twice';
    const third = await backupTripExpensesToCloud(database, supabase, userId);
    assert.equal(third.expensesBackedUp, 1);
    assert.equal(supabase.tables.expenses.length, 1);
    assert.equal(supabase.tables.expenses[0].voided_at, '2026-12-08T10:00:00.000Z');
    assert.equal(supabase.tables.expenses[0].void_reason, 'Receipt entered twice');

    await updateTripExpense(database, expenseId, {
      amountPaise: 550000,
      category: 'diesel',
      expenseDate: '2026-12-07',
      note: 'Corrected fuel total',
    });
    await assert.rejects(
      backupTripExpensesToCloud(database, supabase, userId),
      /different details/,
    );
    assert.equal(supabase.tables.expenses.length, 1);
  } finally {
    database.close();
  }
});

test('trip expense cloud backup pauses if a previously backed-up expense is deleted locally', async () => {
  const database = new NodeSqliteAdapter();
  const userId = 'owner-user';
  const workspaceId = 'owner-workspace';
  const supabase = new FakeSupabase(userId, workspaceId);

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-07',
      agreedFreightPaise: 125000,
      notes: '',
    });
    const trip = await database.getFirstAsync(
      'SELECT updated_at FROM trips WHERE id = ?', tripId,
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_state (
        id, user_id, workspace_id, device_id, last_backup_at, last_trip_backup_at
      ) VALUES (1, ?, ?, ?, ?, ?)`,
      userId, workspaceId, 'device-1',
      '2026-12-07T10:00:00.000Z', '2026-12-07T10:30:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_records (
        entity_type, local_id, source_record_id, remote_id,
        last_local_updated_at, last_remote_updated_at
      ) VALUES ('vehicle', 'primary-truck', 'device-1:vehicle:primary-truck',
        'remote-vehicle-1', ?, ?)`,
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_trip_backup_records (
        trip_id, source_record_id, remote_id, last_local_updated_at, last_remote_updated_at
      ) VALUES (?, ?, ?, ?, ?)`,
      tripId, 'device-1:trip:local-trip', 'remote-trip-1',
      trip.updated_at, '2026-12-07T10:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_trip_expense_backup_records (
        expense_id, source_record_id, remote_id, last_local_updated_at, last_remote_created_at
      ) VALUES ('deleted-expense', 'device-1:trip_expense:deleted-expense',
        'remote-expense-1', '2026-12-07T10:00:00.000Z', '2026-12-07T10:00:00.000Z')`,
    );

    await assert.rejects(
      backupTripExpensesToCloud(database, supabase, userId),
      /deleted on this device/,
    );
    assert.equal(supabase.tables.expenses.length, 0);
  } finally {
    database.close();
  }
});

test('version 8 to 10 migrations preserve driver settlements and payments and add backup checkpoints', async () => {
  const database = new NodeSqliteAdapter();

  try {
    for (const migration of DATABASE_MIGRATIONS.filter((item) => item.version <= 8)) {
      await database.execAsync(migration.sql);
    }
    await database.execAsync('PRAGMA user_version = 8;');
    await seedTruckAndDriver(database);
    const truck = await database.getFirstAsync('SELECT id FROM trucks LIMIT 1');
    const driver = await database.getFirstAsync('SELECT id FROM drivers LIMIT 1');
    assert.ok(truck?.id);
    assert.ok(driver?.id);
    const tripId = 'migration-trip';
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, notes, completed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress', '', NULL, ?, ?)`,
      tripId, truck.id, driver.id, 'Panipat', 'Delhi', '2026-12-07',
      125000, '2026-12-07T10:00:00.000Z', '2026-12-07T10:00:00.000Z',
    );
    await database.runAsync(
      "INSERT INTO driver_settlements (id, trip_id, amount_due_paise, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      'migration-settlement', tripId, 800000, 'Agreed driver payment',
      '2026-12-07T10:05:00.000Z', '2026-12-07T10:05:00.000Z',
    );
    await database.runAsync(
      "INSERT INTO driver_settlement_payments (id, settlement_id, amount_paise, paid_at, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      'migration-payment', 'migration-settlement', 300000, '2026-12-07', 'First partial payment',
      '2026-12-07T10:10:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_state (
        id, user_id, workspace_id, device_id, last_backup_at
      ) VALUES (1, 'user-1', 'workspace-1', 'device-1', '2026-12-07T10:00:00.000Z')`,
    );

    await initializeDatabase(database);

    const version = await database.getFirstAsync('PRAGMA user_version');
    const state = await database.getFirstAsync(
      'SELECT last_expense_backup_at, last_driver_settlement_backup_at FROM cloud_backup_state WHERE id = 1',
    );
    const settlement = await database.getFirstAsync(
      'SELECT amount_due_paise, note FROM driver_settlements WHERE id = ?', 'migration-settlement',
    );
    const payment = await database.getFirstAsync(
      'SELECT amount_paise, paid_at, note FROM driver_settlement_payments WHERE settlement_id = ?',
      'migration-settlement',
    );
    const settlementCheckpoints = await database.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cloud_driver_settlement_backup_records'",
    );
    const paymentCheckpoints = await database.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cloud_driver_settlement_payment_backup_records'",
    );

    assert.equal(version.user_version, 21);
    assert.equal(state.last_expense_backup_at, null);
    assert.equal(state.last_driver_settlement_backup_at, null);
    assert.equal(settlement.amount_due_paise, 800000);
    assert.equal(settlement.note, 'Agreed driver payment');
    assert.equal(payment.amount_paise, 300000);
    assert.equal(payment.paid_at, '2026-12-07');
    assert.equal(payment.note, 'First partial payment');
    assert.equal(settlementCheckpoints.name, 'cloud_driver_settlement_backup_records');
    assert.equal(paymentCheckpoints.name, 'cloud_driver_settlement_payment_backup_records');
  } finally {
    database.close();
  }
});

test('driver settlement cloud backup keeps due and partial payments separate, is idempotent, and preserves cloud voids', async () => {
  const database = new NodeSqliteAdapter();
  const userId = 'owner-user';
  const workspaceId = 'owner-workspace';
  const supabase = new FakeSupabase(userId, workspaceId);

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-07',
      agreedFreightPaise: 125000,
      notes: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 800000,
      note: 'Agreed driver trip payment',
    });
    const firstPaymentId = await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 300000,
      paidDate: '2026-12-07',
      note: 'Advance paid',
    });
    await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 200000,
      paidDate: '2026-12-08',
      note: 'Second part payment',
    });
    const trip = await database.getFirstAsync(
      'SELECT updated_at FROM trips WHERE id = ?', tripId,
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_state (
        id, user_id, workspace_id, device_id, last_backup_at, last_trip_backup_at
      ) VALUES (1, ?, ?, ?, ?, ?)`,
      userId, workspaceId, 'device-1',
      '2026-12-07T10:00:00.000Z', '2026-12-07T10:30:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_records (
        entity_type, local_id, source_record_id, remote_id,
        last_local_updated_at, last_remote_updated_at
      ) VALUES
        ('vehicle', 'primary-truck', 'device-1:vehicle:primary-truck', 'remote-vehicle-1', ?, ?),
        ('driver', 'primary-driver', 'device-1:driver:primary-driver', 'remote-driver-1', ?, ?)`,
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_trip_backup_records (
        trip_id, source_record_id, remote_id, last_local_updated_at, last_remote_updated_at
      ) VALUES (?, ?, ?, ?, ?)`,
      tripId, 'device-1:trip:local-trip', 'remote-trip-1',
      trip.updated_at, '2026-12-07T10:00:00.000Z',
    );

    const first = await backupDriverSettlementsToCloud(database, supabase, userId);
    assert.equal(first.settlementsBackedUp, 1);
    assert.equal(first.paymentsBackedUp, 2);
    assert.equal(supabase.tables.driver_settlements.length, 1);
    assert.equal(supabase.tables.driver_settlement_payments.length, 2);
    const remoteSettlement = supabase.tables.driver_settlements[0];
    assert.equal(remoteSettlement.trip_id, 'remote-trip-1');
    assert.equal(remoteSettlement.driver_id, 'remote-driver-1');
    assert.equal(remoteSettlement.amount_due_paise, 800000);
    assert.equal(remoteSettlement.notes, 'Agreed driver trip payment');
    assert.deepEqual(
      supabase.tables.driver_settlement_payments.map((payment) => payment.amount_paise).sort((a, b) => a - b),
      [200000, 300000],
    );
    assert.equal(
      supabase.tables.driver_settlement_payments.find((payment) => payment.notes === 'Advance paid').settlement_id,
      remoteSettlement.id,
    );

    const second = await backupDriverSettlementsToCloud(database, supabase, userId);
    assert.equal(second.settlementsBackedUp, 1);
    assert.equal(second.paymentsBackedUp, 2);
    assert.equal(supabase.tables.driver_settlements.length, 1);
    assert.equal(supabase.tables.driver_settlement_payments.length, 2);

    const remoteFirstPayment = supabase.tables.driver_settlement_payments.find(
      (payment) => payment.source_record_id.endsWith(firstPaymentId),
    );
    remoteFirstPayment.voided_at = '2026-12-09T10:00:00.000Z';
    remoteFirstPayment.void_reason = 'Duplicate payment entry';
    const third = await backupDriverSettlementsToCloud(database, supabase, userId);
    assert.equal(third.paymentsBackedUp, 2);
    assert.equal(remoteFirstPayment.voided_at, '2026-12-09T10:00:00.000Z');
    assert.equal(remoteFirstPayment.void_reason, 'Duplicate payment entry');
  } finally {
    database.close();
  }
});

test('driver settlement cloud backup pauses after local settlement edits or payment deletions', async () => {
  const database = new NodeSqliteAdapter();
  const userId = 'owner-user';
  const workspaceId = 'owner-workspace';
  const supabase = new FakeSupabase(userId, workspaceId);

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-07',
      agreedFreightPaise: 125000,
      notes: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 800000,
      note: 'Agreed driver trip payment',
    });
    const paymentId = await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 300000,
      paidDate: '2026-12-07',
      note: 'Advance paid',
    });
    const trip = await database.getFirstAsync(
      'SELECT updated_at FROM trips WHERE id = ?', tripId,
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_state (
        id, user_id, workspace_id, device_id, last_backup_at, last_trip_backup_at
      ) VALUES (1, ?, ?, ?, ?, ?)`,
      userId, workspaceId, 'device-1',
      '2026-12-07T10:00:00.000Z', '2026-12-07T10:30:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_backup_records (
        entity_type, local_id, source_record_id, remote_id,
        last_local_updated_at, last_remote_updated_at
      ) VALUES
        ('vehicle', 'primary-truck', 'device-1:vehicle:primary-truck', 'remote-vehicle-1', ?, ?),
        ('driver', 'primary-driver', 'device-1:driver:primary-driver', 'remote-driver-1', ?, ?)`,
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO cloud_trip_backup_records (
        trip_id, source_record_id, remote_id, last_local_updated_at, last_remote_updated_at
      ) VALUES (?, ?, ?, ?, ?)`,
      tripId, 'device-1:trip:local-trip', 'remote-trip-1',
      trip.updated_at, '2026-12-07T10:00:00.000Z',
    );

    await backupDriverSettlementsToCloud(database, supabase, userId);
    await saveDriverSettlement(database, tripId, {
      amountDuePaise: 800000,
      note: 'Corrected agreement note',
    });
    await assert.rejects(
      backupDriverSettlementsToCloud(database, supabase, userId),
      /different details/,
    );

    await database.runAsync('DELETE FROM driver_settlement_payments WHERE id = ?', paymentId);
    await assert.rejects(
      backupDriverSettlementsToCloud(database, supabase, userId),
      /deleted on this device/,
    );
    assert.equal(supabase.tables.driver_settlement_payments.length, 1);
  } finally {
    database.close();
  }
});

test('rejects databases created by a newer app version', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await database.execAsync('PRAGMA user_version = 99;');
    await assert.rejects(
      initializeDatabase(database),
      /newer than this app supports/,
    );
  } finally {
    database.close();
  }
});

test('database constraints reject invalid money and unsupported enum values', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      'trip-1', 'primary-truck', 'primary-driver', 'Panipat', 'Delhi',
      '2026-12-07', 100000, 'in_progress',
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
    );

    await assert.rejects(
      database.runAsync(
        `INSERT INTO trip_collections (
          id, trip_id, amount_paise, collection_type, collected_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        'bad-collection', 'trip-1', -1, 'advance',
        '2026-12-07T09:00:00.000Z', '2026-12-07T09:00:00.000Z',
        '2026-12-07T09:00:00.000Z',
      ),
    );

    await assert.rejects(
      database.runAsync(
        `INSERT INTO trip_collections (
          id, trip_id, amount_paise, collection_type, collected_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        'fractional-collection', 'trip-1', 1.5, 'advance',
        '2026-12-07T09:00:00.000Z', '2026-12-07T09:00:00.000Z',
        '2026-12-07T09:00:00.000Z',
      ),
    );

    await assert.rejects(
      database.runAsync(
        `INSERT INTO trip_expenses (
          id, trip_id, amount_paise, category, incurred_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        'bad-expense', 'trip-1', 100, 'fuel_card',
        '2026-12-07T10:00:00.000Z', '2026-12-07T10:00:00.000Z',
        '2026-12-07T10:00:00.000Z',
      ),
    );
  } finally {
    database.close();
  }
});


test('trip workflow creates, lists, completes, and preserves trip history', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await assert.rejects(
      createTrip(database, {
        origin: 'Panipat',
        destination: 'Mumbai',
        tripDate: '2026-12-07',
        agreedFreightPaise: 4500000,
        notes: '',
      }),
      /Save the truck and assigned driver profile/,
    );

    await seedTruckAndDriver(database);
    const firstTripId = await createTrip(database, {
      origin: ' Panipat ',
      destination: ' Mumbai ',
      tripDate: '2026-12-07',
      agreedFreightPaise: 4500000,
      notes: '  Cotton load  ',
    });
    const secondTripId = await createTrip(database, {
      origin: 'Delhi',
      destination: 'Jaipur',
      tripDate: '2026-12-08',
      agreedFreightPaise: 3000000,
      notes: '',
    });

    let trips = await listTrips(database);
    assert.equal(trips.length, 2);
    assert.equal(trips[0].id, secondTripId);
    assert.equal(trips[0].status, 'in_progress');
    assert.equal(trips[1].origin, 'Panipat');
    assert.equal(trips[1].destination, 'Mumbai');
    assert.equal(trips[1].agreedFreightPaise, 4500000);
    assert.equal(trips[1].notes, 'Cotton load');

    await completeTrip(database, firstTripId);
    trips = await listTrips(database);

    const completed = trips.find((trip) => trip.id === firstTripId);
    assert.equal(completed.status, 'completed');
    assert.ok(completed.completedAt);
    assert.equal(completed.origin, 'Panipat');
    assert.equal(completed.destination, 'Mumbai');
    assert.equal(completed.agreedFreightPaise, 4500000);
    assert.equal(completed.notes, 'Cotton load');
    assert.equal(trips[0].id, secondTripId);

    await assert.rejects(completeTrip(database, firstTripId), /no longer in progress/);
  } finally {
    database.close();
  }
});

test('trip creation rejects invalid route, date, and paise amounts', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);

    const base = {
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-07',
      agreedFreightPaise: 10000,
      notes: '',
    };

    await assert.rejects(createTrip(database, { ...base, origin: '  ' }), /origin/);
    await assert.rejects(createTrip(database, { ...base, destination: '' }), /destination/);
    await assert.rejects(createTrip(database, { ...base, tripDate: '07-12-2026' }), /valid trip date/);
    await assert.rejects(createTrip(database, { ...base, tripDate: '2026-02-31' }), /valid trip date/);
    await assert.rejects(createTrip(database, { ...base, agreedFreightPaise: -1 }), /valid freight amount/);
    await assert.rejects(createTrip(database, { ...base, agreedFreightPaise: 1.5 }), /valid freight amount/);
  } finally {
    database.close();
  }
});


test('freight collections preserve multiple dated records and calculate remaining freight', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat',
      destination: 'Mumbai',
      tripDate: '2026-12-07',
      agreedFreightPaise: 10000000,
      notes: '',
    });

    await createTripCollection(database, tripId, {
      amountPaise: 2500000,
      collectionType: 'advance',
      collectionDate: '2026-12-06',
      note: 'Booking advance',
    });
    await createTripCollection(database, tripId, {
      amountPaise: 3000000,
      collectionType: 'subsequent',
      collectionDate: '2026-12-09',
      note: 'After delivery',
    });

    const collections = await listTripCollections(database);
    const tripCollections = collections.filter((item) => item.tripId === tripId);
    const totalCollected = tripCollections.reduce((sum, item) => sum + item.amountPaise, 0);
    const remainingFreight = Math.max(0, 10000000 - totalCollected);

    assert.equal(tripCollections.length, 2);
    assert.equal(tripCollections[0].collectionType, 'subsequent');
    assert.equal(tripCollections[0].collectionDate, '2026-12-09');
    assert.equal(tripCollections[1].collectionType, 'advance');
    assert.equal(totalCollected, 5500000);
    assert.equal(remainingFreight, 4500000);
    assert.equal(tripCollections[1].note, 'Booking advance');
  } finally {
    database.close();
  }
});

test('freight collection validation rejects invalid amounts, dates, types, and missing trips', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-07',
      agreedFreightPaise: 100000,
      notes: '',
    });
    const valid = {
      amountPaise: 10000,
      collectionType: 'advance',
      collectionDate: '2026-12-07',
      note: '',
    };

    await assert.rejects(createTripCollection(database, tripId, { ...valid, amountPaise: 0 }), /greater than zero/);
    await assert.rejects(createTripCollection(database, tripId, { ...valid, amountPaise: 1.5 }), /greater than zero/);
    await assert.rejects(createTripCollection(database, tripId, { ...valid, collectionDate: '2026-02-31' }), /valid collection date/);
    await assert.rejects(createTripCollection(database, tripId, { ...valid, collectionType: 'cash' }), /Choose advance or subsequent/);
    await assert.rejects(createTripCollection(database, 'missing-trip', valid), /Trip not found/);
  } finally {
    database.close();
  }
});


test('trip expense CRUD preserves trip association, creation time, and update history', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat',
      destination: 'Mumbai',
      tripDate: '2026-12-07',
      agreedFreightPaise: 9000000,
      notes: '',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 125050,
      category: 'diesel',
      expenseDate: '2026-12-07',
      note: 'Fuel station receipt 41',
    });

    const created = (await listTripExpenses(database, tripId))[0];
    assert.equal(created.id, expenseId);
    assert.equal(created.tripId, tripId);
    assert.equal(created.amountPaise, 125050);
    assert.equal(created.category, 'diesel');
    assert.equal(created.note, 'Fuel station receipt 41');
    assert.ok(created.createdAt);

    await updateTripExpense(database, expenseId, {
      amountPaise: 150000,
      category: 'toll',
      expenseDate: '2026-12-08',
      note: 'Updated toll receipt',
    });
    const updated = (await listTripExpenses(database, tripId))[0];
    assert.equal(updated.amountPaise, 150000);
    assert.equal(updated.category, 'toll');
    assert.equal(updated.expenseDate, '2026-12-08');
    assert.equal(updated.note, 'Updated toll receipt');
    assert.equal(updated.createdAt, created.createdAt);
    assert.ok(updated.updatedAt >= created.updatedAt);

    await deleteTripExpense(database, expenseId);
    assert.equal((await listTripExpenses(database, tripId)).length, 0);
    await assert.rejects(updateTripExpense(database, expenseId, {
      amountPaise: 100, category: 'food', expenseDate: '2026-12-09', note: '',
    }), /Expense not found/);
    await assert.rejects(deleteTripExpense(database, expenseId), /Expense not found/);
  } finally {
    database.close();
  }
});

test('trip expenses reject invalid amount, category, date, and missing trip', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-07',
      agreedFreightPaise: 100000,
      notes: '',
    });
    const valid = {
      amountPaise: 10000,
      category: 'diesel',
      expenseDate: '2026-12-07',
      note: '',
    };

    await assert.rejects(createTripExpense(database, tripId, { ...valid, amountPaise: 0 }), /greater than zero/);
    await assert.rejects(createTripExpense(database, tripId, { ...valid, amountPaise: 1.5 }), /greater than zero/);
    await assert.rejects(createTripExpense(database, tripId, { ...valid, category: 'fuel_card' }), /valid expense category/);
    await assert.rejects(createTripExpense(database, tripId, { ...valid, expenseDate: '2026-02-31' }), /valid expense date/);
    await assert.rejects(createTripExpense(database, 'missing-trip', valid), /Trip not found/);
  } finally {
    database.close();
  }
});

test('expense database triggers reject fractional paise on insert and update', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-07',
      agreedFreightPaise: 100000,
      notes: '',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 10000,
      category: 'diesel',
      expenseDate: '2026-12-07',
      note: '',
    });
    await assert.rejects(
      database.runAsync('UPDATE trip_expenses SET amount_paise = ? WHERE id = ?', 1.5, expenseId),
      /positive integer number of paise/,
    );
    await assert.rejects(
      database.runAsync(
        `INSERT INTO trip_expenses (
          id, trip_id, amount_paise, category, incurred_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        'fractional-expense', tripId, 1.5, 'diesel',
        '2026-12-07', '2026-12-07T10:00:00.000Z', '2026-12-07T10:00:00.000Z',
      ),
      /positive integer number of paise/,
    );
  } finally {
    database.close();
  }
});


test('version 2 to 5 migrations preserve existing expense records and install integer guards', async () => {
  const database = new NodeSqliteAdapter();

  try {
    const versionOne = DATABASE_MIGRATIONS.find((migration) => migration.version === 1);
    const versionTwo = DATABASE_MIGRATIONS.find((migration) => migration.version === 2);
    assert.ok(versionOne);
    assert.ok(versionTwo);
    await database.execAsync(versionOne.sql);
    await database.execAsync(versionTwo.sql);
    await database.execAsync('PRAGMA user_version = 2;');
    await seedTruckAndDriver(database);
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      'legacy-trip', 'primary-truck', 'primary-driver', 'Panipat', 'Delhi',
      '2026-12-07', 100000, 'in_progress',
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO trip_expenses (
        id, trip_id, amount_paise, category, incurred_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      'legacy-expense', 'legacy-trip', 25000, 'diesel',
      '2026-12-07', '2026-12-07T09:00:00.000Z', '2026-12-07T09:00:00.000Z',
    );

    await initializeDatabase(database);
    const version = await database.getFirstAsync('PRAGMA user_version');
    const [expense] = await listTripExpenses(database, 'legacy-trip');
    assert.equal(version.user_version, 21);
    assert.equal(expense.id, 'legacy-expense');
    assert.equal(expense.amountPaise, 25000);
    await assert.rejects(
      database.runAsync('UPDATE trip_expenses SET amount_paise = 1.5 WHERE id = ?', 'legacy-expense'),
      /positive integer number of paise/,
    );
  } finally {
    database.close();
  }
});


test('trip financial summary combines recorded collections, expenses, and agreed driver payment', async () => {
  const database = new NodeSqliteAdapter();

  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat',
      destination: 'Mumbai',
      tripDate: '2026-12-07',
      agreedFreightPaise: 1000000,
      notes: '',
    });

    await createTripCollection(database, tripId, {
      amountPaise: 250000,
      collectionType: 'advance',
      collectionDate: '2026-12-07',
      note: 'Advance',
    });
    await createTripExpense(database, tripId, {
      amountPaise: 150000,
      category: 'diesel',
      expenseDate: '2026-12-07',
      note: 'Diesel',
    });
    await createTripExpense(database, tripId, {
      amountPaise: 50000,
      category: 'driver_allowance',
      expenseDate: '2026-12-07',
      note: 'Trip allowance',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 100000,
      note: 'Agreed driver trip payment',
    });
    await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 20000,
      paidDate: '2026-12-07',
      note: 'Part payment',
    });

    const [trip] = await listTrips(database);
    const collections = await listTripCollections(database);
    const expenses = await listTripExpenses(database, tripId);
    const [settlement] = await listDriverSettlements(database);
    const summary = calculateTripFinancials({
      freightAmountPaise: trip.agreedFreightPaise,
      collections: collections
        .filter((item) => item.tripId === tripId)
        .map((item) => ({ amountPaise: item.amountPaise, type: item.collectionType })),
      expenses: expenses.map((item) => ({
        amountPaise: item.amountPaise,
        category: item.category,
      })),
      driverPaymentDuePaise: settlement.amountDuePaise,
    });

    assert.equal(summary.totalCollectedPaise, 250000);
    assert.equal(summary.remainingFreightPaise, 750000);
    assert.equal(summary.totalOperatingExpensesPaise, 200000);
    assert.equal(summary.driverPaymentDuePaise, 100000);
    assert.equal(summary.tripContributionPaise, 700000);
  } finally {
    database.close();
  }
});

test('driver settlement tracks agreed due, partial payments, and outstanding balance separately', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat', destination: 'Delhi', tripDate: '2026-12-07',
      agreedFreightPaise: 1000000, notes: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 800000, note: 'Agreed driver trip payment',
    });
    await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 300000, paidDate: '2026-12-07', note: 'Advance paid',
    });
    await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 200000, paidDate: '2026-12-08', note: 'Balance part payment',
    });

    const [settlement] = await listDriverSettlements(database);
    const payments = await listDriverSettlementPayments(database, settlementId);
    assert.equal(settlement.id, settlementId);
    assert.equal(settlement.amountDuePaise, 800000);
    assert.equal(settlement.totalPaidPaise, 500000);
    assert.equal(settlement.outstandingPaise, 300000);
    assert.equal(payments.length, 2);
    assert.equal(payments[0].amountPaise, 200000);
    assert.equal(payments[1].note, 'Advance paid');

    await saveDriverSettlement(database, tripId, {
      amountDuePaise: 900000, note: 'Agreed amount revised',
    });
    const [updated] = await listDriverSettlements(database);
    assert.equal(updated.id, settlementId);
    assert.equal(updated.amountDuePaise, 900000);
    assert.equal(updated.totalPaidPaise, 500000);
    assert.equal(updated.outstandingPaise, 400000);
  } finally {
    database.close();
  }
});

test('voided settlement history remains stored and a replacement settlement can be created', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat', destination: 'Delhi', tripDate: '2026-12-07',
      agreedFreightPaise: 1000000, notes: '',
    });
    const oldId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 500000, note: 'Original obligation',
    });
    await database.runAsync(
      'UPDATE driver_settlements SET voided_at = ?, void_reason = ? WHERE id = ?',
      '2026-12-08T10:00:00.000Z', 'Corrected obligation', oldId,
    );
    const replacementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 600000, note: 'Corrected obligation',
    });
    assert.notEqual(replacementId, oldId);
    const rows = await database.getAllAsync(
      'SELECT id, voided_at FROM driver_settlements WHERE trip_id = ? ORDER BY created_at, id',
      tripId,
    );
    assert.equal(rows.length, 2);
    assert.ok(rows.find((row) => row.id === oldId).voided_at);
    const active = await listDriverSettlements(database);
    assert.equal(active.length, 1);
    assert.equal(active[0].id, replacementId);
  } finally {
    database.close();
  }
});

test('driver settlement rejects invalid amounts, invalid dates, missing records, and overpayment', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const tripId = await createTrip(database, {
      origin: 'Panipat', destination: 'Delhi', tripDate: '2026-12-07',
      agreedFreightPaise: 1000000, notes: '',
    });
    await assert.rejects(saveDriverSettlement(database, tripId, {
      amountDuePaise: 1.5, note: '',
    }), /valid driver payment due/);
    await assert.rejects(saveDriverSettlement(database, 'missing-trip', {
      amountDuePaise: 100, note: '',
    }), /Trip not found/);

    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 500000, note: '',
    });
    const valid = { amountPaise: 100000, paidDate: '2026-12-07', note: '' };
    await assert.rejects(createDriverSettlementPayment(database, settlementId, {
      ...valid, amountPaise: 0,
    }), /greater than zero/);
    await assert.rejects(createDriverSettlementPayment(database, settlementId, {
      ...valid, paidDate: '2026-02-31',
    }), /valid driver payment date/);
    await assert.rejects(createDriverSettlementPayment(database, 'missing-settlement', valid), /settlement not found/i);
    await createDriverSettlementPayment(database, settlementId, valid);
    await assert.rejects(createDriverSettlementPayment(database, settlementId, {
      ...valid, amountPaise: 400001,
    }), /greater than the outstanding/);
    await assert.rejects(saveDriverSettlement(database, tripId, {
      amountDuePaise: 99999, note: '',
    }), /cannot be below payments already recorded/);
  } finally {
    database.close();
  }
});

test('settlement and driver archive migrations preserve existing records and guards fractional paise and overpayment', async () => {
  const database = new NodeSqliteAdapter();
  try {
    const migrations = DATABASE_MIGRATIONS.filter((migration) => migration.version <= 3);
    for (const migration of migrations) await database.execAsync(migration.sql);
    await database.execAsync('PRAGMA user_version = 3;');
    await seedTruckAndDriver(database);
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      'legacy-settlement-trip', 'primary-truck', 'primary-driver', 'Panipat', 'Delhi',
      '2026-12-07', 100000, 'completed',
      '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO driver_settlements (
        id, trip_id, amount_due_paise, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?)`,
      'legacy-settlement', 'legacy-settlement-trip', 50000,
      '2026-12-07T09:00:00.000Z', '2026-12-07T09:00:00.000Z',
    );
    await database.runAsync(
      `INSERT INTO driver_settlement_payments (
        id, settlement_id, amount_paise, paid_at, created_at
      ) VALUES (?, ?, ?, ?, ?)`,
      'legacy-payment', 'legacy-settlement', 20000,
      '2026-12-07', '2026-12-07T10:00:00.000Z',
    );
    await initializeDatabase(database);
    const version = await database.getFirstAsync('PRAGMA user_version');
    const [settlement] = await listDriverSettlements(database);
    assert.equal(version.user_version, 21);
    assert.equal(settlement.totalPaidPaise, 20000);
    await assert.rejects(
      database.runAsync('UPDATE driver_settlement_payments SET amount_paise = 1.5 WHERE id = ?', 'legacy-payment'),
      /positive integer paise/,
    );
    await assert.rejects(
      database.runAsync('INSERT INTO driver_settlement_payments (id, settlement_id, amount_paise, paid_at, created_at) VALUES (?, ?, ?, ?, ?)',
        'overpay', 'legacy-settlement', 30001, '2026-12-08', '2026-12-08T10:00:00.000Z'),
      /cannot exceed amount due/,
    );
  } finally {
    database.close();
  }
});

test('dashboard summary aggregates recorded figures, clamps freight outstanding per trip, and lists latest activity', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);

    const firstTripId = await createTrip(database, {
      origin: 'Panipat', destination: 'Mumbai', tripDate: '2026-12-05',
      agreedFreightPaise: 1000000, notes: '',
    });
    const secondTripId = await createTrip(database, {
      origin: 'Delhi', destination: 'Jaipur', tripDate: '2026-12-07',
      agreedFreightPaise: 500000, notes: '',
    });

    await createTripCollection(database, firstTripId, {
      amountPaise: 1200000, collectionType: 'advance',
      collectionDate: '2026-12-06', note: 'Over-collected entry to test zero floor',
    });
    await createTripCollection(database, secondTripId, {
      amountPaise: 200000, collectionType: 'advance',
      collectionDate: '2026-12-07', note: 'Advance',
    });
    await createTripExpense(database, firstTripId, {
      amountPaise: 300000, category: 'diesel',
      expenseDate: '2026-12-06', note: 'Fuel',
    });
    const settlementId = await saveDriverSettlement(database, secondTripId, {
      amountDuePaise: 100000, note: '',
    });
    await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 25000, paidDate: '2026-12-07', note: 'Part payment',
    });

    const summary = await getDashboardSummary(database);
    assert.equal(summary.profile?.registrationNumber, 'HR 00 AB 1234');
    assert.equal(summary.profile?.driverName, 'Test Driver');
    assert.equal(summary.tripCount, 2);
    assert.equal(summary.freightRecordedPaise, 1500000);
    assert.equal(summary.expensesRecordedPaise, 300000);
    assert.equal(summary.outstandingFreightPaise, 300000);
    assert.equal(summary.currentTrip?.id, secondTripId);
    assert.equal(summary.currentTrip?.collectedFreightPaise, 200000);
    assert.equal(summary.currentTrip?.outstandingFreightPaise, 300000);
    const paymentActivity = summary.recentActivity.find((item) => item.type === 'driver_payment');
    assert.equal(paymentActivity?.amountPaise, 25000);
    assert.ok(summary.recentActivity.length <= 8);
    assert.ok(summary.recentActivity.some((item) => item.type === 'freight_collection'));
    assert.ok(summary.recentActivity.some((item) => item.type === 'trip_expense'));

    await completeTrip(database, secondTripId);
    const afterCompletion = await getDashboardSummary(database);
    assert.equal(afterCompletion.currentTrip?.id, firstTripId);
    assert.equal(afterCompletion.tripCount, 2);
  } finally {
    database.close();
  }
});

test('dashboard keeps financial totals separated by trip currency', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const inrTrip = await createTrip(database, {
      origin: 'Panipat', destination: 'Delhi', tripDate: '2026-12-08',
      agreedFreightPaise: 100000, currencyCode: 'INR', notes: '',
    });
    const usdTrip = await createTrip(database, {
      origin: 'Dubai', destination: 'Abu Dhabi', tripDate: '2026-12-09',
      agreedFreightPaise: 200000, currencyCode: 'USD', notes: '',
    });
    await createTripCollection(database, inrTrip, {
      amountPaise: 30000, collectionType: 'advance', collectionDate: '2026-12-08', note: '',
    });
    await createTripCollection(database, usdTrip, {
      amountPaise: 50000, collectionType: 'advance', collectionDate: '2026-12-09', note: '',
    });
    await createTripExpense(database, inrTrip, {
      amountPaise: 10000, category: 'diesel', expenseDate: '2026-12-08', note: '',
    });
    await createTripExpense(database, usdTrip, {
      amountPaise: 25000, category: 'toll', expenseDate: '2026-12-09', note: '',
    });

    const summary = await getDashboardSummary(database);
    assert.deepEqual(summary.currencyTotals.map((item) => ({ ...item })), [
      { currencyCode: 'INR', freightRecordedMinorUnits: 100000, expensesRecordedMinorUnits: 10000, outstandingFreightMinorUnits: 70000 },
      { currencyCode: 'USD', freightRecordedMinorUnits: 200000, expensesRecordedMinorUnits: 25000, outstandingFreightMinorUnits: 150000 },
    ]);
    assert.equal(summary.freightRecordedPaise, 100000, 'legacy summary fields are INR-only');
    assert.equal(summary.expensesRecordedPaise, 10000, 'legacy summary fields are INR-only');
    assert.equal(summary.outstandingFreightPaise, 70000, 'legacy summary fields are INR-only');
  } finally {
    database.close();
  }
});

test('dashboard returns zero totals and empty activity when no trips exist', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    const summary = await getDashboardSummary(database);
    assert.equal(summary.profile, null);
    assert.equal(summary.tripCount, 0);
    assert.equal(summary.freightRecordedPaise, 0);
    assert.equal(summary.expensesRecordedPaise, 0);
    assert.equal(summary.outstandingFreightPaise, 0);
    assert.equal(summary.currentTrip, null);
    assert.deepEqual(summary.recentActivity, []);
  } finally {
    database.close();
  }
});


async function createCompleteRestoreFixture() {
  const source = new NodeSqliteAdapter();
  await initializeDatabase(source);
  await seedTruckAndDriver(source);
  await source.runAsync(
    'INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id) VALUES (1, ?, ?, ?)',
    'owner-1', 'workspace-1', 'source-device-restore',
  );
  const profile = await getTruckDriverProfile(source);
  const tripId = await createTrip(source, {
    driverId: profile.driverId,
    origin: 'Panipat',
    destination: 'Mumbai',
    tripDate: '2026-12-10',
    agreedFreightPaise: 12500000,
    currencyCode: 'USD',
    notes: 'Atomic restore fixture',
  });
  await createTripCollection(source, tripId, {
    amountPaise: 2500000,
    collectionType: 'advance',
    collectionDate: '2026-12-10',
    note: 'Advance',
  });
  await createTripExpense(source, tripId, {
    amountPaise: 500000,
    category: 'diesel',
    expenseDate: '2026-12-10',
    note: 'Diesel',
  });
  const settlementId = await saveDriverSettlement(source, tripId, {
    amountDuePaise: 1500000,
    note: 'Driver due',
  });
  await createDriverSettlementPayment(source, settlementId, {
    amountPaise: 300000,
    paidDate: '2026-12-10',
    note: 'Part payment',
  });
  return { source, payload: await exportLocalBusinessData(source), tripId };
}

test('local export and restore preserve trip-group deletion tombstones', async () => {
  const { source, tripId } = await createCompleteRestoreFixture();
  const target = new NodeSqliteAdapter();
  try {
    await softDeleteTrip(source, tripId);
    const exported = await exportLocalBusinessData(source);
    assert.equal(exported.databaseSchemaVersion, 21);
    assert.doesNotThrow(() => validateTruckDeskLocalExport(exported));
    assert.ok(exported.data.trips[0].deleted_at);
    assert.ok(exported.data.tripCollections[0].deleted_at);
    assert.ok(exported.data.tripExpenses[0].deleted_at);
    assert.ok(exported.data.driverSettlements[0].deleted_at);
    assert.ok(exported.data.driverSettlementPayments[0].deleted_at);

    await initializeDatabase(target);
    await restoreLocalBusinessData(target, exported);
    for (const table of [
      'trips', 'trip_collections', 'trip_expenses',
      'driver_settlements', 'driver_settlement_payments',
    ]) {
      const row = await target.getFirstAsync(`SELECT deleted_at FROM ${table} LIMIT 1`);
      assert.ok(row?.deleted_at, `Expected deleted_at to survive restore for ${table}`);
    }
    const deletedItems = await listDeletedItems(target);
    assert.equal(deletedItems.length, 1);
    assert.equal(deletedItems[0].type, 'trip');
    assert.equal(deletedItems[0].linkedCount, 4);
  } finally {
    source.close();
    target.close();
  }
});

test('atomic restore preserves operational records and pauses cloud backup in the same commit', async () => {
  const { source, payload, tripId } = await createCompleteRestoreFixture();
  payload.data.trucks[0].is_active = 0;
  const target = new NodeSqliteAdapter();
  try {
    await initializeDatabase(target);
    const targetBeforeRestore = await getLocalRestoreTargetStatus(target);
    assert.deepEqual(targetBeforeRestore, { canRestore: true, reason: null });
    const preview = inspectLocalBusinessExport(payload);
    assert.equal(preview.databaseSchemaVersion, 21);
    assert.equal(preview.counts.trips, 1);
    assert.deepEqual(preview.totalsByCurrency, [{
      currencyCode: 'USD',
      agreedFreightMinorUnits: 12500000,
      collectionsMinorUnits: 2500000,
      expensesMinorUnits: 500000,
      driverDueMinorUnits: 1500000,
      driverPaymentsMinorUnits: 300000,
    }]);

    const result = await restoreLocalBusinessData(target, payload);
    const queuedRestoreEvents = await target.getFirstAsync('SELECT COUNT(*) AS count FROM sync_outbox');
    assert.equal(queuedRestoreEvents.count, 0);
    const targetAfterRestore = await getLocalRestoreTargetStatus(target);
    assert.equal(targetAfterRestore.canRestore, false);
    assert.match(targetAfterRestore.reason, /only when all local business tables are empty/);

    assert.deepEqual(result.counts, {
      trucks: 1,
      drivers: 1,
      truck_driver_assignments: 1,
      trips: 1,
      trip_collections: 1,
      trip_expenses: 1,
      driver_settlements: 1,
      driver_settlement_payments: 1,
    });
    assert.deepEqual(result.totalsByCurrency, [{
      currencyCode: 'USD',
      agreedFreightMinorUnits: 12500000,
      collectionsMinorUnits: 2500000,
      expensesMinorUnits: 500000,
      driverDueMinorUnits: 1500000,
      driverPaymentsMinorUnits: 300000,
    }]);
    assert.equal(result.cloudBackupPaused, true);
    assert.equal(result.cloudReconciliationAvailable, true);

    const restoredTruck = await target.getFirstAsync("SELECT is_active FROM trucks WHERE id = 'primary-truck'");
    assert.equal(restoredTruck.is_active, 0);
    assert.equal(await getTruckDriverProfile(target), null);

    const restoredTrip = await target.getFirstAsync(
      'SELECT id, origin, destination, agreed_freight_paise, currency_code FROM trips WHERE id = ?',
      tripId,
    );
    assert.equal(restoredTrip.id, tripId);
    assert.equal(restoredTrip.origin, 'Panipat');
    assert.equal(restoredTrip.agreed_freight_paise, 12500000);
    assert.equal(restoredTrip.currency_code, 'USD');

    const safety = await target.getFirstAsync(
      'SELECT restore_requires_cloud_reconciliation, restore_source_device_id FROM app_safety_state WHERE id = 1',
    );
    assert.equal(safety.restore_requires_cloud_reconciliation, 1);
    assert.equal(safety.restore_source_device_id, 'source-device-restore');
    assert.deepEqual(await getCloudReconciliationStatus(target), { required: true, available: true });

    await assert.rejects(
      restoreLocalBusinessData(target, payload),
      /only when all local business tables are empty/,
    );
  } finally {
    source.close();
    target.close();
  }
});

test('legacy schema-v11 exports restore locally but cannot auto-reconcile without device provenance', async () => {
  const { source, payload } = await createCompleteRestoreFixture();
  const legacy = structuredClone(payload);
  legacy.formatVersion = 1;
  legacy.databaseSchemaVersion = 11;
  legacy.moneyUnit = 'INR paise';
  delete legacy.sourceDeviceId;
  for (const row of legacy.data.trips) { delete row.currency_code; delete row.status_override; delete row.deleted_at; }
  for (const row of legacy.data.trucks) delete row.is_active;
  for (const key of ['tripCollections', 'tripExpenses', 'driverSettlements', 'driverSettlementPayments']) {
    for (const row of legacy.data[key]) {
      delete row.voided_at;
      delete row.void_reason;
      delete row.deleted_at;
    }
  }
  const target = new NodeSqliteAdapter();
  try {
    await initializeDatabase(target);
    const result = await restoreLocalBusinessData(target, legacy);
    assert.equal(result.cloudBackupPaused, true);
    assert.equal(result.cloudReconciliationAvailable, false);
    const safety = await target.getFirstAsync(
      'SELECT restore_requires_cloud_reconciliation, restore_source_device_id FROM app_safety_state WHERE id = 1',
    );
    assert.equal(safety.restore_requires_cloud_reconciliation, 1);
    assert.equal(safety.restore_source_device_id, null);
    assert.deepEqual(await getCloudReconciliationStatus(target), { required: true, available: false });
    const legacyTrip = await target.getFirstAsync('SELECT currency_code FROM trips WHERE id = ?', legacy.data.trips[0].id);
    assert.equal(legacyTrip.currency_code, 'INR', 'legacy exports without a currency default to INR');
    await assert.rejects(assertCloudBackupAllowed(target), /Cloud backup is paused/);
  } finally {
    source.close();
    target.close();
  }
});

test('atomic restore rolls back every table and the safety marker after an injected insert failure', async () => {
  const { source, payload } = await createCompleteRestoreFixture();
  const target = new NodeSqliteAdapter();
  try {
    await initializeDatabase(target);
    const failingDatabase = {
      withExclusiveTransactionAsync: (callback) => target.withExclusiveTransactionAsync((transaction) =>
        callback({
          getFirstAsync: transaction.getFirstAsync.bind(transaction),
          getAllAsync: transaction.getAllAsync.bind(transaction),
          runAsync: async (sql, ...params) => {
            if (sql.startsWith('INSERT INTO trip_expenses')) {
              throw new Error('injected restore write failure');
            }
            return transaction.runAsync(sql, ...params);
          },
        }),
      ),
    };

    await assert.rejects(
      restoreLocalBusinessData(failingDatabase, payload),
      /injected restore write failure/,
    );

    for (const table of [
      'trucks', 'drivers', 'truck_driver_assignments', 'trips',
      'trip_collections', 'trip_expenses', 'driver_settlements',
      'driver_settlement_payments',
    ]) {
      const row = await target.getFirstAsync(`SELECT COUNT(*) AS count FROM ${table}`);
      assert.equal(row.count, 0, `${table} should be empty after rollback`);
    }
    const safety = await target.getFirstAsync(
      'SELECT restore_requires_cloud_reconciliation FROM app_safety_state WHERE id = 1',
    );
    assert.equal(safety.restore_requires_cloud_reconciliation, 0);
  } finally {
    source.close();
    target.close();
  }
});

test('restore refuses a non-empty target and pre-existing cloud checkpoint state without mutation', async () => {
  const { source, payload } = await createCompleteRestoreFixture();
  const target = new NodeSqliteAdapter();
  try {
    await initializeDatabase(target);
    await seedTruckAndDriver(target);
    await assert.rejects(
      restoreLocalBusinessData(target, payload),
      /only when all local business tables are empty/,
    );
    const truckCount = await target.getFirstAsync('SELECT COUNT(*) AS count FROM trucks');
    assert.equal(truckCount.count, 1);

    const cleanTarget = new NodeSqliteAdapter();
    try {
      await initializeDatabase(cleanTarget);
      await cleanTarget.runAsync(
        'INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id) VALUES (1, ?, ?, ?)',
        'owner', 'workspace', 'device',
      );
      await assert.rejects(
        restoreLocalBusinessData(cleanTarget, payload),
        /cloud backup checkpoints/,
      );
      const tripCount = await cleanTarget.getFirstAsync('SELECT COUNT(*) AS count FROM trips');
      assert.equal(tripCount.count, 0);
    } finally {
      cleanTarget.close();
    }
  } finally {
    source.close();
    target.close();
  }
});


test('registration normalization removes all whitespace and hyphens consistently', () => {
  assert.equal(normalizeRegistration('hr 55-ab 1234'), 'HR55AB1234');
  assert.equal(normalizeRegistration(' HR-55  AB-1234 '), 'HR55AB1234');
  assert.equal(normalizeRegistration('HR\t55-AB 1234'), 'HR55AB1234');
});

test('cloud vehicle archive and restore state is mirrored locally and included in the sync outbox', async () => {
  const database = new NodeSqliteAdapter();
  const workspaceId = 'workspace-archive-test';
  const base = {
    workspace_id: workspaceId,
    id: 'remote-vehicle-1',
    registration_number_normalized: 'HR55AB1234',
    registration_number_display: 'HR 55 AB 1234',
    nickname: 'Main truck',
    notes: null,
    created_at: '2026-12-11T08:00:00.000Z',
    updated_at: '2026-12-11T08:00:00.000Z',
    archived_at: '2026-12-11T09:00:00.000Z',
  };

  try {
    await initializeDatabase(database);
    await database.runAsync(
      `INSERT INTO trucks (id, registration_number, created_at, updated_at)
       VALUES ('primary-truck', ?, ?, ?)`,
      'HR\t55-AB 1234', '2026-12-11T07:00:00.000Z', '2026-12-11T07:00:00.000Z',
    );
    await database.runAsync('UPDATE sync_runtime_state SET suppress_outbox = 1 WHERE id = 1');
    await applyCloudChange(database, workspaceId, {
      workspace_id: workspaceId,
      revision: '1',
      table_name: 'vehicles',
      record_id: base.id,
      operation: 'INSERT',
      payload_json: JSON.stringify(base),
    });
    let truck = await database.getFirstAsync(
      "SELECT id, registration_number, is_active FROM trucks WHERE id = 'primary-truck'",
    );
    assert.equal(truck.id, 'primary-truck');
    assert.equal(truck.registration_number, 'HR 55 AB 1234');
    assert.equal(truck.is_active, 0);
    assert.equal(await getTruckDriverProfile(database), null);

    const restored = { ...base, archived_at: null, updated_at: '2026-12-11T10:00:00.000Z' };
    await applyCloudChange(database, workspaceId, {
      workspace_id: workspaceId,
      revision: '2',
      table_name: 'vehicles',
      record_id: base.id,
      operation: 'UPDATE',
      payload_json: JSON.stringify(restored),
    });
    truck = await database.getFirstAsync(
      "SELECT id, registration_number, is_active FROM trucks WHERE id = 'primary-truck'",
    );
    assert.equal(truck.is_active, 1);
    assert.ok(await getTruckDriverProfile(database));

    await database.runAsync('UPDATE sync_runtime_state SET suppress_outbox = 0 WHERE id = 1');
    await database.runAsync(
      "UPDATE trucks SET is_active = 0, updated_at = ? WHERE id = 'primary-truck'",
      '2026-12-11T11:00:00.000Z',
    );
    const event = await database.getFirstAsync(
      "SELECT payload_json FROM sync_outbox WHERE entity_type = 'truck' ORDER BY sequence DESC LIMIT 1",
    );
    assert.equal(JSON.parse(event.payload_json).is_active, 0);

    await database.runAsync('UPDATE sync_runtime_state SET suppress_outbox = 1 WHERE id = 1');
    const deleted = { ...restored, updated_at: '2026-12-11T12:00:00.000Z' };
    await applyCloudChange(database, workspaceId, {
      workspace_id: workspaceId,
      revision: '3',
      table_name: 'vehicles',
      record_id: base.id,
      operation: 'DELETE',
      payload_json: JSON.stringify(deleted),
    });
    truck = await database.getFirstAsync(
      "SELECT is_active, updated_at FROM trucks WHERE id = 'primary-truck'",
    );
    assert.equal(truck.is_active, 0);
    assert.equal(truck.updated_at, deleted.updated_at);
  } finally {
    database.close();
  }
});


test('recoverable trip deletion restores linked financial records as a group', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await saveTruckDriverProfile(database, { registrationNumber: 'HR01AB1234', nickname: '', truckNotes: '', driverName: 'Test Driver', driverPhone: '', driverNotes: '' });
    const tripId = await createTrip(database, { origin: 'Delhi', destination: 'Jaipur', tripDate: '2026-12-16', agreedFreightPaise: 100000, currencyCode: 'INR', notes: '' });
    const collectionId = await createTripCollection(database, tripId, { amountPaise: 25000, collectionType: 'advance', collectionDate: '2026-12-16', note: '' });
    const expenseId = await createTripExpense(database, tripId, { amountPaise: 5000, category: 'diesel', expenseDate: '2026-12-16', note: '' });
    const settlementId = await saveDriverSettlement(database, tripId, { amountDuePaise: 20000, note: '' });
    const paymentId = await createDriverSettlementPayment(database, settlementId, { amountPaise: 5000, paidDate: '2026-12-16', note: '' });
    await softDeleteTrip(database, tripId);
    assert.equal((await listTrips(database)).some((r) => r.id === tripId), false);
    assert.equal((await listTripCollections(database)).some((r) => r.id === collectionId), false);
    assert.equal((await listTripExpenses(database)).some((r) => r.id === expenseId), false);
    assert.equal((await listDriverSettlements(database)).some((r) => r.id === settlementId), false);
    assert.equal((await listDriverSettlementPayments(database)).some((r) => r.id === paymentId), false);
    const deleted = await listDeletedItems(database);
    assert.equal(deleted.length, 1);
    assert.equal(deleted[0].type, 'trip');
    assert.equal(deleted[0].linkedCount, 4);
    await restoreDeletedItem(database, 'trip', tripId);
    assert.equal((await listTrips(database)).some((r) => r.id === tripId), true);
    assert.equal((await listTripCollections(database)).some((r) => r.id === collectionId), true);
    assert.equal((await listTripExpenses(database)).some((r) => r.id === expenseId), true);
    assert.equal((await listDriverSettlements(database)).some((r) => r.id === settlementId), true);
    assert.equal((await listDriverSettlementPayments(database)).some((r) => r.id === paymentId), true);
    assert.equal((await listDeletedItems(database)).length, 0);
  } finally { database.close(); }
});


test('restoring a trip does not restore children deleted independently before the trip', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    const tripId = await createTrip(database, {
      driverId: profile.driverId, origin: 'Panipat', destination: 'Delhi',
      tripDate: '2026-12-16', agreedFreightPaise: 900000, notes: 'Independent child deletion test',
    });
    const collectionId = await createTripCollection(database, tripId, {
      amountPaise: 100000, collectionType: 'advance', collectionDate: '2026-12-16', note: '',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 20000, category: 'diesel', expenseDate: '2026-12-16', note: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, { amountDuePaise: 300000, note: '' });
    const paymentId = await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 50000, paidDate: '2026-12-16', note: '',
    });

    await softDeleteTripCollection(database, collectionId);
    await softDeleteDriverSettlementPayment(database, paymentId);
    await softDeleteTrip(database, tripId);
    await restoreDeletedItem(database, 'trip', tripId);

    assert.equal((await listTripCollections(database)).some((row) => row.id === collectionId), false);
    assert.equal((await listTripExpenses(database)).some((row) => row.id === expenseId), true);
    assert.equal((await listDriverSettlements(database)).some((row) => row.id === settlementId), true);
    assert.equal((await listDriverSettlementPayments(database)).some((row) => row.id === paymentId), false);

    const deleted = await listDeletedItems(database);
    assert.deepEqual(new Set(deleted.map((row) => row.id)), new Set([collectionId, paymentId]));
  } finally {
    database.close();
  }
});

test('deleting a settlement keeps its recorded payment history recoverable', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await saveTruckDriverProfile(database, { registrationNumber: 'HR02CD5678', nickname: '', truckNotes: '', driverName: 'Test Driver', driverPhone: '', driverNotes: '' });
    const tripId = await createTrip(database, { origin: 'Panipat', destination: 'Delhi', tripDate: '2026-12-16', agreedFreightPaise: 90000, currencyCode: 'INR', notes: '' });
    const settlementId = await saveDriverSettlement(database, tripId, { amountDuePaise: 30000, note: '' });
    const paymentId = await createDriverSettlementPayment(database, settlementId, { amountPaise: 10000, paidDate: '2026-12-16', note: 'Cash' });
    await softDeleteDriverSettlement(database, settlementId);
    assert.equal((await listDriverSettlements(database)).length, 0);
    assert.equal((await listDriverSettlementPayments(database)).length, 0);
    const deleted = await listDeletedItems(database);
    assert.equal(deleted.length, 1);
    assert.equal(deleted[0].type, 'settlement');
    assert.equal(deleted[0].linkedCount, 1);
    await restoreDeletedItem(database, 'settlement', settlementId);
    assert.equal((await listDriverSettlements(database)).length, 1);
    assert.equal((await listDriverSettlementPayments(database)).some((r) => r.id === paymentId), true);
  } finally { database.close(); }
});


test('automatic sync applies cloud deletion and restoration timestamps to local trip groups', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    const tripId = await createTrip(database, {
      driverId: profile.driverId, origin: 'Panipat', destination: 'Delhi',
      tripDate: '2026-12-16', agreedFreightPaise: 1000000, notes: 'Incoming deletion test',
    });
    const collectionId = await createTripCollection(database, tripId, {
      amountPaise: 250000, collectionType: 'advance', collectionDate: '2026-12-16', note: '',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 50000, category: 'diesel', expenseDate: '2026-12-16', note: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, { amountDuePaise: 200000, note: '' });
    const paymentId = await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 50000, paidDate: '2026-12-16', note: '',
    });
    const supabase = new FakeSupabase('owner-1', 'workspace-1');
    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');

    const rows = [
      ['trips', 'trip', tripId],
      ['trip_collections', 'collection', collectionId],
      ['expenses', 'expense', expenseId],
      ['driver_settlements', 'settlement', settlementId],
      ['driver_settlement_payments', 'payment', paymentId],
    ];
    const deletedAt = '2026-12-17T08:00:00.000Z';
    for (const [table, entity, localId] of rows) {
      const mapping = await database.getFirstAsync(
        'SELECT remote_id FROM sync_record_mappings WHERE workspace_id = ? AND entity_type = ? AND local_id = ?',
        'workspace-1', entity, localId,
      );
      assert.ok(mapping, `Expected mapping for ${entity}`);
      const remote = supabase.tables[table].find((row) => row.id === mapping.remote_id);
      assert.ok(remote, `Expected cloud row for ${entity}`);
      remote.deleted_at = deletedAt;
      remote.sync_version = Number(remote.sync_version ?? 1) + 1;
      if (table !== 'driver_settlement_payments') remote.updated_at = deletedAt;
      await applyCloudChange(database, 'workspace-1', {
        workspace_id: 'workspace-1',
        revision: '1',
        table_name: table,
        record_id: remote.id,
        operation: 'UPDATE',
        payload_json: JSON.stringify(remote),
      });
    }

    for (const [table, _entity, localId] of rows) {
      const localTable = table === 'expenses' ? 'trip_expenses' : table;
      const row = await database.getFirstAsync(`SELECT deleted_at FROM ${localTable} WHERE id = ?`, localId);
      assert.equal(row.deleted_at, deletedAt, `Expected cloud deletion to apply to ${table}`);
    }

    const restoredAt = null;
    for (const [table, entity, localId] of rows) {
      const mapping = await database.getFirstAsync(
        'SELECT remote_id FROM sync_record_mappings WHERE workspace_id = ? AND entity_type = ? AND local_id = ?',
        'workspace-1', entity, localId,
      );
      const remote = supabase.tables[table].find((row) => row.id === mapping.remote_id);
      remote.deleted_at = restoredAt;
      remote.sync_version = Number(remote.sync_version ?? 1) + 1;
      if (table !== 'driver_settlement_payments') remote.updated_at = '2026-12-17T09:00:00.000Z';
      await applyCloudChange(database, 'workspace-1', {
        workspace_id: 'workspace-1',
        revision: '2',
        table_name: table,
        record_id: remote.id,
        operation: 'UPDATE',
        payload_json: JSON.stringify(remote),
      });
    }

    for (const [table, _entity, localId] of rows) {
      const localTable = table === 'expenses' ? 'trip_expenses' : table;
      const row = await database.getFirstAsync(`SELECT deleted_at FROM ${localTable} WHERE id = ?`, localId);
      assert.equal(row.deleted_at, null, `Expected cloud restoration to apply to ${table}`);
    }
  } finally {
    database.close();
  }
});

test('automatic sync leaves a newer local mutation pending when an older snapshot is uploading', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-16',
      agreedFreightPaise: 500000,
      notes: 'Initial trip',
    });
    const supabase = new FakeSupabase('owner-1', 'workspace-1');
    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');

    await database.runAsync('UPDATE trips SET notes = ? WHERE id = ?', 'Earlier edit snapshot', tripId);
    supabase.beforeUpdate = async (table) => {
      if (table === 'trips') {
        await softDeleteTrip(database, tripId);
      }
    };

    const firstSync = await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');
    const remoteTrip = supabase.tables.trips[0];
    assert.equal(remoteTrip.deleted_at ?? null, null,
      'the first upload should contain only the row snapshot captured before the later delete');
    const localTripAfterFirstSync = await database.getFirstAsync('SELECT deleted_at FROM trips WHERE id = ?', tripId);
    assert.ok(localTripAfterFirstSync.deleted_at,
      'the cloud echo must not overwrite the newer local deletion');
    assert.ok(firstSync.pendingUploads > 0,
      'the later delete event must remain pending instead of being acknowledged with the older snapshot');

    const secondSync = await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');
    assert.ok(remoteTrip.deleted_at, 'the later sync should upload the retained deletion');
    assert.equal(secondSync.pendingUploads, 0);
  } finally {
    database.close();
  }
});


test('trip-group soft deletion rolls back every row and outbox event after an injected failure', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-16',
      agreedFreightPaise: 1000000,
      notes: 'Delete rollback test',
    });
    const collectionId = await createTripCollection(database, tripId, {
      amountPaise: 250000, collectionType: 'advance', collectionDate: '2026-12-16', note: '',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 50000, category: 'diesel', expenseDate: '2026-12-16', note: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 200000, note: '',
    });
    const paymentId = await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 50000, paidDate: '2026-12-16', note: '',
    });
    const beforeOutbox = await database.getFirstAsync('SELECT COUNT(*) AS count FROM sync_outbox');
    const originalRunAsync = database.runAsync.bind(database);
    database.runAsync = async (sql, ...params) => {
      if (sql.includes('UPDATE trip_expenses SET deleted_at = ?, updated_at = ?')) {
        throw new Error('Injected trip deletion failure');
      }
      return originalRunAsync(sql, ...params);
    };

    await assert.rejects(softDeleteTrip(database, tripId), /Injected trip deletion failure/);
    database.runAsync = originalRunAsync;

    for (const [table, id] of [
      ['trips', tripId],
      ['trip_collections', collectionId],
      ['trip_expenses', expenseId],
      ['driver_settlements', settlementId],
      ['driver_settlement_payments', paymentId],
    ]) {
      const row = await database.getFirstAsync(`SELECT deleted_at FROM ${table} WHERE id = ?`, id);
      assert.equal(row.deleted_at, null, `Expected ${table} deletion to roll back`);
    }
    const afterOutbox = await database.getFirstAsync('SELECT COUNT(*) AS count FROM sync_outbox');
    assert.equal(afterOutbox.count, beforeOutbox.count, 'Outbox writes from the failed transaction must roll back too');
  } finally {
    database.close();
  }
});

test('trip-group restore rolls back every row and outbox event after an injected failure', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-16',
      agreedFreightPaise: 1000000,
      notes: 'Restore rollback test',
    });
    const collectionId = await createTripCollection(database, tripId, {
      amountPaise: 250000, collectionType: 'advance', collectionDate: '2026-12-16', note: '',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 50000, category: 'diesel', expenseDate: '2026-12-16', note: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 200000, note: '',
    });
    const paymentId = await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 50000, paidDate: '2026-12-16', note: '',
    });
    await softDeleteTrip(database, tripId);
    const beforeOutbox = await database.getFirstAsync('SELECT COUNT(*) AS count FROM sync_outbox');
    const originalRunAsync = database.runAsync.bind(database);
    database.runAsync = async (sql, ...params) => {
      if (sql.includes('UPDATE trip_expenses SET deleted_at = NULL')) {
        throw new Error('Injected trip restore failure');
      }
      return originalRunAsync(sql, ...params);
    };

    await assert.rejects(restoreDeletedItem(database, 'trip', tripId), /Injected trip restore failure/);
    database.runAsync = originalRunAsync;

    for (const [table, id] of [
      ['trips', tripId],
      ['trip_collections', collectionId],
      ['trip_expenses', expenseId],
      ['driver_settlements', settlementId],
      ['driver_settlement_payments', paymentId],
    ]) {
      const row = await database.getFirstAsync(`SELECT deleted_at FROM ${table} WHERE id = ?`, id);
      assert.ok(row.deleted_at, `Expected ${table} restoration to roll back`);
    }
    const afterOutbox = await database.getFirstAsync('SELECT COUNT(*) AS count FROM sync_outbox');
    assert.equal(afterOutbox.count, beforeOutbox.count, 'Outbox writes from the failed transaction must roll back too');
  } finally {
    database.close();
  }
});

test('automatic sync uploads and restores recoverable deletion state for a complete trip group', async () => {
  const database = new NodeSqliteAdapter();
  try {
    await initializeDatabase(database);
    await seedTruckAndDriver(database);
    const profile = await getTruckDriverProfile(database);
    const tripId = await createTrip(database, {
      driverId: profile.driverId,
      origin: 'Panipat',
      destination: 'Delhi',
      tripDate: '2026-12-16',
      agreedFreightPaise: 1000000,
      notes: 'Recoverable deletion sync test',
    });
    const collectionId = await createTripCollection(database, tripId, {
      amountPaise: 250000, collectionType: 'advance', collectionDate: '2026-12-16', note: '',
    });
    const expenseId = await createTripExpense(database, tripId, {
      amountPaise: 50000, category: 'diesel', expenseDate: '2026-12-16', note: '',
    });
    const settlementId = await saveDriverSettlement(database, tripId, {
      amountDuePaise: 200000, note: '',
    });
    const paymentId = await createDriverSettlementPayment(database, settlementId, {
      amountPaise: 50000, paidDate: '2026-12-16', note: '',
    });
    const supabase = new FakeSupabase('owner-1', 'workspace-1');

    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');
    assert.equal(supabase.tables.trips.length, 1);
    assert.equal(supabase.tables.trip_collections.length, 1);
    assert.equal(supabase.tables.expenses.length, 1);
    assert.equal(supabase.tables.driver_settlements.length, 1);
    assert.equal(supabase.tables.driver_settlement_payments.length, 1);

    await softDeleteTrip(database, tripId);
    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');

    for (const [table, id] of [
      ['trips', tripId],
      ['trip_collections', collectionId],
      ['expenses', expenseId],
      ['driver_settlements', settlementId],
      ['driver_settlement_payments', paymentId],
    ]) {
      const remote = supabase.tables[table].find((row) => row.id ===
        (table === 'trips' ? supabase.tables.trips[0].id :
          table === 'trip_collections' ? supabase.tables.trip_collections[0].id :
          table === 'expenses' ? supabase.tables.expenses[0].id :
          table === 'driver_settlements' ? supabase.tables.driver_settlements[0].id :
          supabase.tables.driver_settlement_payments[0].id));
      assert.ok(remote, `Expected cloud row for ${table} (${id})`);
      assert.ok(remote.deleted_at, `Expected ${table} deletion timestamp to sync`);
    }

    await restoreDeletedItem(database, 'trip', tripId);
    await runAutomaticWorkspaceSync(database, supabase, 'owner-1', 'workspace-1');

    for (const table of [
      'trips', 'trip_collections', 'expenses', 'driver_settlements', 'driver_settlement_payments',
    ]) {
      assert.equal(supabase.tables[table][0].deleted_at ?? null, null,
        `Expected ${table} restoration to sync`);
    }
  } finally {
    database.close();
  }
});
