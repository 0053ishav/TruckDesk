import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@truck-desk/domain';
import { assertCloudBackupAllowed } from './cloud-backup-safety.ts';

type TruckRow = {
  id: string;
  registration_number: string;
  nickname: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  is_active: number;
};

type DriverRow = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
};

type BackupState = {
  id: 1;
  user_id: string;
  workspace_id: string;
  device_id: string;
  last_backup_at: string | null;
};

type BackupRecord = {
  entity_type: 'vehicle' | 'driver';
  local_id: string;
  source_record_id: string;
  remote_id: string;
  last_local_updated_at: string;
  last_remote_updated_at: string;
};

export type CloudProfileBackupResult = {
  vehicleBackedUp: boolean;
  driversBackedUp: number;
  archivedDriversBackedUp: number;
  backedUpAt: string;
};

function createDeviceId(): string {
  return `mobile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function normalizeRegistration(value: string): string {
  return value.toUpperCase().replace(/[\s-]+/g, '');
}

function sameNullable(left: string | null, right: string | null): boolean {
  return (left ?? null) === (right ?? null);
}

function friendlyError(message: string): Error {
  if (message.includes('vehicles_workspace_source_record_id_key') ||
      message.includes('drivers_workspace_source_record_id_key')) {
    return new Error('This local record is already linked to another device backup. Multi-device merging is not enabled yet.');
  }
  if (message.includes('duplicate key') || message.includes('23505')) {
    return new Error('A matching vehicle or driver already exists in the cloud. Review the web register before retrying.');
  }
  return new Error('Cloud backup could not be completed. Your local records are unchanged; check your connection and retry.');
}

/**
 * Explicit, one-way backup of the local truck and driver register.
 * It never uploads trips or financial records. A device is bound to the first
 * owner account that starts a backup; switching accounts is blocked.
 */
export async function backupTruckProfileToCloud(
  database: SQLiteDatabase,
  supabase: SupabaseClient<Database>,
  userId: string,
  reconciliationToken?: symbol,
): Promise<CloudProfileBackupResult> {
  await assertCloudBackupAllowed(database, reconciliationToken);
  const { data: membership, error: membershipError } = await supabase
    .from('workspace_members')
    .select('workspace_id, role')
    .eq('user_id', userId)
    .eq('role', 'owner')
    .limit(1)
    .maybeSingle();

  if (membershipError || !membership) {
    throw new Error('Your owner workspace could not be verified. Finish account setup and try again.');
  }

  const existingState = await database.getFirstAsync<BackupState>(
    'SELECT id, user_id, workspace_id, device_id, last_backup_at FROM cloud_backup_state WHERE id = 1',
  );

  if (existingState &&
      (existingState.user_id !== userId || existingState.workspace_id !== membership.workspace_id)) {
    throw new Error('This device is linked to a different Truck Desk account. Local data will not be copied into another owner account.');
  }

  const truck = await database.getFirstAsync<TruckRow>(
    `SELECT id, registration_number, nickname, notes, created_at, updated_at, is_active
     FROM trucks WHERE id = 'primary-truck'`,
  );
  if (!truck) throw new Error('Save your truck profile on this device before starting cloud backup.');

  const drivers = await database.getAllAsync<DriverRow>(
    `SELECT id, name, phone, notes, is_active, created_at, updated_at
     FROM drivers ORDER BY created_at ASC`,
  );

  const deviceId = existingState?.device_id ?? createDeviceId();
  if (!existingState) {
    await database.runAsync(
      `INSERT INTO cloud_backup_state (id, user_id, workspace_id, device_id, last_backup_at)
       VALUES (1, ?, ?, ?, NULL)`,
      userId,
      membership.workspace_id,
      deviceId,
    );
  }

  const workspaceId = membership.workspace_id;
  const now = new Date().toISOString();

  async function getPreviousRecord(
    entityType: 'vehicle' | 'driver',
    localId: string,
  ): Promise<BackupRecord | null> {
    return database.getFirstAsync<BackupRecord>(
      `SELECT entity_type, local_id, source_record_id, remote_id,
              last_local_updated_at, last_remote_updated_at
       FROM cloud_backup_records WHERE entity_type = ? AND local_id = ?`,
      entityType,
      localId,
    );
  }

  async function saveBackupRecord(
    entityType: 'vehicle' | 'driver',
    localId: string,
    sourceRecordId: string,
    remoteId: string,
    localUpdatedAt: string,
    remoteUpdatedAt: string,
  ) {
    await database.runAsync(
      `INSERT INTO cloud_backup_records (
        entity_type, local_id, source_record_id, remote_id,
        last_local_updated_at, last_remote_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(entity_type, local_id) DO UPDATE SET
        source_record_id = excluded.source_record_id,
        remote_id = excluded.remote_id,
        last_local_updated_at = excluded.last_local_updated_at,
        last_remote_updated_at = excluded.last_remote_updated_at`,
      entityType,
      localId,
      sourceRecordId,
      remoteId,
      localUpdatedAt,
      remoteUpdatedAt,
    );
  }

  const vehicleSourceId = `${deviceId}:vehicle:${truck.id}`;
  const previousVehicle = await getPreviousRecord('vehicle', truck.id);
  const { data: existingVehicle, error: existingVehicleError } = await supabase
    .from('vehicles')
    .select('id, source_record_id, updated_at, nickname, notes, registration_number_display, archived_at')
    .eq('workspace_id', workspaceId)
    .eq('source_record_id', vehicleSourceId)
    .maybeSingle();

  if (existingVehicleError) throw friendlyError(existingVehicleError.message);

  if (previousVehicle && !existingVehicle) {
    throw new Error('The cloud vehicle linked to this device is missing. Backup paused to avoid creating a duplicate.');
  }

  if (existingVehicle && previousVehicle) {
    const localChanged = truck.updated_at !== previousVehicle.last_local_updated_at;
    const remoteChanged = existingVehicle.updated_at !== previousVehicle.last_remote_updated_at;
    if (remoteChanged) {
      throw new Error(localChanged
        ? 'The vehicle was changed both on this device and in the web register. Backup paused to prevent overwriting either version.'
        : 'The vehicle has newer changes in the web register. Backup paused; review the web record before continuing.');
    }
    if (!localChanged) {
      // No local changes since the last successful backup.
    } else {
      const { data, error } = await supabase.from('vehicles').update({
        registration_number_display: truck.registration_number,
        registration_number_normalized: normalizeRegistration(truck.registration_number),
        nickname: truck.nickname,
        notes: truck.notes,
        archived_at: truck.is_active ? null : truck.updated_at,
        updated_at: now,
      }).eq('id', existingVehicle.id).eq('workspace_id', workspaceId).select('id, updated_at').single();
      if (error || !data) throw friendlyError(error?.message ?? 'vehicle update failed');
      await saveBackupRecord('vehicle', truck.id, vehicleSourceId, data.id, truck.updated_at, data.updated_at);
    }
  } else if (existingVehicle) {
    const matchesLocal = existingVehicle.registration_number_display === truck.registration_number &&
      sameNullable(existingVehicle.nickname, truck.nickname) &&
      sameNullable(existingVehicle.notes, truck.notes) &&
      Boolean(existingVehicle.archived_at) === (truck.is_active === 0);
    if (!matchesLocal) {
      throw new Error('The cloud vehicle key exists but its details differ from this device. Backup paused to prevent overwriting either version.');
    }
    await saveBackupRecord('vehicle', truck.id, vehicleSourceId, existingVehicle.id, truck.updated_at, existingVehicle.updated_at);
  } else {
    const { data: sameRegistration, error: registrationError } = await supabase
      .from('vehicles')
      .select('id')
      .eq('workspace_id', workspaceId)
      .eq('registration_number_normalized', normalizeRegistration(truck.registration_number))
      .maybeSingle();
    if (registrationError) throw friendlyError(registrationError.message);
    if (sameRegistration) {
      throw new Error('This registration number already exists in the web register. Review that record before linking this device.');
    }

    const { data, error } = await supabase.from('vehicles').insert({
      workspace_id: workspaceId,
      source_record_id: vehicleSourceId,
      registration_number_display: truck.registration_number,
      registration_number_normalized: normalizeRegistration(truck.registration_number),
      vehicle_category: 'heavy_commercial',
      nickname: truck.nickname,
      notes: truck.notes,
      archived_at: truck.is_active ? null : truck.updated_at,
      created_at: truck.created_at,
      updated_at: now,
    }).select('id, updated_at').single();
    if (error || !data) throw friendlyError(error?.message ?? 'vehicle insert failed');
    await saveBackupRecord('vehicle', truck.id, vehicleSourceId, data.id, truck.updated_at, data.updated_at);
  }

  const vehicleLink = await getPreviousRecord('vehicle', truck.id);
  if (!vehicleLink) throw new Error('The vehicle backup could not be confirmed.');


  for (const driver of drivers) {
    const sourceRecordId = `${deviceId}:driver:${driver.id}`;
    const previous = await getPreviousRecord('driver', driver.id);
    const { data: remote, error: remoteError } = await supabase
      .from('drivers')
      .select('id, source_record_id, updated_at, name, phone, notes, archived_at')
      .eq('workspace_id', workspaceId)
      .eq('source_record_id', sourceRecordId)
      .maybeSingle();

    if (remoteError) throw friendlyError(remoteError.message);
    if (previous && !remote) {
      throw new Error(`Cloud record for driver ${driver.name} is missing. Backup paused to avoid creating a duplicate.`);
    }
    if (remote && !previous) {
      const matchesLocal = remote.name === driver.name &&
        sameNullable(remote.phone, driver.phone) &&
        sameNullable(remote.notes, driver.notes) &&
        Boolean(remote.archived_at) === (driver.is_active === 0);
      if (!matchesLocal) {
        throw new Error(`The cloud record for driver ${driver.name} differs from this device. Backup paused to prevent overwriting either version.`);
      }
      // Recover safely if the cloud insert succeeded but the local mapping write did not.
      await saveBackupRecord('driver', driver.id, sourceRecordId, remote.id, driver.updated_at, remote.updated_at);
      continue;
    }

    if (remote && previous) {
      const localChanged = driver.updated_at !== previous.last_local_updated_at;
      const remoteChanged = remote.updated_at !== previous.last_remote_updated_at;
      if (remoteChanged) {
        throw new Error(localChanged
          ? `Driver ${driver.name} was changed both on this device and in the web register. Backup paused.`
          : `Driver ${driver.name} has newer changes in the web register. Backup paused.`);
      }
      if (!localChanged) continue;

      const { data, error } = await supabase.from('drivers').update({
        name: driver.name,
        phone: driver.phone,
        notes: driver.notes,
        archived_at: driver.is_active ? null : driver.updated_at,
        updated_at: now,
      }).eq('id', remote.id).eq('workspace_id', workspaceId).select('id, updated_at').single();
      if (error || !data) throw friendlyError(error?.message ?? 'driver update failed');
      await saveBackupRecord('driver', driver.id, sourceRecordId, data.id, driver.updated_at, data.updated_at);
    } else {
      let possibleDuplicateQuery = supabase.from('drivers')
        .select('id')
        .eq('workspace_id', workspaceId)
        .eq('name', driver.name)
        .is('source_record_id', null);
      possibleDuplicateQuery = driver.phone
        ? possibleDuplicateQuery.eq('phone', driver.phone)
        : possibleDuplicateQuery.is('phone', null);
      const { data: possibleDuplicate, error: duplicateError } = await possibleDuplicateQuery.maybeSingle();
      if (duplicateError) throw friendlyError(duplicateError.message);
      if (possibleDuplicate) {
        throw new Error(`A driver matching ${driver.name} already exists in the web register. Review it before backing up to avoid creating a duplicate.`);
      }
      const { data, error } = await supabase.from('drivers').insert({
        workspace_id: workspaceId,
        source_record_id: sourceRecordId,
        name: driver.name,
        phone: driver.phone,
        notes: driver.notes,
        archived_at: driver.is_active ? null : driver.updated_at,
        created_at: driver.created_at,
        updated_at: now,
      }).select('id, updated_at').single();
      if (error || !data) throw friendlyError(error?.message ?? 'driver insert failed');
      await saveBackupRecord('driver', driver.id, sourceRecordId, data.id, driver.updated_at, data.updated_at);
    }
  }

  // Count already-backed-up drivers too, so the result describes the whole register.
  const backedUpDrivers = await database.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) AS count FROM cloud_backup_records WHERE entity_type = 'driver'`,
  );
  const backedUpAt = new Date().toISOString();
  await database.runAsync(
    'UPDATE cloud_backup_state SET last_backup_at = ? WHERE id = 1',
    backedUpAt,
  );

  return {
    vehicleBackedUp: true,
    driversBackedUp: backedUpDrivers?.count ?? 0,
    archivedDriversBackedUp: drivers.filter((driver) => driver.is_active === 0).length,
    backedUpAt,
  };
}
