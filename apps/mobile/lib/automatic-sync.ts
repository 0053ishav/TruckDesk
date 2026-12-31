import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@truck-desk/domain';
import { pullWorkspaceChangesToInbox, WorkspaceBindingConflictError } from './sync-inbox.ts';
import { assertCloudBackupAllowed } from './cloud-backup-safety.ts';

type Entity = 'vehicle' | 'driver' | 'assignment' | 'trip' | 'collection' | 'expense' | 'settlement' | 'payment';
type Change = {
  workspace_id: string; revision: string; table_name: string; record_id: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE'; payload_json: string;
};
type Mapping = {
  local_id: string; remote_id: string;
  last_local_updated_at: string; last_remote_updated_at: string;
  last_remote_version: number; last_local_outbox_sequence: number;
};
type Db = SQLiteDatabase;

const ENTITY_BY_TABLE: Record<string, Entity> = {
  vehicles: 'vehicle', drivers: 'driver', vehicle_driver_assignments: 'assignment',
  trips: 'trip', trip_collections: 'collection', expenses: 'expense',
  driver_settlements: 'settlement', driver_settlement_payments: 'payment',
};
const OUTBOX_ENTITY: Record<Entity, string> = {
  vehicle: 'truck', driver: 'driver', assignment: 'truck_driver_assignment',
  trip: 'trip', collection: 'trip_collection', expense: 'trip_expense',
  settlement: 'driver_settlement', payment: 'driver_settlement_payment',
};
const TABLE_FOR_ENTITY: Record<Entity, string> = {
  vehicle: 'vehicles', driver: 'drivers', assignment: 'vehicle_driver_assignments',
  trip: 'trips', collection: 'trip_collections', expense: 'expenses',
  settlement: 'driver_settlements', payment: 'driver_settlement_payments',
};

