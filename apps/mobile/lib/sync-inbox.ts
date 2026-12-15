import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@truck-desk/domain';

const SYNC_TABLES = new Set([
  'vehicles',
  'drivers',
  'vehicle_driver_assignments',
  'trips',
  'trip_collections',
  'expenses',
  'driver_settlements',
  'driver_settlement_payments',
]);

export type PendingCloudChange = {
  workspace_id: string;
  revision: string;
  table_name: string;
  record_id: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  payload_json: string;
  change_created_at: string;
  received_at: string;
  applied_at: string | null;
  last_error: string | null;
};

type ParsedChange = {
  revision: string;
  table_name: string;
  record_id: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  payload: Record<string, unknown>;
  created_at: string;
};

type ParsedPull = {
  workspace_id: string;
  next_cursor: string;
  changes: ParsedChange[];
};

export type CloudPullInboxResult = {
  received: number;
  cursor: string;
  workspaceId: string;
};

export class WorkspaceBindingConflictError extends Error {
  constructor() {
    super('This device has local records linked to a different workspace or sign-in identity. Review the move before syncing.');
    this.name = 'WorkspaceBindingConflictError';
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRevision(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,19}$/.test(value);
}

function parsePullResponse(value: Json | null, expectedWorkspaceId: string, cursor: string, limit: number): ParsedPull {
  if (!isObject(value)) throw new Error('Cloud sync returned an invalid change-feed response.');
  if (value.workspace_id !== expectedWorkspaceId) {
    throw new Error('Cloud sync returned a different workspace. No changes were imported.');
  }
  if (!isRevision(value.next_cursor)) {
    throw new Error('Cloud sync returned an invalid revision cursor.');
  }
  if (!Array.isArray(value.changes) || value.changes.length > limit) {
    throw new Error('Cloud sync returned an invalid change page.');
  }

  const changes: ParsedChange[] = [];
  let previousRevision = BigInt(cursor);
  for (const item of value.changes) {
    if (!isObject(item) ||
        !isRevision(item.revision) ||
        typeof item.table_name !== 'string' ||
        !SYNC_TABLES.has(item.table_name) ||
        typeof item.record_id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.record_id) ||
        !['INSERT', 'UPDATE', 'DELETE'].includes(String(item.operation)) ||
        !isObject(item.payload) ||
        typeof item.created_at !== 'string' ||
        !Number.isFinite(Date.parse(item.created_at))) {
      throw new Error('Cloud sync returned a malformed change. The local cursor was not advanced.');
    }

    const revision = BigInt(item.revision);
    if (revision <= previousRevision) {
      throw new Error('Cloud sync returned changes out of order. The local cursor was not advanced.');
    }
    if (item.payload.id !== item.record_id || item.payload.workspace_id !== expectedWorkspaceId) {
      throw new Error('Cloud sync returned a change outside the expected workspace. The local cursor was not advanced.');
    }

    changes.push({
      revision: item.revision,
      table_name: item.table_name,
      record_id: item.record_id,
      operation: item.operation as ParsedChange['operation'],
      payload: item.payload,
      created_at: item.created_at,
    });
    previousRevision = revision;
  }

  const nextCursor = BigInt(value.next_cursor);
  if (nextCursor < previousRevision || (changes.length > 0 && nextCursor !== previousRevision) ||
      nextCursor < BigInt(cursor)) {
    throw new Error('Cloud sync returned an inconsistent cursor. The local cursor was not advanced.');
  }

  return {
    workspace_id: expectedWorkspaceId,
    next_cursor: value.next_cursor,
    changes,
  };
}

