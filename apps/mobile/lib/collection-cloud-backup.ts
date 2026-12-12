import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@truck-desk/domain';
import { assertCloudBackupAllowed } from './cloud-backup-safety.ts';

type BackupState = {
  user_id: string;
  workspace_id: string;
  device_id: string;
};

type LocalCollection = {
  id: string;
  trip_id: string;
  amount_paise: number;
  collection_type: 'advance' | 'subsequent';
  collected_at: string;
  note: string | null;
  created_at: string;
  updated_at: string;
};

type TripLink = {
  trip_id: string;
  remote_id: string;
};

type CollectionCheckpoint = {
  collection_id: string;
  source_record_id: string;
  remote_id: string;
  last_local_updated_at: string;
  last_remote_created_at: string;
};

export type CloudCollectionBackupResult = {
  collectionsBackedUp: number;
  backedUpAt: string;
};

function sameNullable(left: string | null, right: string | null): boolean {
  return (left ?? null) === (right ?? null);
}

function sameTimestamp(left: string, right: string): boolean {
  return new Date(left).getTime() === new Date(right).getTime();
}

function collectionBackupError(message?: string): Error {
  if (message?.includes('23505') || message?.includes('duplicate key')) {
    return new Error('A matching collection already exists in the cloud. Backup paused to prevent a duplicate.');
  }
  return new Error('Freight collection backup could not be completed. Local records are unchanged; check your connection and retry.');
}

/**
 * One-way, append-only backup of freight receipts.
 * Trip headers must already be backed up. Cloud void status is preserved and
 * never overwritten; collections, expenses and driver payments are separate ledgers.
 */