export function normalizeRegistration(value: string): string {
  return value.toUpperCase().replace(/[\s-]+/g, '');
}
function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
function dateOnly(value: string | null | undefined): string | null {
  return value ? value.slice(0, 10) : null;
}
function assertPayload(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Cloud sync received an invalid record.');
  }
  return value as Record<string, any>;
}
async function getMapping(db: any, workspaceId: string, entity: Entity, remoteId: string): Promise<Mapping | null> {
  return db.getFirstAsync(
    `SELECT local_id, remote_id, last_local_updated_at, last_remote_updated_at,
            last_remote_version, last_local_outbox_sequence
       FROM sync_record_mappings
      WHERE workspace_id = ? AND entity_type = ? AND remote_id = ?`,
    workspaceId, entity, remoteId,
  );
}
async function saveMapping(
  db: any, workspaceId: string, entity: Entity, localId: string, remoteId: string,
  localUpdatedAt: string, remoteUpdatedAt: string,
  remoteVersion: number, localOutboxSequence: number,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO sync_record_mappings (
       workspace_id, entity_type, local_id, remote_id, last_local_updated_at,
       last_remote_updated_at, last_remote_version, last_local_outbox_sequence
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(workspace_id, entity_type, local_id) DO UPDATE SET
       remote_id = excluded.remote_id,
       last_local_updated_at = excluded.last_local_updated_at,
       last_remote_updated_at = excluded.last_remote_updated_at,
       last_remote_version = excluded.last_remote_version,
       last_local_outbox_sequence = excluded.last_local_outbox_sequence`,
    workspaceId, entity, localId, remoteId, localUpdatedAt, remoteUpdatedAt,
    remoteVersion, localOutboxSequence,
  );
}

async function latestLocalOutboxSequence(db: any, entity: Entity, localId: string): Promise<number> {
  const row = await db.getFirstAsync(
    'SELECT COALESCE(MAX(sequence), 0) AS sequence FROM sync_outbox WHERE entity_type = ? AND record_id = ?',
    OUTBOX_ENTITY[entity], localId,
  );
  return Number(row?.sequence ?? 0);
}

async function latestAcknowledgedOutboxSequence(db: any, entity: Entity, localId: string): Promise<number> {
  const row = await db.getFirstAsync(
    'SELECT COALESCE(MAX(sequence), 0) AS sequence FROM sync_outbox WHERE entity_type = ? AND record_id = ? AND delivered_at IS NOT NULL',
    OUTBOX_ENTITY[entity], localId,
  );
  return Number(row?.sequence ?? 0);
}
async function localIdForRemote(db: any, workspaceId: string, entity: Entity, remoteId: string): Promise<string | null> {
  return (await getMapping(db, workspaceId, entity, remoteId))?.local_id ?? null;
}
async function localIdForParent(db: any, workspaceId: string, entity: Entity, remoteId: string | null): Promise<string | null> {
  if (!remoteId) return null;
  return localIdForRemote(db, workspaceId, entity, remoteId);
}

const FINANCIAL_ENTITIES = new Set<Entity>(['collection', 'expense', 'settlement', 'payment']);

/**
 * A cloud version becomes canonical only after it has been applied locally.
 * Keep both payload snapshots as an internal audit record, then close the
 * conflict automatically. Financial rows retain their stable transaction ID;
 * a concurrent edit must never be replayed as a second payment/expense.
 */
async function resolveAppliedConflict(
  db: any, workspaceId: string, entity: Entity, localId: string,
): Promise<void> {
  const resolution = FINANCIAL_ENTITIES.has(entity)
    ? 'remote_version_applied_local_snapshot_retained_financial_record_identity_preserved'
    : 'remote_version_applied_local_snapshot_retained';
  await db.runAsync(
    `UPDATE sync_conflicts
        SET status = 'resolved', resolution = ?, resolved_at = ?
      WHERE workspace_id = ? AND entity_type = ? AND record_id = ? AND status = 'open'`,
    resolution, new Date().toISOString(), workspaceId, entity, localId,
  );
}

const LOCAL_TABLE_FOR_ENTITY: Record<Entity, string> = {
  vehicle: 'trucks', driver: 'drivers', assignment: 'truck_driver_assignments',
  trip: 'trips', collection: 'trip_collections', expense: 'trip_expenses',
  settlement: 'driver_settlements', payment: 'driver_settlement_payments',
};

/**
 * Detect a two-device edit before an incoming cloud row overwrites the local
 * copy. The change-feed pull runs before uploads, so upload-only detection is
 * too late for the normal online path.
 */
async function preserveIncomingConcurrentEdit(
  db: any,
  workspaceId: string,
  entity: Entity,
  localId: string,
  mapping: Mapping | null,
  remoteUpdatedAt: string,
  remotePayload: Record<string, any>,
  isDelete: boolean,
): Promise<void> {
  if (!mapping) return;
  const local = await db.getFirstAsync(
    `SELECT * FROM ${LOCAL_TABLE_FOR_ENTITY[entity]} WHERE id = ?`,
    localId,
  );
  if (!local) return;

  const localUpdatedAt = entity === 'assignment'
    ? (dateOnly(local.ended_at ?? local.assigned_at) ?? local.assigned_at)
    : entity === 'payment'
      ? String(local.deleted_at ?? local.voided_at ?? local.created_at)
      : String(local.updated_at ?? local.created_at);
  const localSequence = await latestLocalOutboxSequence(db, entity, localId);
  const localChanged = localSequence > Number(mapping.last_local_outbox_sequence ?? 0);
  const incomingVersion = Number(remotePayload.sync_version ?? 0);
  const previousVersion = Number(mapping.last_remote_version ?? 0);
  const remoteChanged = incomingVersion > 0
    ? (previousVersion > 0 ? incomingVersion !== previousVersion : incomingVersion > 1 || remoteUpdatedAt !== mapping.last_remote_updated_at)
    : isDelete || remoteUpdatedAt !== mapping.last_remote_updated_at;
  if (!localChanged || !remoteChanged) return;

  await db.runAsync(
    `INSERT OR IGNORE INTO sync_conflicts (
       workspace_id, entity_type, record_id, local_updated_at, remote_updated_at,
       local_payload_json, remote_payload_json, detected_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    workspaceId, entity, localId, localUpdatedAt, remoteUpdatedAt,
    JSON.stringify(local), JSON.stringify(remotePayload), new Date().toISOString(),
  );
}

async function legacyLocalIdForRemote(db: any, entity: Entity, remoteId: string): Promise<string | null> {
  const lookup: Partial<Record<Entity, { table: string; localColumn: string }>> = {
    vehicle: { table: 'cloud_backup_records', localColumn: 'local_id' },
    driver: { table: 'cloud_backup_records', localColumn: 'local_id' },
    trip: { table: 'cloud_trip_backup_records', localColumn: 'trip_id' },
    collection: { table: 'cloud_trip_collection_backup_records', localColumn: 'collection_id' },
    expense: { table: 'cloud_trip_expense_backup_records', localColumn: 'expense_id' },
    settlement: { table: 'cloud_driver_settlement_backup_records', localColumn: 'settlement_id' },
    payment: { table: 'cloud_driver_settlement_payment_backup_records', localColumn: 'payment_id' },
  };
  const item = lookup[entity];
  if (!item) return null;
  const where = entity === 'vehicle' || entity === 'driver' ? 'remote_id = ? AND entity_type = ?' : 'remote_id = ?';
  const args = entity === 'vehicle' || entity === 'driver' ? [remoteId, entity] : [remoteId];
  const row = await db.getFirstAsync(
    `SELECT ${item.localColumn} AS local_id FROM ${item.table} WHERE ${where} LIMIT 1`,
    ...args,
  );
  return row?.local_id ?? null;
}

async function matchOrUseRemoteId(db: any, entity: Entity, p: Record<string, any>, workspaceId: string): Promise<string> {
  if (entity === 'vehicle') {
    const normalized = String(p.registration_number_normalized ?? normalizeRegistration(p.registration_number_display ?? ''));
    const matches = await db.getAllAsync(
      'SELECT id FROM trucks WHERE replace(replace(replace(replace(replace(upper(registration_number), \' \', \'\'), \'-\', \'\'), char(9), \'\'), char(10), \'\'), char(13), \'\') = ?',
      normalized,
    );
    if (matches.length > 1) throw new Error('More than one local truck matches a cloud registration. Sync paused to avoid merging the wrong truck.');
    if (matches.length === 1) return matches[0].id;
    const truckCount = await db.getFirstAsync('SELECT COUNT(*) AS count FROM trucks');
    if ((truckCount?.count ?? 0) === 0) return 'primary-truck';
  } else if (entity === 'driver') {
    const matches = await db.getAllAsync(
      'SELECT id FROM drivers WHERE name = ? AND COALESCE(phone, \'\') = COALESCE(?, \'\')',
      p.name, p.phone ?? null,
    );
    if (matches.length > 1) throw new Error('More than one local driver matches a cloud driver. Sync paused to avoid merging the wrong person.');
    if (matches.length === 1) return matches[0].id;
  } else if (entity === 'assignment') {
    const truckId = await localIdForParent(db, workspaceId, 'vehicle', p.vehicle_id);
    const driverId = await localIdForParent(db, workspaceId, 'driver', p.driver_id);
    if (truckId && driverId) {
      const matches = await db.getAllAsync(
        "SELECT id FROM truck_driver_assignments WHERE truck_id = ? AND driver_id = ? AND substr(assigned_at, 1, 10) = ? AND COALESCE(substr(ended_at, 1, 10), '') = COALESCE(?, '')",
        truckId, driverId, p.assigned_from, p.assigned_to ?? null,
      );
      if (matches.length > 1) throw new Error('More than one local driver assignment matches a cloud assignment. Sync paused to avoid duplicating assignment history.');
      if (matches.length === 1) return matches[0].id;
    }
  } else if (entity === 'trip') {
    const truckId = await localIdForParent(db, workspaceId, 'vehicle', p.vehicle_id);
    const driverId = await localIdForParent(db, workspaceId, 'driver', p.driver_id);
    if (truckId && driverId) {
      const matches = await db.getAllAsync(
        `SELECT id FROM trips WHERE truck_id = ? AND driver_id = ? AND origin = ?
          AND destination = ? AND trip_date = ? AND agreed_freight_paise = ? AND currency_code = ?`,
        truckId, driverId, p.origin, p.destination, p.start_date, p.agreed_freight_paise, p.currency_code ?? 'INR',
      );
      if (matches.length > 1) throw new Error('More than one local trip matches a cloud trip. Sync paused to avoid duplicating or merging trip history.');
      if (matches.length === 1) return matches[0].id;
    }
  } else if (entity === 'collection') {
    const tripId = await localIdForParent(db, workspaceId, 'trip', p.trip_id);
    if (tripId) {
      const matches = await db.getAllAsync(
        'SELECT id FROM trip_collections WHERE trip_id = ? AND amount_paise = ? AND collection_type = ? AND substr(collected_at, 1, 10) = ?',
        tripId, p.amount_paise, p.collection_type, p.collection_date,
      );
      if (matches.length > 1) throw new Error('More than one local collection matches a cloud receipt. Sync paused to protect the ledger.');
      if (matches.length === 1) return matches[0].id;
    }
  } else if (entity === 'expense') {
    const tripId = await localIdForParent(db, workspaceId, 'trip', p.trip_id);
    if (tripId) {
      const matches = await db.getAllAsync(
        'SELECT id FROM trip_expenses WHERE trip_id = ? AND amount_paise = ? AND category = ? AND substr(incurred_at, 1, 10) = ?',
        tripId, p.amount_paise, p.category, p.expense_date,
      );
      if (matches.length > 1) throw new Error('More than one local expense matches a cloud expense. Sync paused to protect the ledger.');
      if (matches.length === 1) return matches[0].id;
    }
  } else if (entity === 'settlement') {
    const tripId = await localIdForParent(db, workspaceId, 'trip', p.trip_id);
    if (tripId) {
      const match = await db.getFirstAsync('SELECT id FROM driver_settlements WHERE trip_id = ? AND amount_due_paise = ? AND created_at = ?', tripId, p.amount_due_paise, p.created_at);
      if (match) return match.id;
    }
  } else if (entity === 'payment') {
    const settlementId = await localIdForParent(db, workspaceId, 'settlement', p.settlement_id);
    if (settlementId) {
      const matches = await db.getAllAsync(
        'SELECT id FROM driver_settlement_payments WHERE settlement_id = ? AND amount_paise = ? AND substr(paid_at, 1, 10) = ? AND created_at = ?',
        settlementId, p.amount_paise, p.payment_date, p.created_at,
      );
      if (matches.length > 1) throw new Error('More than one local driver payment matches a cloud payment. Sync paused to protect payment history.');
      if (matches.length === 1) return matches[0].id;
    }
  }
  return p.id;
}

export async function applyCloudChange(db: any, workspaceId: string, change: Change): Promise<void> {
  const entity = ENTITY_BY_TABLE[change.table_name];
  if (!entity) throw new Error('Cloud sync returned an unsupported table.');
  const p = assertPayload(JSON.parse(change.payload_json));
  if (p.workspace_id !== workspaceId || p.id !== change.record_id) {
    throw new Error('Cloud sync rejected a record outside the active workspace.');
  }

  const existingMapping = await getMapping(db, workspaceId, entity, p.id);
  const legacyLocalId = existingMapping ? null : await legacyLocalIdForRemote(db, entity, p.id);
  const localId = existingMapping?.local_id ?? legacyLocalId ?? await matchOrUseRemoteId(db, entity, p, workspaceId);
  const remoteUpdatedAt = String(p.updated_at ?? p.created_at ?? p.assigned_from ?? change.revision);
  const remoteVersion = Number(p.sync_version ?? 0);
  let localUpdatedAt = remoteUpdatedAt;

  // A pull can echo a version this device just uploaded. If a newer local
  // outbox event was created after that upload snapshot, do not apply the echo
  // over the newer local row or acknowledge that later event.
  if (existingMapping && remoteVersion > 0 &&
      remoteVersion === Number(existingMapping.last_remote_version ?? 0)) {
    const latestLocalSequence = await latestLocalOutboxSequence(db, entity, localId);
    if (latestLocalSequence > Number(existingMapping.last_local_outbox_sequence ?? 0)) return;
  }

  await preserveIncomingConcurrentEdit(
    db, workspaceId, entity, localId, existingMapping, remoteUpdatedAt, p, change.operation === 'DELETE',
  );

  if (change.operation === 'DELETE') {
    if (entity === 'collection' || entity === 'expense' || entity === 'settlement' || entity === 'payment') {
      const table = entity === 'collection' ? 'trip_collections' : entity === 'expense' ? 'trip_expenses' : entity === 'settlement' ? 'driver_settlements' : 'driver_settlement_payments';
      await db.runAsync(`UPDATE ${table} SET voided_at = COALESCE(voided_at, ?), void_reason = COALESCE(void_reason, ?) WHERE id = ?`,
        new Date().toISOString(), 'Removed in cloud; retained locally for financial history.', localId);
    } else if (entity === 'vehicle') {
      await db.runAsync('UPDATE trucks SET is_active = 0, updated_at = ? WHERE id = ?', remoteUpdatedAt, localId);
    } else if (entity === 'driver') {
      await db.runAsync('UPDATE drivers SET is_active = 0, updated_at = ? WHERE id = ?', remoteUpdatedAt, localId);
    } else if (entity === 'assignment') {
      await db.runAsync('UPDATE truck_driver_assignments SET ended_at = COALESCE(ended_at, ?) WHERE id = ?', p.assigned_to ?? p.assigned_from, localId);
    } else if (entity === 'trip') {
      await db.runAsync("UPDATE trips SET status = 'cancelled', status_override = 'cancelled', updated_at = ? WHERE id = ?", remoteUpdatedAt, localId);
    }
    await saveMapping(
      db, workspaceId, entity, localId, p.id, remoteUpdatedAt, remoteUpdatedAt,
      remoteVersion, await latestLocalOutboxSequence(db, entity, localId),
    );
    await resolveAppliedConflict(db, workspaceId, entity, localId);
    await db.runAsync('UPDATE sync_outbox SET delivered_at = COALESCE(delivered_at, ?), last_error = NULL WHERE entity_type = ? AND record_id = ?',
      new Date().toISOString(), OUTBOX_ENTITY[entity], localId);
    return;
  }

  if (entity === 'vehicle') {
    await db.runAsync(
      `INSERT INTO trucks (id, registration_number, nickname, notes, created_at, updated_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET registration_number=excluded.registration_number,
         nickname=excluded.nickname, notes=excluded.notes, updated_at=excluded.updated_at,
         is_active=excluded.is_active`,
      localId, p.registration_number_display, p.nickname ?? null, p.notes ?? null, p.created_at, p.updated_at, p.archived_at ? 0 : 1,
    );
  } else if (entity === 'driver') {
    await db.runAsync(
      `INSERT INTO drivers (id, name, phone, notes, created_at, updated_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, phone=excluded.phone, notes=excluded.notes,
         updated_at=excluded.updated_at, is_active=excluded.is_active`,
      localId, p.name, p.phone ?? null, p.notes ?? null, p.created_at, p.updated_at, p.archived_at ? 0 : 1,
    );
  } else if (entity === 'assignment') {
    const truckId = await localIdForParent(db, workspaceId, 'vehicle', p.vehicle_id);
    const driverId = await localIdForParent(db, workspaceId, 'driver', p.driver_id);
    if (!truckId || !driverId) throw new Error('A cloud driver assignment arrived before its truck or driver. It will retry automatically.');
    await db.runAsync(
      `INSERT INTO truck_driver_assignments (id, truck_id, driver_id, assigned_at, ended_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET truck_id=excluded.truck_id, driver_id=excluded.driver_id,
         assigned_at=excluded.assigned_at, ended_at=excluded.ended_at`,
      localId, truckId, driverId, p.assigned_from, p.assigned_to ?? null,
    );
  } else if (entity === 'trip') {
    const truckId = await localIdForParent(db, workspaceId, 'vehicle', p.vehicle_id);
    const driverId = await localIdForParent(db, workspaceId, 'driver', p.driver_id);
    if (!truckId || !driverId) throw new Error('A cloud trip arrived before its truck or driver. It will retry automatically.');
    await db.runAsync(
      `INSERT INTO trips (id, truck_id, driver_id, origin, destination, trip_date, agreed_freight_paise, currency_code,
        status, status_override, notes, completed_at, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET truck_id=excluded.truck_id, driver_id=excluded.driver_id,
         origin=excluded.origin, destination=excluded.destination, trip_date=excluded.trip_date,
         agreed_freight_paise=excluded.agreed_freight_paise, currency_code=excluded.currency_code,
         status=excluded.status, status_override=excluded.status_override, notes=excluded.notes,
         completed_at=excluded.completed_at, updated_at=excluded.updated_at, deleted_at=excluded.deleted_at`,
      localId, truckId, driverId, p.origin, p.destination, p.start_date, p.agreed_freight_paise, p.currency_code ?? 'INR',
      p.status === 'completed' ? 'completed' : p.status === 'cancelled' ? 'cancelled' : 'in_progress',
      p.status, p.notes ?? null, p.completed_at ?? null, p.created_at, p.updated_at, p.deleted_at ?? null,
    );
  } else if (entity === 'collection') {
    const tripId = await localIdForParent(db, workspaceId, 'trip', p.trip_id);
    if (!tripId) throw new Error('A cloud collection arrived before its trip. It will retry automatically.');
    await db.runAsync(
      `INSERT INTO trip_collections (id, trip_id, amount_paise, collection_type, collected_at, note, created_at, updated_at, voided_at, void_reason, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET trip_id=excluded.trip_id, amount_paise=excluded.amount_paise,
         collection_type=excluded.collection_type, collected_at=excluded.collected_at, note=excluded.note,
         updated_at=excluded.updated_at, voided_at=excluded.voided_at, void_reason=excluded.void_reason, deleted_at=excluded.deleted_at`,
      localId, tripId, p.amount_paise, p.collection_type, p.collection_date, p.notes ?? null,
      p.created_at, p.updated_at ?? p.created_at, p.voided_at ?? null, p.void_reason ?? null, p.deleted_at ?? null,
    );
  } else if (entity === 'expense') {
    if (!p.trip_id) throw new Error('This cloud expense is not linked to a trip, which this mobile database cannot represent yet. The record remains safely in the sync inbox.');
    const tripId = await localIdForParent(db, workspaceId, 'trip', p.trip_id);
    const trip = tripId ? await db.getFirstAsync('SELECT truck_id FROM trips WHERE id = ?', tripId) : null;
    if (!tripId || !trip) throw new Error('A cloud expense arrived before its trip. It will retry automatically.');
    await db.runAsync(
      `INSERT INTO trip_expenses (id, trip_id, amount_paise, category, incurred_at, note, created_at, updated_at, voided_at, void_reason, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET trip_id=excluded.trip_id, amount_paise=excluded.amount_paise,
         category=excluded.category, incurred_at=excluded.incurred_at, note=excluded.note,
         updated_at=excluded.updated_at, voided_at=excluded.voided_at, void_reason=excluded.void_reason, deleted_at=excluded.deleted_at`,
      localId, tripId, p.amount_paise, p.category, p.expense_date, p.notes ?? null,
      p.created_at, p.updated_at ?? p.created_at, p.voided_at ?? null, p.void_reason ?? null, p.deleted_at ?? null,
    );
  } else if (entity === 'settlement') {
    const tripId = await localIdForParent(db, workspaceId, 'trip', p.trip_id);
    if (!tripId) throw new Error('A cloud driver settlement arrived before its trip. It will retry automatically.');
    if (p.amount_due_paise === null || p.amount_due_paise === undefined) throw new Error('This cloud settlement has no recorded amount due, which the current mobile ledger cannot represent. The record remains safely in the sync inbox.');
    await db.runAsync(
      `INSERT INTO driver_settlements (id, trip_id, amount_due_paise, note, created_at, updated_at, voided_at, void_reason, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET trip_id=excluded.trip_id, amount_due_paise=excluded.amount_due_paise,
         note=excluded.note, updated_at=excluded.updated_at, voided_at=excluded.voided_at, void_reason=excluded.void_reason, deleted_at=excluded.deleted_at`,
      localId, tripId, p.amount_due_paise, p.notes ?? null, p.created_at, p.updated_at ?? p.created_at,
      p.voided_at ?? null, p.void_reason ?? null, p.deleted_at ?? null,
    );
  } else if (entity === 'payment') {
    const settlementId = await localIdForParent(db, workspaceId, 'settlement', p.settlement_id);
    if (!settlementId) throw new Error('A cloud driver payment arrived before its settlement. It will retry automatically.');
    await db.runAsync(
      `INSERT INTO driver_settlement_payments (id, settlement_id, amount_paise, paid_at, note, created_at, voided_at, void_reason, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET settlement_id=excluded.settlement_id, amount_paise=excluded.amount_paise,
         paid_at=excluded.paid_at, note=excluded.note, voided_at=excluded.voided_at, void_reason=excluded.void_reason, deleted_at=excluded.deleted_at`,
      localId, settlementId, p.amount_paise, p.payment_date, p.notes ?? null, p.created_at,
      p.voided_at ?? null, p.void_reason ?? null, p.deleted_at ?? null,
    );
  }

  localUpdatedAt = entity === 'assignment' ? String(p.assigned_to ?? p.assigned_from) : entity === 'payment' ? String(p.deleted_at ?? p.voided_at ?? p.created_at) : String(p.updated_at ?? p.created_at);
  await saveMapping(
    db, workspaceId, entity, localId, p.id, localUpdatedAt, remoteUpdatedAt,
    remoteVersion, await latestLocalOutboxSequence(db, entity, localId),
  );
  await resolveAppliedConflict(db, workspaceId, entity, localId);
  await db.runAsync(
    'UPDATE sync_outbox SET delivered_at = COALESCE(delivered_at, ?), last_error = NULL WHERE entity_type = ? AND record_id = ?',
    new Date().toISOString(), OUTBOX_ENTITY[entity], localId,
  );
}

async function applyPendingChanges(database: Db, workspaceId: string): Promise<number> {
  const pending = await database.getAllAsync<Change>(
    `SELECT workspace_id, revision, table_name, record_id, operation, payload_json
       FROM sync_inbox WHERE workspace_id = ? AND applied_at IS NULL
      ORDER BY
        CASE table_name
          WHEN 'vehicles' THEN 1
          WHEN 'drivers' THEN 2
          WHEN 'vehicle_driver_assignments' THEN 3
          WHEN 'trips' THEN 4
          WHEN 'trip_collections' THEN 5
          WHEN 'expenses' THEN 6
          WHEN 'driver_settlements' THEN 7
          WHEN 'driver_settlement_payments' THEN 8
          ELSE 99
        END ASC,
        length(revision) ASC,
        revision COLLATE BINARY ASC
      LIMIT 500`,
    workspaceId,
  );
  let applied = 0;
  for (const change of pending) {
    try {
      await database.withExclusiveTransactionAsync(async (tx) => {
        await tx.runAsync('UPDATE sync_runtime_state SET suppress_outbox = 1 WHERE id = 1');
        await applyCloudChange(tx, workspaceId, change);
        await tx.runAsync(
          'UPDATE sync_inbox SET applied_at = ?, last_error = NULL WHERE workspace_id = ? AND revision = ? AND applied_at IS NULL',
          new Date().toISOString(), workspaceId, change.revision,
        );
        await tx.runAsync('UPDATE sync_runtime_state SET suppress_outbox = 0 WHERE id = 1');
      });
      applied += 1;
    } catch (error) {
      await database.runAsync(
        'UPDATE sync_inbox SET last_error = ? WHERE workspace_id = ? AND revision = ? AND applied_at IS NULL',
        String(error instanceof Error ? error.message : error).slice(0, 1000), workspaceId, change.revision,
      );
      // A parent/relationship failure must not prevent independent later records from syncing.
    }
  }
  return applied;
}

async function mappingForLocal(db: Db, workspaceId: string, entity: Entity, localId: string): Promise<Mapping | null> {
  return db.getFirstAsync(
    `SELECT local_id, remote_id, last_local_updated_at, last_remote_updated_at,
            last_remote_version, last_local_outbox_sequence
       FROM sync_record_mappings WHERE workspace_id = ? AND entity_type = ? AND local_id = ?`,
    workspaceId, entity, localId,
  );
}

async function syncLocalRow(
  db: Db, supabase: SupabaseClient<Database>, workspaceId: string, deviceId: string,
  entity: Entity, localId: string, localUpdatedAt: string, cloudPayload: Record<string, any>,
  localOutboxSequence: number,
): Promise<void> {
  try {
  const table = TABLE_FOR_ENTITY[entity];
  const client = supabase as unknown as SupabaseClient<any>;
  let mapping = await mappingForLocal(db, workspaceId, entity, localId);
  if (!mapping && entity !== 'assignment') {
    // Recover a previous successful upload if its local mapping was lost.
    // The device-scoped source key is stable across a workspace re-link.
    const sourceRecordId = `${deviceId}:${entity}:${localId}`;
    const { data: existing, error } = await client.from(table).select('*')
      .eq('workspace_id', workspaceId).eq('source_record_id', sourceRecordId).maybeSingle();
    if (error) throw error;
    if (existing) {
      const remoteUpdatedAt = String(existing.updated_at ?? existing.created_at ?? localUpdatedAt);
      const acknowledgedSequence = await latestAcknowledgedOutboxSequence(db, entity, localId);
      await saveMapping(
        db, workspaceId, entity, localId, existing.id, localUpdatedAt, remoteUpdatedAt,
        Number(existing.sync_version ?? 0), acknowledgedSequence,
      );
      mapping = {
        local_id: localId,
        remote_id: existing.id,
        last_local_updated_at: localUpdatedAt,
        last_remote_updated_at: remoteUpdatedAt,
        last_remote_version: Number(existing.sync_version ?? 0),
        last_local_outbox_sequence: acknowledgedSequence,
      };
    }
  }
  if (!mapping) {
    const remoteId = uuid();
    mapping = {
      local_id: localId, remote_id: remoteId, last_local_updated_at: '', last_remote_updated_at: '',
      last_remote_version: 0, last_local_outbox_sequence: 0,
    };
    await saveMapping(db, workspaceId, entity, localId, remoteId, '', '', 0, 0);
  }

  const selectedColumns = '*';
  const { data: remote, error: readError } = await client.from(table).select('*')
    .eq('id', mapping.remote_id).eq('workspace_id', workspaceId).maybeSingle();
  if (readError) throw readError;

  if (!remote) {
    if (mapping.last_remote_updated_at) return; // A cloud deletion is authoritative; do not recreate it.
    const insertFields = { ...cloudPayload };
    delete insertFields.updated_at; // The server owns the initial version timestamp.
    const insertPayload = {
      ...insertFields,
      id: mapping.remote_id,
      workspace_id: workspaceId,
      ...(entity === 'assignment' ? {} : { source_record_id: `${deviceId}:${entity}:${localId}` }),
    };
    const { error } = await client.from(table).insert(insertPayload);
    if (error) {
      const { data: recovered, error: recoverError } = await client.from(table).select(selectedColumns)
        .eq('id', mapping.remote_id).eq('workspace_id', workspaceId).maybeSingle();
      if (recoverError || !recovered) throw error;
      await saveMapping(
        db, workspaceId, entity, localId, mapping.remote_id, localUpdatedAt,
        String(recovered.updated_at ?? recovered.created_at ?? localUpdatedAt),
        Number(recovered.sync_version ?? 0), localOutboxSequence,
      );
    } else {
      const { data: created, error: confirmError } = await client.from(table).select('*')
        .eq('id', mapping.remote_id).eq('workspace_id', workspaceId).single();
      if (confirmError || !created) throw confirmError ?? new Error('Cloud insert could not be confirmed.');
      await saveMapping(
        db, workspaceId, entity, localId, mapping.remote_id, localUpdatedAt,
        String(created.updated_at ?? created.created_at ?? localUpdatedAt),
        Number(created.sync_version ?? 0), localOutboxSequence,
      );
    }
  } else {
    const remoteUpdatedAt = String(remote.updated_at ?? remote.created_at ?? remote.assigned_from ?? '');
    const remoteVersion = Number(remote.sync_version ?? 0);
    let lastRemoteVersion = Number(mapping.last_remote_version ?? 0);
    let lastLocalSequence = Number(mapping.last_local_outbox_sequence ?? 0);
    if (lastRemoteVersion === 0 && remoteVersion > 0 && remoteUpdatedAt === mapping.last_remote_updated_at) {
      lastRemoteVersion = remoteVersion;
      await saveMapping(
        db, workspaceId, entity, localId, mapping.remote_id, mapping.last_local_updated_at,
        remoteUpdatedAt, remoteVersion, lastLocalSequence,
      );
    }
    const localSequence = localOutboxSequence;
    const localChanged = localSequence > lastLocalSequence;
    const remoteChanged = lastRemoteVersion > 0 && remoteVersion > 0
      ? remoteVersion !== lastRemoteVersion
      : Boolean(mapping.last_remote_updated_at) && remoteUpdatedAt !== mapping.last_remote_updated_at;
    if (remoteChanged) {
      if (localChanged) {
        // Preserve both sides before the subsequent pull applies the cloud version.
        // The unique key makes repeated sync attempts idempotent.
        await db.runAsync(
          `INSERT OR IGNORE INTO sync_conflicts (
             workspace_id, entity_type, record_id, local_updated_at, remote_updated_at,
             local_payload_json, remote_payload_json, detected_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          workspaceId, entity, localId, localUpdatedAt, remoteUpdatedAt,
          JSON.stringify(cloudPayload), JSON.stringify(remote), new Date().toISOString(),
        );
      }
      return; // Cloud wins for the active row; both versions remain recoverable in sync_conflicts.
    }
    if (localChanged) {
      const updatePayload: Record<string, any> = { ...cloudPayload, updated_at: new Date().toISOString() };
      if (entity === 'assignment') delete updatePayload.created_at;
      let updateQuery = client.from(table).update(updatePayload).eq('id', mapping.remote_id).eq('workspace_id', workspaceId);
      if (remoteVersion > 0) updateQuery = updateQuery.eq('sync_version', remoteVersion);
      else if (remote.updated_at) updateQuery = updateQuery.eq('updated_at', remote.updated_at);
      else if (remote.created_at) updateQuery = updateQuery.eq('created_at', remote.created_at);
      const { data: updated, error } = await updateQuery.select(selectedColumns).maybeSingle();
      if (error) throw error;
      if (!updated) return; // Another device won the compare-and-update; the next pull applies it.
      await saveMapping(
        db, workspaceId, entity, localId, mapping.remote_id, localUpdatedAt,
        String(updated.updated_at ?? updated.created_at ?? localUpdatedAt),
        Number(updated.sync_version ?? 0), localSequence,
      );
    }
  }

  const currentMapping = await mappingForLocal(db, workspaceId, entity, localId);
  if (currentMapping) {
    await saveMapping(
      db, workspaceId, entity, localId, currentMapping.remote_id,
      localUpdatedAt, currentMapping.last_remote_updated_at,
      Number(currentMapping.last_remote_version ?? 0), localOutboxSequence,
    );
  }
  await db.runAsync(
    'UPDATE sync_outbox SET delivered_at = COALESCE(delivered_at, ?), last_error = NULL WHERE entity_type = ? AND record_id = ? AND delivered_at IS NULL AND sequence <= ?',
    new Date().toISOString(), OUTBOX_ENTITY[entity], localId, localOutboxSequence,
  );
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
        ? error.message
        : 'Cloud upload failed.';
    await db.runAsync(
      'UPDATE sync_outbox SET attempts = attempts + 1, last_error = ? WHERE entity_type = ? AND record_id = ? AND delivered_at IS NULL',
      message.slice(0, 1000), OUTBOX_ENTITY[entity], localId,
    );
    // Keep this row pending. Other independent rows can still upload, and the
    // next automatic sync retries this record using its stable remote ID.
  }
}

async function restorePendingDeletes(
  database: Db, supabase: SupabaseClient<Database>, workspaceId: string,
): Promise<void> {
  const pending = await database.getAllAsync<any>(
    "SELECT record_id, entity_type FROM sync_outbox WHERE delivered_at IS NULL AND operation = 'delete' ORDER BY sequence ASC",
  );
  const client = supabase as unknown as SupabaseClient<any>;
  for (const event of pending) {
    const entity = (Object.keys(OUTBOX_ENTITY) as Entity[]).find((key) => OUTBOX_ENTITY[key] === event.entity_type);
    if (!entity) continue;
    const mapping = await mappingForLocal(database, workspaceId, entity, event.record_id);
    if (!mapping) {
      await database.runAsync(
        "UPDATE sync_outbox SET delivered_at = ?, last_error = NULL WHERE entity_type = ? AND record_id = ? AND operation = 'delete' AND delivered_at IS NULL",
        new Date().toISOString(), event.entity_type, event.record_id,
      );
      continue;
    }
    const { data: remote, error } = await client.from(TABLE_FOR_ENTITY[entity]).select('*')
      .eq('id', mapping.remote_id).eq('workspace_id', workspaceId).maybeSingle();
    if (error) throw error;
    if (!remote) {
      await database.runAsync(
        "UPDATE sync_outbox SET delivered_at = ?, last_error = NULL WHERE entity_type = ? AND record_id = ? AND operation = 'delete' AND delivered_at IS NULL",
        new Date().toISOString(), event.entity_type, event.record_id,
      );
      continue;
    }
    const change: Change = {
      workspace_id: workspaceId,
      revision: '0',
      table_name: TABLE_FOR_ENTITY[entity],
      record_id: mapping.remote_id,
      operation: 'UPDATE',
      payload_json: JSON.stringify(remote),
    };
    await database.withExclusiveTransactionAsync(async (tx) => {
      await tx.runAsync('UPDATE sync_runtime_state SET suppress_outbox = 1 WHERE id = 1');
      await applyCloudChange(tx, workspaceId, change);
      await tx.runAsync('UPDATE sync_runtime_state SET suppress_outbox = 0 WHERE id = 1');
    });
  }
}

async function recordDependencyWait(db: Db, entityType: string, recordId: string, message: string): Promise<void> {
  await db.runAsync(
    'UPDATE sync_outbox SET last_error = ? WHERE entity_type = ? AND record_id = ? AND delivered_at IS NULL',
    message, entityType, recordId,
  );
}

async function uploadLocalRecords(
  database: Db, supabase: SupabaseClient<Database>, workspaceId: string, deviceId: string,
): Promise<void> {
  // Capture each row and its latest outbox sequence in one SQLite statement.
  // A later user edit receives a higher sequence and remains pending after this snapshot uploads.
  const trucks = await database.getAllAsync<any>(`SELECT t.*,
    (SELECT COALESCE(MAX(sequence), 0) FROM sync_outbox WHERE entity_type = 'truck' AND record_id = t.id) AS local_sync_sequence
    FROM trucks t ORDER BY t.created_at, t.id`);
  for (const r of trucks) await syncLocalRow(database, supabase, workspaceId, deviceId, 'vehicle', r.id, r.updated_at, {
    registration_number_normalized: normalizeRegistration(r.registration_number),
    registration_number_display: r.registration_number, vehicle_category: 'heavy_commercial',
    nickname: r.nickname, notes: r.notes, archived_at: r.is_active ? null : r.updated_at,
    created_at: r.created_at, updated_at: r.updated_at,
  }, Number(r.local_sync_sequence ?? 0));

  const drivers = await database.getAllAsync<any>(`SELECT d.*,
    (SELECT COALESCE(MAX(sequence), 0) FROM sync_outbox WHERE entity_type = 'driver' AND record_id = d.id) AS local_sync_sequence
    FROM drivers d ORDER BY d.created_at, d.id`);
  for (const r of drivers) await syncLocalRow(database, supabase, workspaceId, deviceId, 'driver', r.id, r.updated_at, {
    name: r.name, phone: r.phone, notes: r.notes, archived_at: r.is_active ? null : r.updated_at,
    created_at: r.created_at, updated_at: r.updated_at,
  }, Number(r.local_sync_sequence ?? 0));

  const assignments = await database.getAllAsync<any>(`SELECT a.*,
    (SELECT COALESCE(MAX(sequence), 0) FROM sync_outbox WHERE entity_type = 'truck_driver_assignment' AND record_id = a.id) AS local_sync_sequence
    FROM truck_driver_assignments a ORDER BY a.assigned_at, a.id`);
  for (const r of assignments) {
    const vehicle = await mappingForLocal(database, workspaceId, 'vehicle', r.truck_id);
    const driver = await mappingForLocal(database, workspaceId, 'driver', r.driver_id);
    if (!vehicle || !driver) {
      await recordDependencyWait(database, 'truck_driver_assignment', r.id,
        `Waiting for ${!vehicle && !driver ? 'truck and driver' : !vehicle ? 'truck' : 'driver'} to sync first.`);
      continue;
    }
    await syncLocalRow(database, supabase, workspaceId, deviceId, 'assignment', r.id, dateOnly(r.ended_at ?? r.assigned_at) ?? r.assigned_at, {
      vehicle_id: vehicle.remote_id, driver_id: driver.remote_id,
      assigned_from: dateOnly(r.assigned_at), assigned_to: dateOnly(r.ended_at), created_at: r.assigned_at,
    }, Number(r.local_sync_sequence ?? 0));
  }

  const trips = await database.getAllAsync<any>(`SELECT t.*,
    (SELECT COALESCE(MAX(sequence), 0) FROM sync_outbox WHERE entity_type = 'trip' AND record_id = t.id) AS local_sync_sequence
    FROM trips t ORDER BY t.created_at, t.id`);
  for (const r of trips) {
    const vehicle = await mappingForLocal(database, workspaceId, 'vehicle', r.truck_id);
    const driver = await mappingForLocal(database, workspaceId, 'driver', r.driver_id);
    if (!vehicle || !driver) {
      await recordDependencyWait(database, 'trip', r.id,
        `Waiting for ${!vehicle && !driver ? 'truck and driver' : !vehicle ? 'truck' : 'driver'} to sync first.`);
      continue;
    }
    await syncLocalRow(database, supabase, workspaceId, deviceId, 'trip', r.id, r.updated_at, {
      vehicle_id: vehicle.remote_id, driver_id: driver.remote_id, origin: r.origin, destination: r.destination,
      start_date: r.trip_date, status: r.status_override ?? r.status, agreed_freight_paise: r.agreed_freight_paise, currency_code: r.currency_code ?? 'INR',
      notes: r.notes, completed_at: r.completed_at, created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.deleted_at ?? null,
    }, Number(r.local_sync_sequence ?? 0));
  }

  const collections = await database.getAllAsync<any>(`SELECT c.*,
    (SELECT COALESCE(MAX(sequence), 0) FROM sync_outbox WHERE entity_type = 'trip_collection' AND record_id = c.id) AS local_sync_sequence
    FROM trip_collections c ORDER BY c.created_at, c.id`);
  for (const r of collections) {
    const trip = await mappingForLocal(database, workspaceId, 'trip', r.trip_id);
    if (!trip) {
      await recordDependencyWait(database, 'trip_collection', r.id, 'Waiting for its trip to sync first.');
      continue;
    }
    await syncLocalRow(database, supabase, workspaceId, deviceId, 'collection', r.id, r.updated_at, {
      trip_id: trip.remote_id, collection_type: r.collection_type, amount_paise: r.amount_paise,
      collection_date: dateOnly(r.collected_at), notes: r.note, created_at: r.created_at,
      updated_at: r.updated_at, deleted_at: r.deleted_at ?? null, ...(r.voided_at ? { voided_at: r.voided_at, void_reason: r.void_reason } : {}),
    }, Number(r.local_sync_sequence ?? 0));
  }

  const expenses = await database.getAllAsync<any>(`SELECT e.*, t.truck_id,
    (SELECT COALESCE(MAX(sequence), 0) FROM sync_outbox WHERE entity_type = 'trip_expense' AND record_id = e.id) AS local_sync_sequence
    FROM trip_expenses e JOIN trips t ON t.id = e.trip_id ORDER BY e.created_at, e.id`);
  for (const r of expenses) {
    const trip = await mappingForLocal(database, workspaceId, 'trip', r.trip_id);
    const vehicle = await mappingForLocal(database, workspaceId, 'vehicle', r.truck_id);
    if (!trip || !vehicle) {
      await recordDependencyWait(database, 'trip_expense', r.id,
        `Waiting for ${!trip && !vehicle ? 'trip and truck' : !trip ? 'trip' : 'truck'} to sync first.`);
      continue;
    }
    await syncLocalRow(database, supabase, workspaceId, deviceId, 'expense', r.id, r.updated_at, {
      trip_id: trip.remote_id, vehicle_id: vehicle.remote_id, category: r.category,
      amount_paise: r.amount_paise, expense_date: dateOnly(r.incurred_at), notes: r.note,
      created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.deleted_at ?? null, ...(r.voided_at ? { voided_at: r.voided_at, void_reason: r.void_reason } : {}),
    }, Number(r.local_sync_sequence ?? 0));
  }

  const settlements = await database.getAllAsync<any>(`SELECT s.*, t.driver_id,
    (SELECT COALESCE(MAX(sequence), 0) FROM sync_outbox WHERE entity_type = 'driver_settlement' AND record_id = s.id) AS local_sync_sequence
    FROM driver_settlements s JOIN trips t ON t.id = s.trip_id ORDER BY s.created_at, s.id`);
  for (const r of settlements) {
    const trip = await mappingForLocal(database, workspaceId, 'trip', r.trip_id);
    const driver = await mappingForLocal(database, workspaceId, 'driver', r.driver_id);
    if (!trip || !driver) {
      await recordDependencyWait(database, 'driver_settlement', r.id,
        `Waiting for ${!trip && !driver ? 'trip and driver' : !trip ? 'trip' : 'driver'} to sync first.`);
      continue;
    }
    await syncLocalRow(database, supabase, workspaceId, deviceId, 'settlement', r.id, r.updated_at, {
      trip_id: trip.remote_id, driver_id: driver.remote_id, amount_due_paise: r.amount_due_paise,
      notes: r.note, created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.deleted_at ?? null, ...(r.voided_at ? { voided_at: r.voided_at, void_reason: r.void_reason } : {}),
    }, Number(r.local_sync_sequence ?? 0));
  }

  const payments = await database.getAllAsync<any>(`SELECT p.*,
    (SELECT COALESCE(MAX(sequence), 0) FROM sync_outbox WHERE entity_type = 'driver_settlement_payment' AND record_id = p.id) AS local_sync_sequence
    FROM driver_settlement_payments p ORDER BY p.created_at, p.id`);
  for (const r of payments) {
    const settlement = await mappingForLocal(database, workspaceId, 'settlement', r.settlement_id);
    if (!settlement) {
      await recordDependencyWait(database, 'driver_settlement_payment', r.id, 'Waiting for its driver settlement to sync first.');
      continue;
    }
    await syncLocalRow(database, supabase, workspaceId, deviceId, 'payment', r.id, String(r.deleted_at ?? r.voided_at ?? r.created_at), {
      settlement_id: settlement.remote_id, amount_paise: r.amount_paise, payment_date: dateOnly(r.paid_at),
      notes: r.note, created_at: r.created_at, deleted_at: r.deleted_at ?? null, ...(r.voided_at ? { voided_at: r.voided_at, void_reason: r.void_reason } : {}),
    }, Number(r.local_sync_sequence ?? 0));
  }
}
async function pullUntilCaughtUp(
  database: Db, supabase: SupabaseClient<Database>, workspaceId: string,
): Promise<{ received: number; caughtUp: boolean }> {
  let received = 0;
  for (let page = 0; page < 10; page += 1) {
    const result = await pullWorkspaceChangesToInbox(database, supabase, workspaceId, 200);
    received += result.received;
    if (result.received < 200) return { received, caughtUp: true };
  }
  return { received, caughtUp: false };
}

export type PendingUploadIssue = {
  entityType: string;
  attempts: number;
  lastError: string | null;
};

export type AutomaticSyncResult = {
  uploaded: boolean;
  downloaded: number;
  applied: number;
  syncedAt: string;
  pendingUploads: number;
  pendingUploadIssues: PendingUploadIssue[];
};

export async function runAutomaticWorkspaceSync(
  database: SQLiteDatabase,
  supabase: SupabaseClient<Database>,
  userId: string,
  workspaceId: string,
): Promise<AutomaticSyncResult> {
  if (!userId || !workspaceId) throw new Error('A signed-in workspace is required for sync.');
  await assertCloudBackupAllowed(database);
  const client = supabase as unknown as SupabaseClient<any>;
  const { data: membership, error: membershipError } = await client.from('workspace_members')
    .select('workspace_id, role').eq('workspace_id', workspaceId).eq('user_id', userId).maybeSingle();
  if (membershipError || !membership) throw new Error('Workspace membership could not be verified. Sync was not started.');

  let state = await database.getFirstAsync<any>(
    'SELECT user_id, workspace_id, device_id FROM cloud_backup_state WHERE id = 1',
  );
  const runtime = await database.getFirstAsync<{ sync_workspace_id: string | null }>(
    'SELECT sync_workspace_id FROM sync_runtime_state WHERE id = 1',
  );
  if (!runtime) throw new Error('Local sync state is missing. Update Truck Desk before syncing.');

  const bindingChanged = Boolean(
    (state && (state.user_id !== userId || state.workspace_id !== workspaceId)) ||
    (runtime.sync_workspace_id && runtime.sync_workspace_id !== workspaceId)
  );
  if (bindingChanged) throw new WorkspaceBindingConflictError();

  if (!state) {
    const deviceId = `mobile-${uuid()}`;
    await database.runAsync(
      'INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id) VALUES (1, ?, ?, ?)',
      userId, workspaceId, deviceId,
    );
    state = { user_id: userId, workspace_id: workspaceId, device_id: deviceId };
  }

  const firstPull = await pullUntilCaughtUp(database, supabase, workspaceId);
  const downloaded = firstPull.received;
  let applied = await applyPendingChanges(database, workspaceId);
  const unresolvedBeforeUpload = await database.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM sync_inbox WHERE workspace_id = ? AND applied_at IS NULL',
    workspaceId,
  );
  let uploaded = false;
  if (firstPull.caughtUp && (unresolvedBeforeUpload?.count ?? 0) === 0) {
    await restorePendingDeletes(database, supabase, workspaceId);
    await uploadLocalRecords(database, supabase, workspaceId, state.device_id);
    uploaded = true;
  }

  // Read back server-confirmed writes and any edits that won a concurrent race.
  const secondPull = await pullUntilCaughtUp(database, supabase, workspaceId);
  const totalDownloaded = downloaded + secondPull.received;
  applied += await applyPendingChanges(database, workspaceId);

  const syncedAt = new Date().toISOString();
  const [pendingInbox, pendingOutbox, pendingUploadIssues] = await Promise.all([
    database.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM sync_inbox WHERE workspace_id = ? AND applied_at IS NULL', workspaceId),
    database.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM sync_outbox WHERE delivered_at IS NULL'),
    database.getAllAsync<PendingUploadIssue>(
      `SELECT entity_type AS entityType, attempts, last_error AS lastError
         FROM sync_outbox
        WHERE delivered_at IS NULL
        GROUP BY entity_type, record_id
        ORDER BY MIN(sequence) ASC
        LIMIT 8`,
    ),
  ]);
  if (firstPull.caughtUp && secondPull.caughtUp && (pendingInbox?.count ?? 0) === 0 && (pendingOutbox?.count ?? 0) === 0) {
    await database.runAsync(
      'UPDATE sync_runtime_state SET last_successful_sync_at = ? WHERE id = 1',
      syncedAt,
    );
  }
  return {
    uploaded, downloaded: totalDownloaded, applied, syncedAt,
    pendingUploads: pendingOutbox?.count ?? 0,
    pendingUploadIssues,
  };
}
