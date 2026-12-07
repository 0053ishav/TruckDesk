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

export interface DatabaseMigration {
  version: number;
  name: string;
  sql: string;
}

/**
 * Keep migrations immutable and append-only. Never edit a migration that may
 * already have run on a user's device; add a new version instead.
 */
export const DATABASE_MIGRATIONS: readonly DatabaseMigration[] = [
  {
    version: 1,
    name: 'truck and driver profiles',
    sql: `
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
    `,
  },
  {
    version: 2,
    name: 'trip and financial record storage',
    sql: `
      CREATE TABLE IF NOT EXISTS trips (
        id TEXT PRIMARY KEY NOT NULL,
        truck_id TEXT NOT NULL REFERENCES trucks(id) ON DELETE RESTRICT,
        driver_id TEXT NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
        origin TEXT NOT NULL CHECK (length(trim(origin)) > 0),
        destination TEXT NOT NULL CHECK (length(trim(destination)) > 0),
        trip_date TEXT NOT NULL,
        agreed_freight_paise INTEGER NOT NULL
          CHECK (typeof(agreed_freight_paise) = 'integer' AND agreed_freight_paise >= 0),
        status TEXT NOT NULL DEFAULT 'in_progress'
          CHECK (status IN ('in_progress', 'completed', 'cancelled')),
        notes TEXT,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_trips_status_date
        ON trips(status, trip_date DESC);

      CREATE INDEX IF NOT EXISTS idx_trips_truck_date
        ON trips(truck_id, trip_date DESC);

      CREATE TABLE IF NOT EXISTS trip_collections (
        id TEXT PRIMARY KEY NOT NULL,
        trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        amount_paise INTEGER NOT NULL CHECK (typeof(amount_paise) = 'integer' AND amount_paise > 0),
        collection_type TEXT NOT NULL
          CHECK (collection_type IN ('advance', 'subsequent')),
        collected_at TEXT NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_trip_collections_trip_date
        ON trip_collections(trip_id, collected_at DESC);

      CREATE TABLE IF NOT EXISTS trip_expenses (
        id TEXT PRIMARY KEY NOT NULL,
        trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
        category TEXT NOT NULL CHECK (
          category IN (
            'diesel',
            'toll',
            'driver_allowance',
            'food',
            'loading_unloading',
            'repair_maintenance',
            'other'
          )
        ),
        incurred_at TEXT NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_trip_expenses_trip_date
        ON trip_expenses(trip_id, incurred_at DESC);

      CREATE TABLE IF NOT EXISTS driver_settlements (
        id TEXT PRIMARY KEY NOT NULL,
        trip_id TEXT NOT NULL UNIQUE REFERENCES trips(id) ON DELETE CASCADE,
        amount_due_paise INTEGER NOT NULL CHECK (typeof(amount_due_paise) = 'integer' AND amount_due_paise >= 0),
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS driver_settlement_payments (
        id TEXT PRIMARY KEY NOT NULL,
        settlement_id TEXT NOT NULL
          REFERENCES driver_settlements(id) ON DELETE CASCADE,
        amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
        paid_at TEXT NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_settlement_payments_settlement_date
        ON driver_settlement_payments(settlement_id, paid_at DESC);
    `,
  },
] as const;

export async function initializeDatabase(database: SQLiteDatabase): Promise<void> {
  await database.execAsync('PRAGMA foreign_keys = ON;');

  const versionRow = await database.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version',
  );
  const currentVersion = versionRow?.user_version ?? 0;
  const latestVersion = DATABASE_MIGRATIONS.at(-1)?.version ?? 0;

  if (currentVersion > latestVersion) {
    throw new Error(
      `Truck Desk database version ${currentVersion} is newer than this app supports.`,
    );
  }

  for (const migration of DATABASE_MIGRATIONS) {
    if (migration.version <= currentVersion) continue;

    await database.withTransactionAsync(async () => {
      await database.execAsync(migration.sql);
      await database.execAsync(`PRAGMA user_version = ${migration.version};`);
    });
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
