import type { SQLiteDatabase } from 'expo-sqlite';

export interface TruckDriverProfile {
  truckId: string;
  registrationNumber: string;
  nickname: string | null;
  truckNotes: string | null;
  driverId: string;
  driverName: string;
  driverPhone: string | null;
  driverNotes: string | null;
}

export interface TruckDriverProfileInput {
  registrationNumber: string;
  nickname: string;
  truckNotes: string;
  driverName: string;
  driverPhone: string;
  driverNotes: string;
}

export async function initializeDatabase(database: SQLiteDatabase): Promise<void> {
  const versionRow = await database.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version',
  );
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion > 1) {
    throw new Error(
      `Truck Desk database version ${currentVersion} is newer than this app supports.`,
    );
  }

  if (currentVersion < 1) {
    await database.execAsync(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS trucks (
        id TEXT PRIMARY KEY NOT NULL,
        registration_number TEXT NOT NULL,
        nickname TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS drivers (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        phone TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS truck_driver_assignments (
        id TEXT PRIMARY KEY NOT NULL,
        truck_id TEXT NOT NULL REFERENCES trucks(id) ON DELETE CASCADE,
        driver_id TEXT NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
        assigned_at TEXT NOT NULL,
        ended_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_assignments_active_truck
        ON truck_driver_assignments(truck_id, ended_at);

      PRAGMA user_version = 1;
    `);
  }

  await database.execAsync('PRAGMA foreign_keys = ON;');
}

export async function getTruckDriverProfile(
  database: SQLiteDatabase,
): Promise<TruckDriverProfile | null> {
  return database.getFirstAsync<TruckDriverProfile>(`
    SELECT
      t.id AS truckId,
      t.registration_number AS registrationNumber,
      t.nickname AS nickname,
      t.notes AS truckNotes,
      d.id AS driverId,
      d.name AS driverName,
      d.phone AS driverPhone,
      d.notes AS driverNotes
    FROM trucks t
    LEFT JOIN truck_driver_assignments a
      ON a.truck_id = t.id AND a.ended_at IS NULL
    LEFT JOIN drivers d ON d.id = a.driver_id
    WHERE t.id = 'primary-truck'
    LIMIT 1
  `);
}

export async function saveTruckDriverProfile(
  database: SQLiteDatabase,
  input: TruckDriverProfileInput,
): Promise<void> {
  const now = new Date().toISOString();
  const registrationNumber = input.registrationNumber.trim().toUpperCase();
  const driverName = input.driverName.trim();

  if (!registrationNumber) {
    throw new Error('Enter the truck registration number.');
  }
  if (!driverName) {
    throw new Error('Enter the driver name.');
  }

  await database.withTransactionAsync(async () => {
    await database.runAsync(
      `INSERT INTO trucks (id, registration_number, nickname, notes, created_at, updated_at)
       VALUES ('primary-truck', ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         registration_number = excluded.registration_number,
         nickname = excluded.nickname,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
      registrationNumber,
      input.nickname.trim() || null,
      input.truckNotes.trim() || null,
      now,
      now,
    );

    await database.runAsync(
      `INSERT INTO drivers (id, name, phone, notes, created_at, updated_at)
       VALUES ('primary-driver', ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         phone = excluded.phone,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
      driverName,
      input.driverPhone.trim() || null,
      input.driverNotes.trim() || null,
      now,
      now,
    );

    await database.runAsync(
      `INSERT INTO truck_driver_assignments (id, truck_id, driver_id, assigned_at, ended_at)
       VALUES ('primary-assignment', 'primary-truck', 'primary-driver', ?, NULL)
       ON CONFLICT(id) DO UPDATE SET
         driver_id = excluded.driver_id,
         ended_at = NULL`,
      now,
    );
  });
}
