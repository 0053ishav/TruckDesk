import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@truck-desk/domain';
import { assertCloudBackupAllowed } from './cloud-backup-safety.ts';

type BackupState = {
  user_id: string;
  workspace_id: string;
  device_id: string;
};

type BackupLink = {
  remote_id: string;
};

type LocalTrip = {
  id: string;
  truck_id: string;
  driver_id: string;
  origin: string;
  destination: string;
  trip_date: string;
  agreed_freight_paise: number;
  status: 'in_progress' | 'completed' | 'cancelled';
  notes: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

type TripCheckpoint = {
  trip_id: string;
  source_record_id: string;
  remote_id: string;
  last_local_updated_at: string;
  last_remote_updated_at: string;
};

export type CloudTripBackupResult = {
  tripsBackedUp: number;
  backedUpAt: string;
};

function sameNullable(left: string | null, right: string | null): boolean {
  return (left ?? null) === (right ?? null);
}

function backupError(message?: string): Error {
  if (message?.includes('23505') || message?.includes('duplicate key')) {
    return new Error('A matching trip already exists in the cloud. Backup paused to prevent a duplicate.');
  }
  return new Error('Trip backup could not be completed. Local trip records are unchanged; check your connection and retry.');
}

/**
 * Explicit one-way backup of trip headers only.
 * Collections, expenses and driver settlements are intentionally excluded.
 * Vehicle and driver IDs are resolved through the completed profile backup.
 */
export async function backupTripsToCloud(
  database: SQLiteDatabase,
  supabase: SupabaseClient<Database>,
  userId: string,
  reconciliationToken?: symbol,
): Promise<CloudTripBackupResult> {
  await assertCloudBackupAllowed(database, reconciliationToken);
  const state = await database.getFirstAsync<BackupState>(
    'SELECT user_id, workspace_id, device_id FROM cloud_backup_state WHERE id = 1',
  );
  if (!state) {
    throw new Error('Back up the truck and driver register first. Trip backup needs those cloud links.');
  }
  if (state.user_id !== userId) {
    throw new Error('This device is linked to a different Truck Desk account. Trip backup is blocked.');
  }

  const { data: membership, error: membershipError } = await supabase
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .eq('workspace_id', state.workspace_id)
    .eq('role', 'owner')
    .maybeSingle();
  if (membershipError || !membership) {
    throw new Error('Your owner workspace could not be verified. Trip backup is blocked.');
  }

  const trips = await database.getAllAsync<LocalTrip>(`
    SELECT id, truck_id, driver_id, origin, destination, trip_date,
           agreed_freight_paise, status, notes, completed_at, created_at, updated_at
    FROM trips
    ORDER BY created_at ASC, id ASC
  `);

  if (trips.length === 0) {
    const backedUpAt = new Date().toISOString();
    await database.runAsync(
      'UPDATE cloud_backup_state SET last_trip_backup_at = ? WHERE id = 1',
      backedUpAt,
    );
    return { tripsBackedUp: 0, backedUpAt };
  }

  const vehicleLink = await database.getFirstAsync<BackupLink>(
    "SELECT remote_id FROM cloud_backup_records WHERE entity_type = 'vehicle' AND local_id = ?",
    trips[0].truck_id,
  );
  if (!vehicleLink) {
    throw new Error('The truck is not linked to your cloud workspace. Back up the truck profile first.');
  }

  const driverLinks = new Map<string, string>();
  for (const localDriverId of [...new Set(trips.map((trip) => trip.driver_id))]) {
    const link = await database.getFirstAsync<BackupLink>(
      "SELECT remote_id FROM cloud_backup_records WHERE entity_type = 'driver' AND local_id = ?",
      localDriverId,
    );
    if (!link) {
      throw new Error('A trip driver is not linked to your cloud workspace. Back up the full driver register first.');
    }
    driverLinks.set(localDriverId, link.remote_id);
  }

  async function getCheckpoint(tripId: string): Promise<TripCheckpoint | null> {
    return database.getFirstAsync<TripCheckpoint>(
      `SELECT trip_id, source_record_id, remote_id,
              last_local_updated_at, last_remote_updated_at
       FROM cloud_trip_backup_records WHERE trip_id = ?`,
      tripId,
    );
  }

  async function saveCheckpoint(
    trip: LocalTrip,
    sourceRecordId: string,
    remoteId: string,
    remoteUpdatedAt: string,
  ): Promise<void> {
    await database.runAsync(
      `INSERT INTO cloud_trip_backup_records (
        trip_id, source_record_id, remote_id, last_local_updated_at, last_remote_updated_at
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(trip_id) DO UPDATE SET
        source_record_id = excluded.source_record_id,
        remote_id = excluded.remote_id,
        last_local_updated_at = excluded.last_local_updated_at,
        last_remote_updated_at = excluded.last_remote_updated_at`,
      trip.id,
      sourceRecordId,
      remoteId,
      trip.updated_at,
      remoteUpdatedAt,
    );
  }

  let backedUpCount = 0;
  const now = new Date().toISOString();

  for (const trip of trips) {
    if (trip.truck_id !== trips[0].truck_id) {
      throw new Error('This device has trips for more than one truck. Multi-vehicle trip backup is not enabled yet.');
    }
    const remoteDriverId = driverLinks.get(trip.driver_id);
    if (!remoteDriverId) {
      throw new Error('A trip driver is not linked to the cloud workspace. Back up the driver register first.');
    }

    const sourceRecordId = `${state.device_id}:trip:${trip.id}`;
    const previous = await getCheckpoint(trip.id);
    const { data: remote, error: remoteError } = await supabase
      .from('trips')
      .select('id, source_record_id, updated_at, vehicle_id, driver_id, origin, destination, start_date, agreed_freight_paise, status, notes, completed_at')
      .eq('workspace_id', state.workspace_id)
      .eq('source_record_id', sourceRecordId)
      .maybeSingle();

    if (remoteError) throw backupError(remoteError.message);
    if (previous && !remote) {
      throw new Error('A previously backed-up trip is missing from the cloud. Backup paused to avoid creating a duplicate.');
    }

    if (remote && !previous) {
      const matchesLocal =
        remote.vehicle_id === vehicleLink.remote_id &&
        remote.driver_id === remoteDriverId &&
        remote.origin === trip.origin &&
        remote.destination === trip.destination &&
        remote.start_date === trip.trip_date &&
        remote.agreed_freight_paise === trip.agreed_freight_paise &&
        remote.status === trip.status &&
        sameNullable(remote.notes, trip.notes) &&
        sameNullable(remote.completed_at, trip.completed_at);
      if (!matchesLocal) {
        throw new Error('A cloud trip with this device key has different details. Backup paused to protect both versions.');
      }
      await saveCheckpoint(trip, sourceRecordId, remote.id, remote.updated_at);
      backedUpCount += 1;
      continue;
    }

    if (remote && previous) {
      const localChanged = trip.updated_at !== previous.last_local_updated_at;
      const remoteChanged = remote.updated_at !== previous.last_remote_updated_at;
      if (remoteChanged) {
        throw new Error(localChanged
          ? 'This trip was changed both on this device and in the web workspace. Backup paused to prevent overwriting either version.'
          : 'This trip has newer changes in the web workspace. Backup paused; review the cloud record first.');
      }
      if (localChanged) {
        const { data, error } = await supabase.from('trips').update({
          vehicle_id: vehicleLink.remote_id,
          driver_id: remoteDriverId,
          origin: trip.origin,
          destination: trip.destination,
          start_date: trip.trip_date,
          agreed_freight_paise: trip.agreed_freight_paise,
          status: trip.status,
          notes: trip.notes,
          completed_at: trip.completed_at,
          updated_at: now,
        }).eq('id', remote.id).eq('workspace_id', state.workspace_id)
          .select('id, updated_at').single();
        if (error || !data) throw backupError(error?.message);
        await saveCheckpoint(trip, sourceRecordId, data.id, data.updated_at);
      }
      backedUpCount += 1;
      continue;
    }

    const { data: possibleDuplicate, error: duplicateError } = await supabase
      .from('trips')
      .select('id, source_record_id')
      .eq('workspace_id', state.workspace_id)
      .eq('vehicle_id', vehicleLink.remote_id)
      .eq('driver_id', remoteDriverId)
      .eq('origin', trip.origin)
      .eq('destination', trip.destination)
      .eq('start_date', trip.trip_date)
      .eq('agreed_freight_paise', trip.agreed_freight_paise)
      .maybeSingle();
    if (duplicateError) throw backupError(duplicateError.message);
    if (possibleDuplicate) {
      throw new Error('A cloud trip already has the same vehicle, driver, route, date and freight. Review and link that record manually before retrying; a duplicate trip was not created.');
    }

    const { data, error } = await supabase.from('trips').insert({
      workspace_id: state.workspace_id,
      source_record_id: sourceRecordId,
      vehicle_id: vehicleLink.remote_id,
      driver_id: remoteDriverId,
      origin: trip.origin,
      destination: trip.destination,
      start_date: trip.trip_date,
      agreed_freight_paise: trip.agreed_freight_paise,
      status: trip.status,
      notes: trip.notes,
      completed_at: trip.completed_at,
      created_at: trip.created_at,
      updated_at: now,
    }).select('id, updated_at').single();
    if (error || !data) throw backupError(error?.message);
    await saveCheckpoint(trip, sourceRecordId, data.id, data.updated_at);
    backedUpCount += 1;
  }

  const backedUpAt = new Date().toISOString();
  await database.runAsync(
    'UPDATE cloud_backup_state SET last_trip_backup_at = ? WHERE id = 1',
    backedUpAt,
  );

  return { tripsBackedUp: backedUpCount, backedUpAt };
}