async function countLocalBusinessRows(database: SQLiteDatabase): Promise<number> {
  const row = await database.getFirstAsync<{ count: number }>(`
    SELECT
      (SELECT COUNT(*) FROM trucks) +
      (SELECT COUNT(*) FROM drivers) +
      (SELECT COUNT(*) FROM truck_driver_assignments) +
      (SELECT COUNT(*) FROM trips) +
      (SELECT COUNT(*) FROM trip_collections) +
      (SELECT COUNT(*) FROM trip_expenses) +
      (SELECT COUNT(*) FROM driver_settlements) +
      (SELECT COUNT(*) FROM driver_settlement_payments) AS count
  `);
  return row?.count ?? 0;
}

async function bindWorkspace(database: SQLiteDatabase, workspaceId: string): Promise<string> {
  const runtime = await database.getFirstAsync<{
    sync_workspace_id: string | null;
    last_pull_cursor: string | null;
  }>(
    'SELECT sync_workspace_id, last_pull_cursor FROM sync_runtime_state WHERE id = 1',
  );
  if (!runtime) throw new Error('Local sync state is missing. Update Truck Desk before syncing.');

  const backupState = await database.getFirstAsync<{ workspace_id: string }>(
    'SELECT workspace_id FROM cloud_backup_state WHERE id = 1',
  );

  if (backupState && backupState.workspace_id !== workspaceId) {
    throw new WorkspaceBindingConflictError();
  }

  if (runtime.sync_workspace_id && runtime.sync_workspace_id !== workspaceId) {
    const localRows = await countLocalBusinessRows(database);
    const pendingOutbox = await database.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM sync_outbox WHERE delivered_at IS NULL',
    );
    if (localRows > 0 || (pendingOutbox?.count ?? 0) > 0) {
      throw new WorkspaceBindingConflictError();
    }
    await database.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.runAsync('DELETE FROM sync_inbox');
      await transaction.runAsync(
        `UPDATE sync_runtime_state
         SET sync_workspace_id = ?, last_pull_cursor = '0'
         WHERE id = 1`,
        workspaceId,
      );
    });
    return '0';
  }

  if (!runtime.sync_workspace_id) {
    await database.runAsync(
      `UPDATE sync_runtime_state
       SET sync_workspace_id = ?, last_pull_cursor = COALESCE(last_pull_cursor, '0')
       WHERE id = 1`,
      workspaceId,
    );
    const initialCursor = runtime.last_pull_cursor ?? '0';
    if (!isRevision(initialCursor)) throw new Error('The local sync cursor is invalid. No cloud changes were imported.');
    return initialCursor;
  }

  const cursor = runtime.last_pull_cursor ?? '0';
  if (!isRevision(cursor)) throw new Error('The local sync cursor is invalid. No cloud changes were imported.');
  return cursor;
}

/**
 * Rebinds only the local sync metadata after an explicit owner confirmation.
 * Business rows, pending outbox events, inbox history, and old workspace
 * mappings are intentionally preserved. The new workspace starts at cursor 0.
 */
export async function rebindLocalWorkspace(
  database: SQLiteDatabase,
  userId: string,
  workspaceId: string,
  fallbackDeviceId: string,
): Promise<string> {
  let deviceId = fallbackDeviceId;
  await database.withExclusiveTransactionAsync(async (transaction) => {
    const existing = await transaction.getFirstAsync<{ device_id: string }>(
      'SELECT device_id FROM cloud_backup_state WHERE id = 1',
    );
    deviceId = existing?.device_id ?? fallbackDeviceId;

    if (existing) {
      await transaction.runAsync(
        'UPDATE cloud_backup_state SET user_id = ?, workspace_id = ? WHERE id = 1',
        userId,
        workspaceId,
      );
    } else {
      await transaction.runAsync(
        'INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id) VALUES (1, ?, ?, ?)',
        userId,
        workspaceId,
        deviceId,
      );
    }

    const runtime = await transaction.getFirstAsync<{ id: number }>(
      'SELECT id FROM sync_runtime_state WHERE id = 1',
    );
    if (!runtime) throw new Error('Local sync state is missing. Update Truck Desk before syncing.');

    await transaction.runAsync(
      `UPDATE sync_runtime_state
       SET sync_workspace_id = ?, last_pull_cursor = '0', last_successful_sync_at = NULL
       WHERE id = 1`,
      workspaceId,
    );
  });
  return deviceId;
}