export async function backupTripCollectionsToCloud(
  database: SQLiteDatabase,
  supabase: SupabaseClient<Database>,
  userId: string,
  reconciliationToken?: symbol,
): Promise<CloudCollectionBackupResult> {
  await assertCloudBackupAllowed(database, reconciliationToken);
  const state = await database.getFirstAsync<BackupState>(
    'SELECT user_id, workspace_id, device_id FROM cloud_backup_state WHERE id = 1',
  );
  if (!state) {
    throw new Error('Back up the truck and driver register first. Collection backup needs those cloud links.');
  }
  if (state.user_id !== userId) {
    throw new Error('This device is linked to a different Truck Desk account. Collection backup is blocked.');
  }

  const { data: membership, error: membershipError } = await supabase
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .eq('workspace_id', state.workspace_id)
    .eq('role', 'owner')
    .maybeSingle();
  if (membershipError || !membership) {
    throw new Error('Your owner workspace could not be verified. Collection backup is blocked.');
  }

  const collections = await database.getAllAsync<LocalCollection>(`
    SELECT id, trip_id, amount_paise, collection_type, collected_at,
           note, created_at, updated_at
    FROM trip_collections
    ORDER BY created_at ASC, id ASC
  `);

  if (collections.length === 0) {
    const backedUpAt = new Date().toISOString();
    await database.runAsync(
      'UPDATE cloud_backup_state SET last_collection_backup_at = ? WHERE id = 1',
      backedUpAt,
    );
    return { collectionsBackedUp: 0, backedUpAt };
  }

  const tripLinks = await database.getAllAsync<TripLink>(
    'SELECT trip_id, remote_id FROM cloud_trip_backup_records',
  );
  const remoteTripByLocalId = new Map(tripLinks.map((link) => [link.trip_id, link.remote_id]));

  async function getCheckpoint(collectionId: string): Promise<CollectionCheckpoint | null> {
    return database.getFirstAsync<CollectionCheckpoint>(
      `SELECT collection_id, source_record_id, remote_id,
              last_local_updated_at, last_remote_created_at
       FROM cloud_trip_collection_backup_records WHERE collection_id = ?`,
      collectionId,
    );
  }

  async function saveCheckpoint(
    collection: LocalCollection,
    sourceRecordId: string,
    remoteId: string,
    remoteCreatedAt: string,
  ): Promise<void> {
    await database.runAsync(
      `INSERT INTO cloud_trip_collection_backup_records (
        collection_id, source_record_id, remote_id,
        last_local_updated_at, last_remote_created_at
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(collection_id) DO UPDATE SET
        source_record_id = excluded.source_record_id,
        remote_id = excluded.remote_id,
        last_local_updated_at = excluded.last_local_updated_at,
        last_remote_created_at = excluded.last_remote_created_at`,
      collection.id,
      sourceRecordId,
      remoteId,
      collection.updated_at,
      remoteCreatedAt,
    );
  }

  let backedUpCount = 0;

  for (const collection of collections) {
    const remoteTripId = remoteTripByLocalId.get(collection.trip_id);
    if (!remoteTripId) {
      throw new Error('A collection belongs to a trip that has not been backed up. Back up all trip records first.');
    }

    const sourceRecordId = `${state.device_id}:trip_collection:${collection.id}`;
    const previous = await getCheckpoint(collection.id);
    const { data: remote, error: remoteError } = await supabase
      .from('trip_collections')
      .select('id, source_record_id, trip_id, collection_type, amount_paise, collection_date, notes, created_at, voided_at, void_reason')
      .eq('workspace_id', state.workspace_id)
      .eq('source_record_id', sourceRecordId)
      .maybeSingle();

    if (remoteError) throw collectionBackupError(remoteError.message);
    if (previous && !remote) {
      throw new Error('A previously backed-up collection is missing from the cloud. Backup paused to avoid creating a duplicate.');
    }

    const matchesLocal = remote
      ? remote.trip_id === remoteTripId &&
        remote.collection_type === collection.collection_type &&
        remote.amount_paise === collection.amount_paise &&
        remote.collection_date === collection.collected_at.slice(0, 10) &&
        sameNullable(remote.notes, collection.note) &&
        sameTimestamp(remote.created_at, collection.created_at)
      : false;

    if (remote && !matchesLocal) {
      throw new Error('A cloud collection with this device key has different details. Backup paused to protect the financial record.');
    }

    if (remote && previous) {
      const localChanged = collection.updated_at !== previous.last_local_updated_at;
      const remoteCreatedAtChanged = !sameTimestamp(remote.created_at, previous.last_remote_created_at);
      if (localChanged || remoteCreatedAtChanged) {
        throw new Error('This collection changed after its last backup. Backup paused to protect the receipt history.');
      }
      // A cloud-side void is intentional and is never reversed by mobile backup.
      backedUpCount += 1;
      continue;
    }

    if (remote) {
      // Recover safely if the cloud insert succeeded but saving the local checkpoint failed.
      await saveCheckpoint(collection, sourceRecordId, remote.id, remote.created_at);
      backedUpCount += 1;
      continue;
    }

    const { data: possibleDuplicate, error: duplicateError } = await supabase
      .from('trip_collections')
      .select('id, source_record_id')
      .eq('workspace_id', state.workspace_id)
      .eq('trip_id', remoteTripId)
      .eq('collection_type', collection.collection_type)
      .eq('amount_paise', collection.amount_paise)
      .eq('collection_date', collection.collected_at.slice(0, 10))
      .maybeSingle();
    if (duplicateError) throw collectionBackupError(duplicateError.message);
    if (possibleDuplicate) {
      throw new Error('A cloud collection already matches this trip, amount, type and date. Review the receipt ledger before retrying; no duplicate collection was created.');
    }

    const { data, error } = await supabase.from('trip_collections').insert({
      workspace_id: state.workspace_id,
      trip_id: remoteTripId,
      source_record_id: sourceRecordId,
      collection_type: collection.collection_type,
      amount_paise: collection.amount_paise,
      collection_date: collection.collected_at.slice(0, 10),
      notes: collection.note,
      created_at: collection.created_at,
    }).select('id, created_at').single();

    if (error || !data) throw collectionBackupError(error?.message);
    await saveCheckpoint(collection, sourceRecordId, data.id, data.created_at);
    backedUpCount += 1;
  }

  const backedUpAt = new Date().toISOString();
  await database.runAsync(
    'UPDATE cloud_backup_state SET last_collection_backup_at = ? WHERE id = 1',
    backedUpAt,
  );

  return { collectionsBackedUp: backedUpCount, backedUpAt };
}