/**
 * Fetches the next server-ordered workspace change page into a durable local
 * inbox. Operational rows are applied by automatic-sync.ts with workspace-scoped
 * identity mapping, dependency ordering, and the cloud-wins version policy.
 */
export async function pullWorkspaceChangesToInbox(
  database: SQLiteDatabase,
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  limit = 200,
): Promise<CloudPullInboxResult> {
  if (!workspaceId.trim()) throw new Error('A verified workspace is required before cloud sync.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error('Cloud sync page size must be between 1 and 500.');
  }

  const cursor = await bindWorkspace(database, workspaceId);
  const { data, error } = await supabase.rpc('pull_workspace_changes', {
    p_workspace_id: workspaceId,
    p_after_revision: cursor,
    p_limit: limit,
  });
  if (error || data === null) {
    throw new Error('Cloud changes could not be downloaded. Local records and sync cursor are unchanged.');
  }

  const page = parsePullResponse(data, workspaceId, cursor, limit);
  const receivedAt = new Date().toISOString();

  await database.withExclusiveTransactionAsync(async (transaction) => {
    for (const change of page.changes) {
      await transaction.runAsync(
        `INSERT INTO sync_inbox (
          workspace_id, revision, table_name, record_id, operation,
          payload_json, change_created_at, received_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(workspace_id, revision) DO NOTHING`,
        page.workspace_id,
        change.revision,
        change.table_name,
        change.record_id,
        change.operation,
        JSON.stringify(change.payload),
        change.created_at,
        receivedAt,
      );
    }

    await transaction.runAsync(
      'UPDATE sync_runtime_state SET last_pull_cursor = ? WHERE id = 1',
      page.next_cursor,
    );
  });

  return {
    received: page.changes.length,
    cursor: page.next_cursor,
    workspaceId,
  };
}

export async function listPendingCloudChanges(
  database: SQLiteDatabase,
  workspaceId: string,
  limit = 200,
): Promise<PendingCloudChange[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error('Cloud inbox page size must be between 1 and 500.');
  }
  return database.getAllAsync<PendingCloudChange>(
    `SELECT workspace_id, revision, table_name, record_id, operation,
            payload_json, change_created_at, received_at, applied_at, last_error
       FROM sync_inbox
      WHERE workspace_id = ? AND applied_at IS NULL
      ORDER BY CAST(revision AS INTEGER) ASC
      LIMIT ?`,
    workspaceId,
    limit,
  );
}

export async function markCloudChangesApplied(
  database: SQLiteDatabase,
  workspaceId: string,
  revisions: string[],
  appliedAt = new Date().toISOString(),
): Promise<void> {
  if (revisions.length === 0) return;
  if (revisions.some((revision) => !isRevision(revision))) {
    throw new Error('Cloud change revisions are invalid.');
  }
  const placeholders = revisions.map(() => '?').join(', ');
  await database.runAsync(
    `UPDATE sync_inbox SET applied_at = ?, last_error = NULL
      WHERE workspace_id = ? AND revision IN (${placeholders}) AND applied_at IS NULL`,
    appliedAt,
    workspaceId,
    ...revisions,
  );
}

export async function recordCloudChangeApplyFailure(
  database: SQLiteDatabase,
  workspaceId: string,
  revision: string,
  message: string,
): Promise<void> {
  if (!isRevision(revision)) throw new Error('Cloud change revision is invalid.');
  await database.runAsync(
    `UPDATE sync_inbox SET last_error = ?
      WHERE workspace_id = ? AND revision = ? AND applied_at IS NULL`,
    message.slice(0, 1000),
    workspaceId,
    revision,
  );
}
