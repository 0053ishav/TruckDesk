import type { SQLiteDatabase } from 'expo-sqlite';
import type { CurrencyCode } from '@truck-desk/domain';

const SUPPORTED_TRIP_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'CAD', 'AUD', 'JPY', 'BHD', 'KWD'] as const;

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

export interface DriverRecord {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
}

export interface CreateDriverInput {
  name: string;
  phone: string;
  notes: string;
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
  {
    version: 3,
    name: 'enforce integer paise for trip expenses',
    sql: `
      CREATE TRIGGER IF NOT EXISTS trg_trip_expenses_integer_amount_insert
      BEFORE INSERT ON trip_expenses
      WHEN typeof(NEW.amount_paise) != 'integer' OR NEW.amount_paise <= 0
      BEGIN
        SELECT RAISE(ABORT, 'trip expense amount must be a positive integer number of paise');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_trip_expenses_integer_amount_update
      BEFORE UPDATE OF amount_paise ON trip_expenses
      WHEN typeof(NEW.amount_paise) != 'integer' OR NEW.amount_paise <= 0
      BEGIN
        SELECT RAISE(ABORT, 'trip expense amount must be a positive integer number of paise');
      END;
    `,
  },

  {
    version: 4,
    name: 'enforce integer paise and payment limits for driver settlements',
    sql: `
      CREATE TRIGGER IF NOT EXISTS trg_driver_settlements_due_insert
      BEFORE INSERT ON driver_settlements
      WHEN typeof(NEW.amount_due_paise) != 'integer'
        OR NEW.amount_due_paise < 0
      BEGIN
        SELECT RAISE(ABORT, 'driver settlement due must be a non-negative integer number of paise');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_driver_settlements_due_update
      BEFORE UPDATE OF amount_due_paise ON driver_settlements
      WHEN typeof(NEW.amount_due_paise) != 'integer'
        OR NEW.amount_due_paise < 0
        OR NEW.amount_due_paise < COALESCE((
          SELECT SUM(amount_paise)
          FROM driver_settlement_payments
          WHERE settlement_id = OLD.id
        ), 0)
      BEGIN
        SELECT RAISE(ABORT, 'driver settlement due cannot be below payments already recorded');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_driver_settlement_payments_amount_insert
      BEFORE INSERT ON driver_settlement_payments
      WHEN typeof(NEW.amount_paise) != 'integer'
        OR NEW.amount_paise <= 0
        OR COALESCE((
          SELECT SUM(amount_paise)
          FROM driver_settlement_payments
          WHERE settlement_id = NEW.settlement_id
        ), 0) + NEW.amount_paise > COALESCE((
          SELECT amount_due_paise
          FROM driver_settlements
          WHERE id = NEW.settlement_id
        ), -1)
      BEGIN
        SELECT RAISE(ABORT, 'driver payment must be positive integer paise and cannot exceed amount due');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_driver_settlement_payments_amount_update
      BEFORE UPDATE OF amount_paise, settlement_id ON driver_settlement_payments
      WHEN typeof(NEW.amount_paise) != 'integer'
        OR NEW.amount_paise <= 0
        OR COALESCE((
          SELECT SUM(amount_paise)
          FROM driver_settlement_payments
          WHERE settlement_id = NEW.settlement_id AND id != OLD.id
        ), 0) + NEW.amount_paise > COALESCE((
          SELECT amount_due_paise
          FROM driver_settlements
          WHERE id = NEW.settlement_id
        ), -1)
      BEGIN
        SELECT RAISE(ABORT, 'driver payment must be positive integer paise and cannot exceed amount due');
      END;
    `,
  },
  {
    version: 5,
    name: 'archive drivers without removing trip history',
    sql: `
      ALTER TABLE drivers ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1));
      CREATE INDEX IF NOT EXISTS idx_drivers_active_name
        ON drivers(is_active, name COLLATE NOCASE);
    `,
  },
  {
    version: 6,
    name: 'account-bound cloud profile backup state',
    sql: `
      CREATE TABLE cloud_backup_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        user_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        last_backup_at TEXT
      );

      CREATE TABLE cloud_backup_records (
        entity_type TEXT NOT NULL CHECK (entity_type IN ('vehicle', 'driver')),
        local_id TEXT NOT NULL,
        source_record_id TEXT NOT NULL,
        remote_id TEXT NOT NULL,
        last_local_updated_at TEXT NOT NULL,
        last_remote_updated_at TEXT NOT NULL,
        PRIMARY KEY (entity_type, local_id),
        UNIQUE (source_record_id),
        UNIQUE (entity_type, remote_id)
      );
    `,
  },
  {
    version: 7,
    name: 'trip cloud backup checkpoints',
    sql: `
      ALTER TABLE cloud_backup_state ADD COLUMN last_trip_backup_at TEXT;

      CREATE TABLE cloud_trip_backup_records (
        trip_id TEXT PRIMARY KEY NOT NULL,
        source_record_id TEXT NOT NULL UNIQUE,
        remote_id TEXT NOT NULL UNIQUE,
        last_local_updated_at TEXT NOT NULL,
        last_remote_updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 8,
    name: 'freight collection cloud backup checkpoints',
    sql: `
      ALTER TABLE cloud_backup_state ADD COLUMN last_collection_backup_at TEXT;

      CREATE TABLE cloud_trip_collection_backup_records (
        collection_id TEXT PRIMARY KEY NOT NULL,
        source_record_id TEXT NOT NULL UNIQUE,
        remote_id TEXT NOT NULL UNIQUE,
        last_local_updated_at TEXT NOT NULL,
        last_remote_created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 9,
    name: 'trip expense cloud backup checkpoints',
    sql: `
      ALTER TABLE cloud_backup_state ADD COLUMN last_expense_backup_at TEXT;

      CREATE TABLE cloud_trip_expense_backup_records (
        expense_id TEXT PRIMARY KEY NOT NULL,
        source_record_id TEXT NOT NULL UNIQUE,
        remote_id TEXT NOT NULL UNIQUE,
        last_local_updated_at TEXT NOT NULL,
        last_remote_created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 10,
    name: 'driver settlement and payment cloud backup checkpoints',
    sql: `
      ALTER TABLE cloud_backup_state ADD COLUMN last_driver_settlement_backup_at TEXT;

      CREATE TABLE cloud_driver_settlement_backup_records (
        settlement_id TEXT PRIMARY KEY NOT NULL,
        source_record_id TEXT NOT NULL UNIQUE,
        remote_id TEXT NOT NULL UNIQUE,
        last_local_updated_at TEXT NOT NULL,
        last_remote_created_at TEXT NOT NULL
      );

      CREATE TABLE cloud_driver_settlement_payment_backup_records (
        payment_id TEXT PRIMARY KEY NOT NULL,
        source_record_id TEXT NOT NULL UNIQUE,
        remote_id TEXT NOT NULL UNIQUE,
        last_local_created_at TEXT NOT NULL,
        last_remote_created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 11,
    name: 'restore reconciliation safety marker',
    sql: `
      CREATE TABLE app_safety_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        restore_requires_cloud_reconciliation INTEGER NOT NULL DEFAULT 0
          CHECK (restore_requires_cloud_reconciliation IN (0, 1))
      );

      INSERT OR IGNORE INTO app_safety_state (id, restore_requires_cloud_reconciliation)
      VALUES (1, 0);
    `,
  },
  {
    version: 12,
    name: 'restore source device provenance',
    sql: `
      ALTER TABLE app_safety_state ADD COLUMN restore_source_device_id TEXT;
    `,
  },
  {
    version: 13,
    name: 'durable local sync outbox and pull cursor',
    sql: `
      CREATE TABLE sync_runtime_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        suppress_outbox INTEGER NOT NULL DEFAULT 0 CHECK (suppress_outbox IN (0, 1)),
        last_pull_cursor TEXT,
        last_successful_sync_at TEXT
      );

      INSERT OR IGNORE INTO sync_runtime_state (id, suppress_outbox)
      VALUES (1, 0);

      CREATE TABLE sync_outbox (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT NOT NULL UNIQUE,
        entity_type TEXT NOT NULL CHECK (entity_type IN (
          'truck', 'driver', 'truck_driver_assignment', 'trip',
          'trip_collection', 'trip_expense', 'driver_settlement',
          'driver_settlement_payment'
        )),
        record_id TEXT NOT NULL,
        operation TEXT NOT NULL CHECK (operation IN ('insert', 'update', 'delete')),
        payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
        created_at TEXT NOT NULL,
        delivered_at TEXT,
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        last_error TEXT
      );

      CREATE INDEX idx_sync_outbox_pending
        ON sync_outbox(sequence) WHERE delivered_at IS NULL;
      CREATE INDEX idx_sync_outbox_record
        ON sync_outbox(entity_type, record_id, sequence);
    `,
  },

  {
    version: 14,
    name: 'workspace change inbox and workspace binding',
    sql: `
      ALTER TABLE sync_runtime_state ADD COLUMN sync_workspace_id TEXT;

      CREATE TABLE sync_inbox (
        workspace_id TEXT NOT NULL,
        revision TEXT NOT NULL,
        table_name TEXT NOT NULL CHECK (table_name IN (
          'vehicles', 'drivers', 'vehicle_driver_assignments', 'trips',
          'trip_collections', 'expenses', 'driver_settlements',
          'driver_settlement_payments'
        )),
        record_id TEXT NOT NULL,
        operation TEXT NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
        payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
        change_created_at TEXT NOT NULL,
        received_at TEXT NOT NULL,
        applied_at TEXT,
        last_error TEXT,
        PRIMARY KEY (workspace_id, revision)
      );

      CREATE INDEX idx_sync_inbox_pending
        ON sync_inbox(workspace_id, revision) WHERE applied_at IS NULL;
    `,
  },
{
  version: 15,
  name: 'automatic two-way sync identity and financial void history',
  sql: `
    CREATE TABLE sync_record_mappings (
      workspace_id TEXT NOT NULL,
      entity_type TEXT NOT NULL CHECK (entity_type IN (
        'vehicle', 'driver', 'assignment', 'trip', 'collection',
        'expense', 'settlement', 'payment'
      )),
      local_id TEXT NOT NULL,
      remote_id TEXT NOT NULL,
      last_local_updated_at TEXT NOT NULL,
      last_remote_updated_at TEXT NOT NULL,
      PRIMARY KEY (workspace_id, entity_type, local_id),
      UNIQUE (workspace_id, entity_type, remote_id)
    );

    ALTER TABLE trip_collections ADD COLUMN voided_at TEXT;
    ALTER TABLE trip_collections ADD COLUMN void_reason TEXT;
    ALTER TABLE trip_expenses ADD COLUMN voided_at TEXT;
    ALTER TABLE trip_expenses ADD COLUMN void_reason TEXT;

    -- Rebuild the settlement ledgers so voided obligations remain in history
    -- while a later replacement settlement can be recorded for the same trip.
    ALTER TABLE driver_settlement_payments RENAME TO driver_settlement_payments_v14;
    ALTER TABLE driver_settlements RENAME TO driver_settlements_v14;

    CREATE TABLE driver_settlements (
      id TEXT PRIMARY KEY NOT NULL,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      amount_due_paise INTEGER NOT NULL CHECK (typeof(amount_due_paise) = 'integer' AND amount_due_paise >= 0),
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      voided_at TEXT,
      void_reason TEXT
    );

    CREATE TABLE driver_settlement_payments (
      id TEXT PRIMARY KEY NOT NULL,
      settlement_id TEXT NOT NULL REFERENCES driver_settlements(id) ON DELETE CASCADE,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      paid_at TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL,
      voided_at TEXT,
      void_reason TEXT
    );

    INSERT INTO driver_settlements (id, trip_id, amount_due_paise, note, created_at, updated_at)
      SELECT id, trip_id, amount_due_paise, note, created_at, updated_at
        FROM driver_settlements_v14;
    INSERT INTO driver_settlement_payments (id, settlement_id, amount_paise, paid_at, note, created_at)
      SELECT id, settlement_id, amount_paise, paid_at, note, created_at
        FROM driver_settlement_payments_v14;

    DROP TABLE driver_settlement_payments_v14;
    DROP TABLE driver_settlements_v14;

    CREATE UNIQUE INDEX idx_driver_settlements_one_active_per_trip
      ON driver_settlements(trip_id) WHERE voided_at IS NULL;
    CREATE INDEX idx_settlement_payments_settlement_date
      ON driver_settlement_payments(settlement_id, paid_at DESC);

    DROP TRIGGER IF EXISTS trg_driver_settlements_due_insert;
    CREATE TRIGGER trg_driver_settlements_due_insert
    BEFORE INSERT ON driver_settlements
    WHEN COALESCE((SELECT suppress_outbox FROM sync_runtime_state WHERE id = 1), 0) = 0
      AND (typeof(NEW.amount_due_paise) != 'integer' OR NEW.amount_due_paise < 0)
    BEGIN
      SELECT RAISE(ABORT, 'driver settlement due must be a non-negative integer number of paise');
    END;

    DROP TRIGGER IF EXISTS trg_driver_settlements_due_update;
    CREATE TRIGGER trg_driver_settlements_due_update
    BEFORE UPDATE OF amount_due_paise ON driver_settlements
    WHEN COALESCE((SELECT suppress_outbox FROM sync_runtime_state WHERE id = 1), 0) = 0
      AND (typeof(NEW.amount_due_paise) != 'integer'
      OR NEW.amount_due_paise < 0
      OR NEW.amount_due_paise < COALESCE((
        SELECT SUM(amount_paise) FROM driver_settlement_payments
        WHERE settlement_id = OLD.id AND voided_at IS NULL
      ), 0))
    BEGIN
      SELECT RAISE(ABORT, 'driver settlement due cannot be below payments already recorded');
    END;

    DROP TRIGGER IF EXISTS trg_driver_settlement_payments_amount_insert;
    CREATE TRIGGER trg_driver_settlement_payments_amount_insert
    BEFORE INSERT ON driver_settlement_payments
    WHEN COALESCE((SELECT suppress_outbox FROM sync_runtime_state WHERE id = 1), 0) = 0
      AND (typeof(NEW.amount_paise) != 'integer'
      OR NEW.amount_paise <= 0
      OR COALESCE((
        SELECT SUM(amount_paise) FROM driver_settlement_payments
        WHERE settlement_id = NEW.settlement_id AND voided_at IS NULL
      ), 0) + NEW.amount_paise > COALESCE((
        SELECT amount_due_paise FROM driver_settlements
        WHERE id = NEW.settlement_id AND voided_at IS NULL
      ), -1))
    BEGIN
      SELECT RAISE(ABORT, 'driver payment must be positive integer paise and cannot exceed amount due');
    END;

    DROP TRIGGER IF EXISTS trg_driver_settlement_payments_amount_update;
    CREATE TRIGGER trg_driver_settlement_payments_amount_update
    BEFORE UPDATE OF amount_paise, settlement_id ON driver_settlement_payments
    WHEN COALESCE((SELECT suppress_outbox FROM sync_runtime_state WHERE id = 1), 0) = 0
      AND (typeof(NEW.amount_paise) != 'integer'
      OR NEW.amount_paise <= 0
      OR COALESCE((
        SELECT SUM(amount_paise) FROM driver_settlement_payments
        WHERE settlement_id = NEW.settlement_id AND id != OLD.id AND voided_at IS NULL
      ), 0) + NEW.amount_paise > COALESCE((
        SELECT amount_due_paise FROM driver_settlements
        WHERE id = NEW.settlement_id AND voided_at IS NULL
      ), -1))
    BEGIN
      SELECT RAISE(ABORT, 'driver payment must be positive integer paise and cannot exceed active amount due');
    END;
  `,
},
{
  version: 16,
  name: 'mirror cloud vehicle archive state',
  sql: `
    ALTER TABLE trucks ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1
      CHECK (is_active IN (0, 1));
    DROP TRIGGER IF EXISTS trg_sync_outbox_trucks_insert;
    DROP TRIGGER IF EXISTS trg_sync_outbox_trucks_update;
    DROP TRIGGER IF EXISTS trg_sync_outbox_trucks_delete;
  `,
},
  {
    version: 17,
    name: 'store currency on each trip',
    sql: `
      ALTER TABLE trips ADD COLUMN currency_code TEXT NOT NULL DEFAULT 'INR'
        CHECK (currency_code IN ('INR','USD','EUR','GBP','AED','SAR','CAD','AUD','JPY','BHD','KWD'));
      DROP TRIGGER IF EXISTS trg_sync_outbox_trips_insert;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trips_update;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trips_delete;
    `,
  },
  {
    version: 18,
    name: 'preserve concurrent sync conflict snapshots',
    sql: `
      CREATE TABLE sync_conflicts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        workspace_id TEXT NOT NULL,
        entity_type TEXT NOT NULL CHECK (entity_type IN (
          'vehicle', 'driver', 'assignment', 'trip', 'collection',
          'expense', 'settlement', 'payment'
        )),
        record_id TEXT NOT NULL,
        local_updated_at TEXT NOT NULL,
        remote_updated_at TEXT NOT NULL,
        local_payload_json TEXT NOT NULL CHECK (json_valid(local_payload_json)),
        remote_payload_json TEXT NOT NULL CHECK (json_valid(remote_payload_json)),
        detected_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
        resolution TEXT,
        resolved_at TEXT,
        UNIQUE (workspace_id, entity_type, record_id, local_updated_at, remote_updated_at)
      );

      CREATE INDEX idx_sync_conflicts_open
        ON sync_conflicts(workspace_id, detected_at DESC)
        WHERE status = 'open';
    `,
  },
  {
    version: 19,
    name: 'persist trip status independently from trip date',
    sql: `
      ALTER TABLE trips ADD COLUMN status_override TEXT NOT NULL DEFAULT 'in_progress'
        CHECK (status_override IN ('scheduled', 'in_progress', 'completed', 'cancelled'));
      UPDATE trips SET status_override = CASE
        WHEN status = 'completed' THEN 'completed'
        WHEN status = 'cancelled' THEN 'cancelled'
        WHEN trip_date > date('now', 'localtime') THEN 'scheduled'
        ELSE 'in_progress' END;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trips_insert;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trips_update;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trips_delete;
    `,
  },
  {
    version: 20,
    name: 'recoverable deletion for trips and financial records',
    sql: `
      ALTER TABLE trips ADD COLUMN deleted_at TEXT;
      ALTER TABLE trip_collections ADD COLUMN deleted_at TEXT;
      ALTER TABLE trip_expenses ADD COLUMN deleted_at TEXT;
      ALTER TABLE driver_settlements ADD COLUMN deleted_at TEXT;
      ALTER TABLE driver_settlement_payments ADD COLUMN deleted_at TEXT;
      CREATE INDEX idx_trips_deleted_at ON trips(deleted_at);
      CREATE INDEX idx_collections_deleted_at ON trip_collections(deleted_at);
      CREATE INDEX idx_expenses_deleted_at ON trip_expenses(deleted_at);
      CREATE INDEX idx_settlements_deleted_at ON driver_settlements(deleted_at);
      CREATE INDEX idx_settlement_payments_deleted_at ON driver_settlement_payments(deleted_at);
      DROP INDEX IF EXISTS idx_driver_settlements_one_active_per_trip;
      CREATE UNIQUE INDEX idx_driver_settlements_one_active_per_trip
        ON driver_settlements(trip_id)
        WHERE voided_at IS NULL AND deleted_at IS NULL;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trips_insert;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trips_update;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trips_delete;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trip_collections_insert;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trip_collections_update;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trip_collections_delete;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trip_expenses_insert;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trip_expenses_update;
      DROP TRIGGER IF EXISTS trg_sync_outbox_trip_expenses_delete;
      DROP TRIGGER IF EXISTS trg_sync_outbox_driver_settlements_insert;
      DROP TRIGGER IF EXISTS trg_sync_outbox_driver_settlements_update;
      DROP TRIGGER IF EXISTS trg_sync_outbox_driver_settlements_delete;
      DROP TRIGGER IF EXISTS trg_sync_outbox_driver_settlement_payments_insert;
      DROP TRIGGER IF EXISTS trg_sync_outbox_driver_settlement_payments_update;
      DROP TRIGGER IF EXISTS trg_sync_outbox_driver_settlement_payments_delete;
    `,
  },
  {
    version: 21,
    name: 'authoritative cloud versions and local sync checkpoints',
    sql: `
      ALTER TABLE sync_record_mappings ADD COLUMN last_remote_version INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sync_record_mappings ADD COLUMN last_local_outbox_sequence INTEGER NOT NULL DEFAULT 0;
      UPDATE sync_record_mappings
         SET last_local_outbox_sequence = COALESCE((
           SELECT MAX(o.sequence)
             FROM sync_outbox o
            WHERE o.record_id = sync_record_mappings.local_id
              AND o.delivered_at IS NOT NULL
              AND o.entity_type = CASE sync_record_mappings.entity_type
                WHEN 'vehicle' THEN 'truck'
                WHEN 'driver' THEN 'driver'
                WHEN 'assignment' THEN 'truck_driver_assignment'
                WHEN 'trip' THEN 'trip'
                WHEN 'collection' THEN 'trip_collection'
                WHEN 'expense' THEN 'trip_expense'
                WHEN 'settlement' THEN 'driver_settlement'
                WHEN 'payment' THEN 'driver_settlement_payment'
              END
         ), 0);
    `,
  },
] as const;

const SYNC_OUTBOX_TABLES = [
  { table: 'trucks', entity: 'truck', columns: ['id', 'registration_number', 'nickname', 'notes', 'created_at', 'updated_at', 'is_active'] },
  { table: 'drivers', entity: 'driver', columns: ['id', 'name', 'phone', 'notes', 'created_at', 'updated_at', 'is_active'] },
  { table: 'truck_driver_assignments', entity: 'truck_driver_assignment', columns: ['id', 'truck_id', 'driver_id', 'assigned_at', 'ended_at'] },
  { table: 'trips', entity: 'trip', columns: ['id', 'truck_id', 'driver_id', 'origin', 'destination', 'trip_date', 'agreed_freight_paise', 'currency_code', 'status', 'status_override', 'notes', 'completed_at', 'created_at', 'updated_at', 'deleted_at'] },
  { table: 'trip_collections', entity: 'trip_collection', columns: ['id', 'trip_id', 'amount_paise', 'collection_type', 'collected_at', 'note', 'created_at', 'updated_at', 'voided_at', 'void_reason', 'deleted_at'] },
  { table: 'trip_expenses', entity: 'trip_expense', columns: ['id', 'trip_id', 'amount_paise', 'category', 'incurred_at', 'note', 'created_at', 'updated_at', 'voided_at', 'void_reason', 'deleted_at'] },
  { table: 'driver_settlements', entity: 'driver_settlement', columns: ['id', 'trip_id', 'amount_due_paise', 'note', 'created_at', 'updated_at', 'voided_at', 'void_reason', 'deleted_at'] },
  { table: 'driver_settlement_payments', entity: 'driver_settlement_payment', columns: ['id', 'settlement_id', 'amount_paise', 'paid_at', 'note', 'created_at', 'voided_at', 'void_reason', 'deleted_at'] },
] as const;

async function installSyncOutboxTriggers(database: SQLiteDatabase): Promise<void> {
  for (const item of SYNC_OUTBOX_TABLES) {
    const columns = item.columns;
    const newPayload = columns.map((column) => `'${column}', NEW.${column}`).join(', ');
    const oldPayload = columns.map((column) => `'${column}', OLD.${column}`).join(', ');
    for (const operation of ['insert', 'update', 'delete'] as const) {
      const row = operation === 'delete' ? 'OLD' : 'NEW';
      const payload = operation === 'delete' ? oldPayload : newPayload;
      const trigger = `trg_sync_outbox_${item.table}_${operation}`;
      await database.execAsync(`
        CREATE TRIGGER IF NOT EXISTS ${trigger}
        AFTER ${operation.toUpperCase()} ON ${item.table}
        WHEN COALESCE((SELECT suppress_outbox FROM sync_runtime_state WHERE id = 1), 0) = 0
        BEGIN
          INSERT INTO sync_outbox (
            event_id, entity_type, record_id, operation, payload_json, created_at
          ) VALUES (
            lower(hex(randomblob(16))),
            '${item.entity}',
            ${row}.id,
            '${operation}',
            json_object(${payload}),
            strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          );
        END;
      `);
    }
  }
}

export interface PendingSyncChange {
  sequence: number;
  event_id: string;
  entity_type: string;
  record_id: string;
  operation: 'insert' | 'update' | 'delete';
  payload_json: string;
  created_at: string;
  attempts: number;
  last_error: string | null;
}

export interface LocalSyncStatus {
  pendingUploads: number;
  pendingDownloads: number;
  failedUploads: number;
  failedDownloads: number;
  lastSuccessfulSyncAt: string | null;
  latestUploadError: string | null;
  latestUploadEntityType: string | null;
}

export async function getLocalSyncStatus(database: SQLiteDatabase): Promise<LocalSyncStatus> {
  const row = await database.getFirstAsync<LocalSyncStatus>(`
    SELECT
      (SELECT COUNT(*) FROM sync_outbox WHERE delivered_at IS NULL) AS pendingUploads,
      (SELECT COUNT(*) FROM sync_inbox
        WHERE workspace_id = (SELECT sync_workspace_id FROM sync_runtime_state WHERE id = 1)
          AND applied_at IS NULL) AS pendingDownloads,
      (SELECT COUNT(*) FROM sync_outbox WHERE delivered_at IS NULL AND attempts > 0) AS failedUploads,
      (SELECT COUNT(*) FROM sync_inbox
        WHERE workspace_id = (SELECT sync_workspace_id FROM sync_runtime_state WHERE id = 1)
          AND applied_at IS NULL AND last_error IS NOT NULL) AS failedDownloads,
      (SELECT last_successful_sync_at FROM sync_runtime_state WHERE id = 1) AS lastSuccessfulSyncAt,
      (SELECT last_error FROM sync_outbox WHERE delivered_at IS NULL AND last_error IS NOT NULL ORDER BY sequence ASC LIMIT 1) AS latestUploadError,
      (SELECT entity_type FROM sync_outbox WHERE delivered_at IS NULL AND last_error IS NOT NULL ORDER BY sequence ASC LIMIT 1) AS latestUploadEntityType
  `);
  return {
    pendingUploads: Number(row?.pendingUploads ?? 0),
    pendingDownloads: Number(row?.pendingDownloads ?? 0),
    failedUploads: Number(row?.failedUploads ?? 0),
    failedDownloads: Number(row?.failedDownloads ?? 0),
    lastSuccessfulSyncAt: row?.lastSuccessfulSyncAt ?? null,
    latestUploadError: row?.latestUploadError ?? null,
    latestUploadEntityType: row?.latestUploadEntityType ?? null,
  };
}

export interface SyncConflictRecord {
  id: number;
  workspace_id: string;
  entity_type: string;
  record_id: string;
  local_updated_at: string;
  remote_updated_at: string;
  local_payload_json: string;
  remote_payload_json: string;
  detected_at: string;
  status: 'open' | 'resolved';
  resolution: string | null;
  resolved_at: string | null;
}

/** Returns unresolved conflict snapshots for internal diagnostics; reconciliation is automatic and never owner-managed. */
export async function listOpenSyncConflicts(
  database: SQLiteDatabase,
  workspaceId: string,
  limit = 100,
): Promise<SyncConflictRecord[]> {
  if (!workspaceId.trim()) throw new Error('A workspace is required to inspect sync conflicts.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error('Sync conflict page size must be between 1 and 500.');
  }
  return database.getAllAsync<SyncConflictRecord>(
    `SELECT id, workspace_id, entity_type, record_id, local_updated_at, remote_updated_at,
            local_payload_json, remote_payload_json, detected_at, status, resolution, resolved_at
       FROM sync_conflicts
      WHERE workspace_id = ? AND status = 'open'
      ORDER BY detected_at DESC, id DESC
      LIMIT ?`,
    workspaceId,
    limit,
  );
}

export async function listPendingSyncChanges(
  database: SQLiteDatabase,
  limit = 100,
): Promise<PendingSyncChange[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error('Sync queue page size must be between 1 and 500.');
  }
  return database.getAllAsync<PendingSyncChange>(
    `SELECT sequence, event_id, entity_type, record_id, operation,
            payload_json, created_at, attempts, last_error
     FROM sync_outbox
     WHERE delivered_at IS NULL
     ORDER BY sequence ASC
     LIMIT ?`,
    limit,
  );
}

export async function markSyncChangesDelivered(
  database: SQLiteDatabase,
  eventIds: string[],
  deliveredAt = new Date().toISOString(),
): Promise<void> {
  if (eventIds.length === 0) return;
  const placeholders = eventIds.map(() => '?').join(', ');
  await database.runAsync(
    `UPDATE sync_outbox SET delivered_at = ?, last_error = NULL
     WHERE event_id IN (${placeholders}) AND delivered_at IS NULL`,
    deliveredAt,
    ...eventIds,
  );
}

export async function recordSyncChangeFailure(
  database: SQLiteDatabase,
  eventId: string,
  message: string,
): Promise<void> {
  await database.runAsync(
    `UPDATE sync_outbox
     SET attempts = attempts + 1, last_error = ?
     WHERE event_id = ? AND delivered_at IS NULL`,
    message.slice(0, 1000),
    eventId,
  );
}

export async function setSyncOutboxSuppressed(
  database: SQLiteDatabase,
  suppressed: boolean,
): Promise<void> {
  await database.runAsync(
    'UPDATE sync_runtime_state SET suppress_outbox = ? WHERE id = 1',
    suppressed ? 1 : 0,
  );
}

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

  await installSyncOutboxTriggers(database);
  await database.execAsync('PRAGMA foreign_keys = ON;');
}

export async function listDrivers(database: SQLiteDatabase): Promise<DriverRecord[]> {
  return database.getAllAsync<DriverRecord>(`
    SELECT id, name, phone, notes
    FROM drivers
    WHERE is_active = 1
    ORDER BY created_at ASC, name COLLATE NOCASE ASC
  `);
}

export async function createDriver(
  database: SQLiteDatabase,
  input: CreateDriverInput,
): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('Enter the driver name.');

  const id = createRecordId('driver');
  const now = new Date().toISOString();
  await database.runAsync(
    `INSERT INTO drivers (id, name, phone, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    id,
    name,
    input.phone.trim() || null,
    input.notes.trim() || null,
    now,
    now,
  );
  return id;
}

export async function updateDriver(
  database: SQLiteDatabase,
  driverId: string,
  input: CreateDriverInput,
): Promise<void> {
  const name = input.name.trim();
  if (!name) throw new Error('Enter the driver name.');

  const result = await database.runAsync(
    `UPDATE drivers
     SET name = ?, phone = ?, notes = ?, updated_at = ?, is_active = 1
     WHERE id = ?`,
    name,
    input.phone.trim() || null,
    input.notes.trim() || null,
    new Date().toISOString(),
    driverId,
  );
  if (result.changes === 0) throw new Error('Driver not found. Refresh the profile and try again.');
}

/** Remove a driver from selection without deleting trip or assignment history. */
export async function archiveDriver(
  database: SQLiteDatabase,
  driverId: string,
): Promise<void> {
  const activeAssignment = await database.getFirstAsync<{ id: string }>(
    'SELECT id FROM truck_driver_assignments WHERE driver_id = ? AND ended_at IS NULL LIMIT 1',
    driverId,
  );
  if (activeAssignment) {
    throw new Error('This is the truck’s current primary driver. Edit the details instead; remove is disabled until the driver is no longer assigned.');
  }
  const result = await database.runAsync(
    'UPDATE drivers SET is_active = 0, updated_at = ? WHERE id = ? AND is_active = 1',
    new Date().toISOString(),
    driverId,
  );
  if (result.changes === 0) throw new Error('Driver not found or already removed.');
}

export async function getTruckDriverProfile(
  database: SQLiteDatabase,
): Promise<TruckDriverProfile | null> {
  const truckColumns = await database.getAllAsync<{ name: string }>('PRAGMA table_info(trucks)');
  const activeFilter = truckColumns.some((column) => column.name === 'is_active')
    ? 'AND t.is_active = 1'
    : '';
  return (await database.getFirstAsync<TruckDriverProfile>(`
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
    WHERE t.id = 'primary-truck' ${activeFilter}
    LIMIT 1
  `)) ?? null;
}

export async function saveTruckDriverProfile(
  database: SQLiteDatabase,
  input: TruckDriverProfileInput,
): Promise<void> {
  const now = new Date().toISOString();
  const registrationNumber = input.registrationNumber.trim().toUpperCase();
  const driverName = input.driverName.trim();

  if (!registrationNumber) throw new Error('Enter the truck registration number.');
  if (!driverName) throw new Error('Enter the driver name.');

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

    const truckColumns = await database.getAllAsync<{ name: string }>('PRAGMA table_info(trucks)');
    if (truckColumns.some((column) => column.name === 'is_active')) {
      await database.runAsync("UPDATE trucks SET is_active = 1 WHERE id = 'primary-truck'");
    }

    const currentAssignment = await database.getFirstAsync<{
      id: string;
      driverId: string;
    }>(
      `SELECT id, driver_id AS driverId
       FROM truck_driver_assignments
       WHERE truck_id = 'primary-truck' AND ended_at IS NULL
       ORDER BY assigned_at DESC
       LIMIT 1`,
    );

    if (currentAssignment) {
      await database.runAsync(
        `UPDATE drivers
         SET name = ?, phone = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
        driverName,
        input.driverPhone.trim() || null,
        input.driverNotes.trim() || null,
        now,
        currentAssignment.driverId,
      );
      return;
    }

    const existingPrimaryDriver = await database.getFirstAsync<{ id: string }>(
      "SELECT id FROM drivers WHERE id = 'primary-driver'",
    );
    const driverId = existingPrimaryDriver ? createRecordId('driver') : 'primary-driver';
    const existingPrimaryAssignment = await database.getFirstAsync<{ id: string }>(
      "SELECT id FROM truck_driver_assignments WHERE id = 'primary-assignment'",
    );
    const assignmentId = existingPrimaryAssignment ? createRecordId('assignment') : 'primary-assignment';

    await database.runAsync(
      `INSERT INTO drivers (id, name, phone, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      driverId,
      driverName,
      input.driverPhone.trim() || null,
      input.driverNotes.trim() || null,
      now,
      now,
    );

    await database.runAsync(
      `INSERT INTO truck_driver_assignments (id, truck_id, driver_id, assigned_at, ended_at)
       VALUES (?, 'primary-truck', ?, ?, NULL)`,
      assignmentId,
      driverId,
      now,
    );
  });
}


export type TripStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';

export interface TripRecord {
  id: string;
  driverId: string;
  driverName: string;
  origin: string;
  destination: string;
  tripDate: string;
  agreedFreightPaise: number;
  currencyCode: CurrencyCode;
  status: TripStatus;
  notes: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sequenceNumber?: number;
}

export function formatTripNumber(sequenceNumber?: number): string {
  return sequenceNumber == null ? '#---' : `#${String(sequenceNumber).padStart(3, '0')}`;
}

export interface CreateTripInput {
  driverId?: string;
  origin: string;
  destination: string;
  tripDate: string;
  agreedFreightPaise: number;
  currencyCode?: CurrencyCode;
  notes: string;
  status?: TripStatus;
}

function createRecordId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function listTrips(
  database: SQLiteDatabase,
  completedLimit?: number,
  completedOffset = 0,
): Promise<TripRecord[]> {
  const paginated = completedLimit !== undefined;
  if (paginated && (!Number.isInteger(completedLimit) || completedLimit <= 0)) {
    throw new Error('Trip history page size must be a positive integer.');
  }
  if (!Number.isInteger(completedOffset) || completedOffset < 0) {
    throw new Error('Trip history offset must be a non-negative integer.');
  }

  return database.getAllAsync<TripRecord>(`
    WITH ranked_trips AS (
      SELECT
        t.*,
        ROW_NUMBER() OVER (ORDER BY t.created_at ASC, t.id ASC) AS sequenceNumber
      FROM trips t
      WHERE t.deleted_at IS NULL
    )
    SELECT
      t.id,
      t.driver_id AS driverId,
      d.name AS driverName,
      t.origin,
      t.destination,
      t.trip_date AS tripDate,
      t.agreed_freight_paise AS agreedFreightPaise,
      t.currency_code AS currencyCode,
      t.status_override AS status,
      t.notes,
      t.completed_at AS completedAt,
      t.created_at AS createdAt,
      t.updated_at AS updatedAt,
      t.sequenceNumber
    FROM ranked_trips t
    JOIN drivers d ON d.id = t.driver_id
    ${paginated ? `WHERE t.status_override IN ('in_progress', 'scheduled') OR t.id IN (
      SELECT id
      FROM trips
      WHERE status_override = 'completed'
      ORDER BY trip_date DESC, created_at DESC, id DESC
      LIMIT ? OFFSET ?
    )` : ''}
    ORDER BY
      CASE
        WHEN t.status_override = 'in_progress' THEN 0
        WHEN t.status_override = 'scheduled' THEN 1
        ELSE 2
      END,
      t.trip_date DESC,
      t.created_at DESC,
      t.id DESC
  `, ...(paginated ? [completedLimit!, completedOffset] : []));
}

export async function countCompletedTrips(database: SQLiteDatabase): Promise<number> {
  const result = await database.getFirstAsync<{ total: number }>(
    "SELECT COUNT(*) AS total FROM trips WHERE status_override = 'completed' AND deleted_at IS NULL",
  );
  return result?.total ?? 0;
}

export async function createTrip(
  database: SQLiteDatabase,
  input: CreateTripInput,
): Promise<string> {
  const origin = input.origin.trim();
  const destination = input.destination.trim();
  const tripDate = input.tripDate.trim();

  if (!origin) throw new Error('Enter the trip origin.');
  if (!destination) throw new Error('Enter the trip destination.');
  const parsedTripDate = new Date(`${tripDate}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(tripDate) ||
    Number.isNaN(parsedTripDate.getTime()) ||
    parsedTripDate.toISOString().slice(0, 10) !== tripDate
  ) {
    throw new Error('Enter a valid trip date.');
  }
  const currencyCode = input.currencyCode ?? 'INR';
  if (!SUPPORTED_TRIP_CURRENCIES.includes(currencyCode)) throw new Error('Choose a supported trip currency.');
  if (!Number.isSafeInteger(input.agreedFreightPaise) || input.agreedFreightPaise < 0) {
    throw new Error('Enter a valid freight amount.');
  }

  const profile = await getTruckDriverProfile(database);
  if (!profile?.truckId || !profile.driverId) {
    throw new Error('Save the truck and assigned driver profile before creating a trip.');
  }
  const driverId = input.driverId?.trim() || profile.driverId;
  const selectedDriver = await database.getFirstAsync<{ id: string }>(
    'SELECT id FROM drivers WHERE id = ?',
    driverId,
  );
  if (!selectedDriver) throw new Error('Choose a driver saved in the truck profile.');

  const id = createRecordId('trip');
  const now = new Date().toISOString();

  const tripColumns = await database.getAllAsync<{ name: string }>('PRAGMA table_info(trips)');
  const supportsTripCurrency = tripColumns.some((column) => column.name === 'currency_code');
  if (supportsTripCurrency) {
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, currency_code, status, status_override, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_progress',
        CASE WHEN ? > date('now', 'localtime') THEN 'scheduled' ELSE 'in_progress' END, ?, ?, ?)`,
      id, profile.truckId, driverId, origin, destination, tripDate,
      input.agreedFreightPaise, currencyCode, tripDate, input.notes.trim() || null, now, now,
    );
  } else {
    if (currencyCode !== 'INR') throw new Error('Update Truck Desk before creating a non-INR trip.');
    await database.runAsync(
      `INSERT INTO trips (
        id, truck_id, driver_id, origin, destination, trip_date,
        agreed_freight_paise, status, status_override, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress',
        CASE WHEN ? > date('now', 'localtime') THEN 'scheduled' ELSE 'in_progress' END, ?, ?, ?)`,
      id, profile.truckId, driverId, origin, destination, tripDate,
      input.agreedFreightPaise, tripDate, input.notes.trim() || null, now, now,
    );
  }

  return id;
}

export async function updateTrip(
  database: SQLiteDatabase,
  tripId: string,
  input: CreateTripInput,
): Promise<void> {
  const origin = input.origin.trim();
  const destination = input.destination.trim();
  const tripDate = input.tripDate.trim();

  if (!origin) throw new Error('Enter the trip origin.');
  if (!destination) throw new Error('Enter the trip destination.');
  const parsedTripDate = new Date(`${tripDate}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(tripDate) ||
    Number.isNaN(parsedTripDate.getTime()) ||
    parsedTripDate.toISOString().slice(0, 10) !== tripDate
  ) {
    throw new Error('Enter a valid trip date.');
  }
  if (!Number.isSafeInteger(input.agreedFreightPaise) || input.agreedFreightPaise < 0) {
    throw new Error('Enter a valid freight amount.');
  }

  const existingTrip = await database.getFirstAsync<{ id: string; status_override: TripStatus; completed_at: string | null }>(
    'SELECT id, status_override, completed_at FROM trips WHERE id = ? AND deleted_at IS NULL',
    tripId,
  );
  if (!existingTrip) throw new Error('Trip not found. Refresh the trip list and try again.');

  const driverId = input.driverId?.trim();
  if (!driverId) throw new Error('Choose a driver saved in the truck profile.');
  const selectedDriver = await database.getFirstAsync<{ id: string }>(
    'SELECT id FROM drivers WHERE id = ?',
    driverId,
  );
  if (!selectedDriver) throw new Error('Choose a driver saved in the truck profile.');

  const nextStatus = input.status ?? existingTrip.status_override;
  if (!['scheduled', 'in_progress', 'completed'].includes(nextStatus)) {
    throw new Error('Choose a valid trip status.');
  }
  const now = new Date().toISOString();
  const result = await database.runAsync(
    `UPDATE trips
     SET driver_id = ?, origin = ?, destination = ?, trip_date = ?,
         agreed_freight_paise = ?, notes = ?, status = ?, status_override = ?,
         completed_at = ?, updated_at = ?
     WHERE id = ?`,
    driverId, origin, destination, tripDate, input.agreedFreightPaise,
    input.notes.trim() || null,
    nextStatus === 'completed' ? 'completed' : 'in_progress',
    nextStatus,
    nextStatus === 'completed' ? (existingTrip.completed_at ?? now) : null,
    now, tripId,
  );
  if (result.changes === 0) {
    throw new Error('Trip was not updated. Refresh the trip list and try again.');
  }
}

export async function completeTrip(
  database: SQLiteDatabase,
  tripId: string,
): Promise<void> {
  const now = new Date().toISOString();
  const result = await database.runAsync(
    `UPDATE trips
     SET status = 'completed', status_override = 'completed', completed_at = ?, updated_at = ?
     WHERE id = ? AND status = 'in_progress' AND deleted_at IS NULL`,
    now,
    now,
    tripId,
  );

  if (result.changes === 0) {
    throw new Error('This trip is no longer in progress. Refresh the trip list and try again.');
  }
}


export type TripCollectionType = 'advance' | 'subsequent';

export interface TripCollectionRecord {
  id: string;
  tripId: string;
  amountPaise: number;
  collectionType: TripCollectionType;
  collectionDate: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTripCollectionInput {
  amountPaise: number;
  collectionType: TripCollectionType;
  collectionDate: string;
  note: string;
}

function isValidCalendarDate(value: string): boolean {
  if (value.length !== 10 || value[4] !== '-' || value[7] !== '-') return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function supportsFinancialVoidFields(database: SQLiteDatabase): Promise<boolean> {
  const version = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return (version?.user_version ?? 0) >= 15;
}

export async function listTripCollections(
  database: SQLiteDatabase,
): Promise<TripCollectionRecord[]> {
  const hasVoids = await supportsFinancialVoidFields(database);
  return database.getAllAsync<TripCollectionRecord>(`
    SELECT
      id,
      trip_id AS tripId,
      amount_paise AS amountPaise,
      collection_type AS collectionType,
      collected_at AS collectionDate,
      note,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM trip_collections
    WHERE deleted_at IS NULL ${hasVoids ? 'AND voided_at IS NULL' : ''}
    ORDER BY collected_at DESC, created_at DESC
  `);
}

export async function createTripCollection(
  database: SQLiteDatabase,
  tripId: string,
  input: CreateTripCollectionInput,
): Promise<string> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error('Enter a collection amount greater than zero.');
  }
  if (input.collectionType !== 'advance' && input.collectionType !== 'subsequent') {
    throw new Error('Choose advance or subsequent collection.');
  }
  const collectionDate = input.collectionDate.trim();
  if (!isValidCalendarDate(collectionDate)) {
    throw new Error('Enter a valid collection date.');
  }

  const trip = await database.getFirstAsync<{ id: string }>(
    'SELECT id FROM trips WHERE id = ? AND deleted_at IS NULL',
    tripId,
  );
  if (!trip) throw new Error('Trip not found. Refresh the trip list and try again.');

  const id = createRecordId('collection');
  const now = new Date().toISOString();
  await database.runAsync(
    `INSERT INTO trip_collections (
      id, trip_id, amount_paise, collection_type, collected_at, note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    tripId,
    input.amountPaise,
    input.collectionType,
    collectionDate,
    input.note.trim() || null,
    now,
    now,
  );
  return id;
}

export async function updateTripCollection(
  database: SQLiteDatabase,
  collectionId: string,
  input: CreateTripCollectionInput,
): Promise<void> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error('Enter a collection amount greater than zero.');
  }
  if (input.collectionType !== 'advance' && input.collectionType !== 'subsequent') {
    throw new Error('Choose advance or subsequent collection.');
  }
  const collectionDate = input.collectionDate.trim();
  if (!isValidCalendarDate(collectionDate)) {
    throw new Error('Enter a valid collection date.');
  }
  const hasVoids = await supportsFinancialVoidFields(database);
  const result = await database.runAsync(
    `UPDATE trip_collections
     SET amount_paise = ?, collection_type = ?, collected_at = ?, note = ?, updated_at = ?
     WHERE id = ? AND deleted_at IS NULL ${hasVoids ? 'AND voided_at IS NULL' : ''}`,
    input.amountPaise,
    input.collectionType,
    collectionDate,
    input.note.trim() || null,
    new Date().toISOString(),
    collectionId,
  );
  if (result.changes === 0) {
    throw new Error('Collection not found. Refresh the trip and try again.');
  }
}


export type TripExpenseCategory =
  | 'diesel'
  | 'toll'
  | 'driver_allowance'
  | 'food'
  | 'loading_unloading'
  | 'repair_maintenance'
  | 'other';

export interface TripExpenseRecord {
  id: string;
  tripId: string;
  amountPaise: number;
  category: TripExpenseCategory;
  expenseDate: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TripExpenseInput {
  amountPaise: number;
  category: TripExpenseCategory;
  expenseDate: string;
  note: string;
}

const TRIP_EXPENSE_CATEGORIES: readonly TripExpenseCategory[] = [
  'diesel',
  'toll',
  'driver_allowance',
  'food',
  'loading_unloading',
  'repair_maintenance',
  'other',
];

function validateTripExpenseInput(input: TripExpenseInput): void {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error('Enter an expense amount greater than zero, with up to two decimal places.');
  }
  if (!TRIP_EXPENSE_CATEGORIES.includes(input.category)) {
    throw new Error('Choose a valid expense category.');
  }
  if (!isValidCalendarDate(input.expenseDate.trim())) {
    throw new Error('Enter a valid expense date.');
  }
}

export async function listTripExpenses(
  database: SQLiteDatabase,
  tripId?: string,
): Promise<TripExpenseRecord[]> {
  const hasVoids = await supportsFinancialVoidFields(database);
  const sql = `
    SELECT
      id,
      trip_id AS tripId,
      amount_paise AS amountPaise,
      category,
      incurred_at AS expenseDate,
      note,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM trip_expenses
    WHERE deleted_at IS NULL ${hasVoids ? 'AND voided_at IS NULL' : ''} ${tripId ? 'AND trip_id = ?' : ''}
    ORDER BY incurred_at DESC, created_at DESC
  `;
  return tripId
    ? database.getAllAsync<TripExpenseRecord>(sql, tripId)
    : database.getAllAsync<TripExpenseRecord>(sql);
}

async function assertTripExists(database: SQLiteDatabase, tripId: string): Promise<void> {
  const trip = await database.getFirstAsync<{ id: string }>(
    'SELECT id FROM trips WHERE id = ? AND deleted_at IS NULL',
    tripId,
  );
  if (!trip) throw new Error('Trip not found. Refresh the trip list and try again.');
}

export async function createTripExpense(
  database: SQLiteDatabase,
  tripId: string,
  input: TripExpenseInput,
): Promise<string> {
  validateTripExpenseInput(input);
  await assertTripExists(database, tripId);

  const id = createRecordId('expense');
  const now = new Date().toISOString();
  await database.runAsync(
    `INSERT INTO trip_expenses (
      id, trip_id, amount_paise, category, incurred_at, note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    tripId,
    input.amountPaise,
    input.category,
    input.expenseDate.trim(),
    input.note.trim() || null,
    now,
    now,
  );
  return id;
}

export async function updateTripExpense(
  database: SQLiteDatabase,
  expenseId: string,
  input: TripExpenseInput,
): Promise<void> {
  validateTripExpenseInput(input);
  const hasVoids = await supportsFinancialVoidFields(database);
  const now = new Date().toISOString();
  const result = await database.runAsync(
    `UPDATE trip_expenses
     SET amount_paise = ?, category = ?, incurred_at = ?, note = ?, updated_at = ?
     WHERE id = ? AND deleted_at IS NULL ${hasVoids ? 'AND voided_at IS NULL' : ''}`,
    input.amountPaise,
    input.category,
    input.expenseDate.trim(),
    input.note.trim() || null,
    now,
    expenseId,
  );
  if (result.changes === 0) {
    throw new Error('Expense not found. Refresh the expense list and try again.');
  }
}

export async function deleteTripExpense(
  database: SQLiteDatabase,
  expenseId: string,
): Promise<void> {
  const now = new Date().toISOString();
  const result = await database.runAsync(
    'UPDATE trip_expenses SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL AND voided_at IS NULL',
    now, now, expenseId,
  );
  if (result.changes === 0) {
    throw new Error('Expense not found. Refresh the expense list and try again.');
  }
}


export interface DriverSettlementRecord {
  id: string;
  tripId: string;
  amountDuePaise: number;
  totalPaidPaise: number;
  outstandingPaise: number;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DriverSettlementPaymentRecord {
  id: string;
  settlementId: string;
  amountPaise: number;
  paidDate: string;
  note: string | null;
  createdAt: string;
}

export interface DriverSettlementInput {
  amountDuePaise: number;
  note: string;
}

export interface DriverSettlementPaymentInput {
  amountPaise: number;
  paidDate: string;
  note: string;
}

export async function listDriverSettlements(
  database: SQLiteDatabase,
): Promise<DriverSettlementRecord[]> {
  const hasVoids = await supportsFinancialVoidFields(database);
  return database.getAllAsync<DriverSettlementRecord>(`
    SELECT
      s.id,
      s.trip_id AS tripId,
      s.amount_due_paise AS amountDuePaise,
      COALESCE(SUM(p.amount_paise), 0) AS totalPaidPaise,
      MAX(0, s.amount_due_paise - COALESCE(SUM(p.amount_paise), 0)) AS outstandingPaise,
      s.note,
      s.created_at AS createdAt,
      s.updated_at AS updatedAt
    FROM driver_settlements s
    LEFT JOIN driver_settlement_payments p ON p.settlement_id = s.id AND p.deleted_at IS NULL ${hasVoids ? 'AND p.voided_at IS NULL' : ''}
    WHERE s.deleted_at IS NULL ${hasVoids ? 'AND s.voided_at IS NULL' : ''}
    GROUP BY s.id
    ORDER BY s.created_at DESC
  `);
}

export async function listDriverSettlementPayments(
  database: SQLiteDatabase,
  settlementId?: string,
): Promise<DriverSettlementPaymentRecord[]> {
  const hasVoids = await supportsFinancialVoidFields(database);
  const sql = `
    SELECT
      id,
      settlement_id AS settlementId,
      amount_paise AS amountPaise,
      paid_at AS paidDate,
      note,
      created_at AS createdAt
    FROM driver_settlement_payments
    WHERE deleted_at IS NULL ${hasVoids ? 'AND voided_at IS NULL' : ''} ${settlementId ? 'AND settlement_id = ?' : ''}
    ORDER BY paid_at DESC, created_at DESC
  `;
  return settlementId
    ? database.getAllAsync<DriverSettlementPaymentRecord>(sql, settlementId)
    : database.getAllAsync<DriverSettlementPaymentRecord>(sql);
}

export async function saveDriverSettlement(
  database: SQLiteDatabase,
  tripId: string,
  input: DriverSettlementInput,
): Promise<string> {
  if (!Number.isSafeInteger(input.amountDuePaise) || input.amountDuePaise < 0) {
    throw new Error('Enter a valid driver payment due in rupees.');
  }
  await assertTripExists(database, tripId);
  const hasVoids = await supportsFinancialVoidFields(database);
  const existing = await database.getFirstAsync<{ id: string }>(
    `SELECT id FROM driver_settlements WHERE trip_id = ? AND deleted_at IS NULL ${hasVoids ? 'AND voided_at IS NULL' : ''}`,
    tripId,
  );
  const now = new Date().toISOString();
  if (existing) {
    await database.runAsync(
      'UPDATE driver_settlements SET amount_due_paise = ?, note = ?, updated_at = ? WHERE id = ?',
      input.amountDuePaise,
      input.note.trim() || null,
      now,
      existing.id,
    );
    return existing.id;
  }

  const id = createRecordId('settlement');
  await database.runAsync(
    `INSERT INTO driver_settlements (
      id, trip_id, amount_due_paise, note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    id,
    tripId,
    input.amountDuePaise,
    input.note.trim() || null,
    now,
    now,
  );
  return id;
}

export async function createDriverSettlementPayment(
  database: SQLiteDatabase,
  settlementId: string,
  input: DriverSettlementPaymentInput,
): Promise<string> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error('Enter a driver payment greater than zero, using up to two decimal places.');
  }
  const paidDate = input.paidDate.trim();
  if (!isValidCalendarDate(paidDate)) {
    throw new Error('Enter a valid driver payment date.');
  }
  const hasVoids = await supportsFinancialVoidFields(database);
  const settlement = await database.getFirstAsync<{ id: string; amountDuePaise: number }>(
    `SELECT id, amount_due_paise AS amountDuePaise FROM driver_settlements WHERE id = ? AND deleted_at IS NULL ${hasVoids ? 'AND voided_at IS NULL' : ''}`,
    settlementId,
  );
  if (!settlement) throw new Error('Driver settlement not found. Refresh the trip and try again.');

  const paid = await database.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(amount_paise), 0) AS total FROM driver_settlement_payments WHERE settlement_id = ? AND deleted_at IS NULL ${hasVoids ? 'AND voided_at IS NULL' : ''}`,
    settlementId,
  );
  const outstanding = settlement.amountDuePaise - (paid?.total ?? 0);
  if (input.amountPaise > outstanding) {
    throw new Error('This payment is greater than the outstanding driver payment due.');
  }

  const id = createRecordId('driver-payment');
  const now = new Date().toISOString();
  await database.runAsync(
    `INSERT INTO driver_settlement_payments (
      id, settlement_id, amount_paise, paid_at, note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    id,
    settlementId,
    input.amountPaise,
    paidDate,
    input.note.trim() || null,
    now,
  );
  return id;
}



export type DeletedItemType = 'trip' | 'collection' | 'expense' | 'settlement' | 'payment';

export interface DeletedItemRecord {
  id: string;
  type: DeletedItemType;
  title: string;
  subtitle: string;
  deletedAt: string;
  amountPaise: number | null;
  currencyCode: CurrencyCode;
  linkedCount: number;
  tripNumber: number | null;
}

export async function listDeletedItems(database: SQLiteDatabase): Promise<DeletedItemRecord[]> {
  return database.getAllAsync<DeletedItemRecord>(`
    SELECT * FROM (
      SELECT
        t.id,
        'trip' AS type,
        t.origin || ' → ' || t.destination AS title,
        'Trip and linked records' AS subtitle,
        t.deleted_at AS deletedAt,
        t.agreed_freight_paise AS amountPaise,
        t.currency_code AS currencyCode,
        (SELECT COUNT(*) + 1 FROM trips earlier WHERE earlier.created_at < t.created_at OR (earlier.created_at = t.created_at AND earlier.id < t.id)) AS tripNumber,
        (SELECT COUNT(*) FROM trip_collections c WHERE c.trip_id = t.id AND c.deleted_at = t.deleted_at) +
        (SELECT COUNT(*) FROM trip_expenses e WHERE e.trip_id = t.id AND e.deleted_at = t.deleted_at) +
        (SELECT COUNT(*) FROM driver_settlements s WHERE s.trip_id = t.id AND s.deleted_at = t.deleted_at) +
        (SELECT COUNT(*) FROM driver_settlement_payments p
          JOIN driver_settlements s ON s.id = p.settlement_id
          WHERE s.trip_id = t.id AND p.deleted_at = t.deleted_at) AS linkedCount
      FROM trips t
      WHERE t.deleted_at IS NOT NULL

      UNION ALL

      SELECT
        c.id, 'collection', 'Freight collection',
        t.origin || ' → ' || t.destination || ' · ' || c.collection_type,
        c.deleted_at, c.amount_paise, t.currency_code, 0, NULL
      FROM trip_collections c
      JOIN trips t ON t.id = c.trip_id
      WHERE c.deleted_at IS NOT NULL
        AND (t.deleted_at IS NULL OR t.deleted_at != c.deleted_at)

      UNION ALL

      SELECT
        e.id, 'expense', 'Expense · ' || replace(e.category, '_', ' '),
        t.origin || ' → ' || t.destination || ' · ' || e.incurred_at,
        e.deleted_at, e.amount_paise, t.currency_code, 0, NULL
      FROM trip_expenses e
      JOIN trips t ON t.id = e.trip_id
      WHERE e.deleted_at IS NOT NULL
        AND (t.deleted_at IS NULL OR t.deleted_at != e.deleted_at)

      UNION ALL

      SELECT
        s.id, 'settlement', 'Driver settlement',
        t.origin || ' → ' || t.destination,
        s.deleted_at, s.amount_due_paise, t.currency_code,
        0,
        (SELECT COUNT(*) FROM driver_settlement_payments p
          WHERE p.settlement_id = s.id AND p.deleted_at = s.deleted_at)
      FROM driver_settlements s
      JOIN trips t ON t.id = s.trip_id
      WHERE s.deleted_at IS NOT NULL
        AND (t.deleted_at IS NULL OR t.deleted_at != s.deleted_at)

      UNION ALL

      SELECT
        p.id, 'payment', 'Driver payment',
        t.origin || ' → ' || t.destination || ' · ' || p.paid_at,
        p.deleted_at, p.amount_paise, t.currency_code, 0, NULL
      FROM driver_settlement_payments p
      JOIN driver_settlements s ON s.id = p.settlement_id
      JOIN trips t ON t.id = s.trip_id
      WHERE p.deleted_at IS NOT NULL
        AND (s.deleted_at IS NULL OR s.deleted_at != p.deleted_at)
        AND (t.deleted_at IS NULL OR t.deleted_at != p.deleted_at)
    )
    ORDER BY deletedAt DESC, type ASC, title COLLATE NOCASE ASC
  `);
}

export async function softDeleteTrip(database: SQLiteDatabase, tripId: string): Promise<void> {
  await database.withExclusiveTransactionAsync(async (transaction) => {
    const trip = await transaction.getFirstAsync<{ id: string }>(
      'SELECT id FROM trips WHERE id = ? AND deleted_at IS NULL',
      tripId,
    );
    if (!trip) throw new Error('Trip not found or already deleted.');

    const latestChildDeletion = await transaction.getFirstAsync<{ deleted_at: string | null }>(
      `SELECT MAX(deleted_at) AS deleted_at FROM (
         SELECT deleted_at FROM trip_collections WHERE trip_id = ? AND deleted_at IS NOT NULL
         UNION ALL
         SELECT deleted_at FROM trip_expenses WHERE trip_id = ? AND deleted_at IS NOT NULL
         UNION ALL
         SELECT deleted_at FROM driver_settlements WHERE trip_id = ? AND deleted_at IS NOT NULL
         UNION ALL
         SELECT p.deleted_at FROM driver_settlement_payments p
         JOIN driver_settlements s ON s.id = p.settlement_id
         WHERE s.trip_id = ? AND p.deleted_at IS NOT NULL
       )`,
      tripId, tripId, tripId, tripId,
    );
    const latestChildTime = latestChildDeletion?.deleted_at ? Date.parse(latestChildDeletion.deleted_at) : Number.NaN;
    const now = new Date(Math.max(Date.now(), Number.isFinite(latestChildTime) ? latestChildTime + 1 : 0)).toISOString();

    await transaction.runAsync(
      'UPDATE trips SET deleted_at = ?, updated_at = ? WHERE id = ?',
      now,
      now,
      tripId,
    );
    await transaction.runAsync(
      'UPDATE trip_collections SET deleted_at = ?, updated_at = ? WHERE trip_id = ? AND deleted_at IS NULL',
      now,
      now,
      tripId,
    );
    await transaction.runAsync(
      'UPDATE trip_expenses SET deleted_at = ?, updated_at = ? WHERE trip_id = ? AND deleted_at IS NULL',
      now,
      now,
      tripId,
    );
    await transaction.runAsync(
      'UPDATE driver_settlements SET deleted_at = ?, updated_at = ? WHERE trip_id = ? AND deleted_at IS NULL',
      now,
      now,
      tripId,
    );
    await transaction.runAsync(
      `UPDATE driver_settlement_payments
       SET deleted_at = ?
       WHERE settlement_id IN (SELECT id FROM driver_settlements WHERE trip_id = ?)
         AND deleted_at IS NULL`,
      now,
      tripId,
    );
  });
}

export async function softDeleteTripCollection(database: SQLiteDatabase, collectionId: string): Promise<void> {
  const now = new Date().toISOString();
  const result = await database.runAsync(
    'UPDATE trip_collections SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL AND voided_at IS NULL',
    now,
    now,
    collectionId,
  );
  if (result.changes === 0) throw new Error('Collection not found or already deleted.');
}

export async function softDeleteDriverSettlement(database: SQLiteDatabase, settlementId: string): Promise<void> {
  await database.withExclusiveTransactionAsync(async (transaction) => {
    const settlement = await transaction.getFirstAsync<{ id: string }>(
      'SELECT id FROM driver_settlements WHERE id = ? AND deleted_at IS NULL AND voided_at IS NULL',
      settlementId,
    );
    if (!settlement) throw new Error('Driver settlement not found or already deleted.');

    const latestPaymentDeletion = await transaction.getFirstAsync<{ deleted_at: string | null }>(
      'SELECT MAX(deleted_at) AS deleted_at FROM driver_settlement_payments WHERE settlement_id = ? AND deleted_at IS NOT NULL',
      settlementId,
    );
    const latestPaymentTime = latestPaymentDeletion?.deleted_at ? Date.parse(latestPaymentDeletion.deleted_at) : Number.NaN;
    const now = new Date(Math.max(Date.now(), Number.isFinite(latestPaymentTime) ? latestPaymentTime + 1 : 0)).toISOString();

    await transaction.runAsync(
      'UPDATE driver_settlements SET deleted_at = ?, updated_at = ? WHERE id = ?',
      now,
      now,
      settlementId,
    );
    await transaction.runAsync(
      'UPDATE driver_settlement_payments SET deleted_at = ? WHERE settlement_id = ? AND deleted_at IS NULL',
      now,
      settlementId,
    );
  });
}

export async function softDeleteDriverSettlementPayment(database: SQLiteDatabase, paymentId: string): Promise<void> {
  const now = new Date().toISOString();
  const result = await database.runAsync(
    'UPDATE driver_settlement_payments SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL AND voided_at IS NULL',
    now,
    paymentId,
  );
  if (result.changes === 0) throw new Error('Driver payment not found or already deleted.');
}

export async function restoreDeletedItem(
  database: SQLiteDatabase,
  type: DeletedItemType,
  id: string,
): Promise<void> {
  const now = new Date().toISOString();

  await database.withExclusiveTransactionAsync(async (transaction) => {
    if (type === 'trip') {
      const trip = await transaction.getFirstAsync<{ deleted_at: string }>(
        'SELECT deleted_at FROM trips WHERE id = ? AND deleted_at IS NOT NULL',
        id,
      );
      if (!trip) throw new Error('Deleted trip not found.');

      const activeSettlement = await transaction.getFirstAsync<{ id: string }>(
        'SELECT id FROM driver_settlements WHERE trip_id = ? AND deleted_at IS NULL AND voided_at IS NULL LIMIT 1',
        id,
      );
      const restoringSettlement = await transaction.getFirstAsync<{ id: string }>(
        'SELECT id FROM driver_settlements WHERE trip_id = ? AND deleted_at = ? AND voided_at IS NULL LIMIT 1',
        id,
        trip.deleted_at,
      );
      if (activeSettlement && restoringSettlement) {
        throw new Error('A different active driver settlement exists for this trip. Delete it before restoring the trip.');
      }

      await transaction.runAsync(
        'UPDATE trips SET deleted_at = NULL, updated_at = ? WHERE id = ?',
        now,
        id,
      );
      await transaction.runAsync(
        'UPDATE trip_collections SET deleted_at = NULL, updated_at = ? WHERE trip_id = ? AND deleted_at = ?',
        now,
        id,
        trip.deleted_at,
      );
      await transaction.runAsync(
        'UPDATE trip_expenses SET deleted_at = NULL, updated_at = ? WHERE trip_id = ? AND deleted_at = ?',
        now,
        id,
        trip.deleted_at,
      );
      await transaction.runAsync(
        'UPDATE driver_settlements SET deleted_at = NULL, updated_at = ? WHERE trip_id = ? AND deleted_at = ?',
        now,
        id,
        trip.deleted_at,
      );
      await transaction.runAsync(
        `UPDATE driver_settlement_payments SET deleted_at = NULL
         WHERE settlement_id IN (SELECT id FROM driver_settlements WHERE trip_id = ?)
           AND deleted_at = ?`,
        id,
        trip.deleted_at,
      );
      return;
    }

    if (type === 'settlement') {
      const settlement = await transaction.getFirstAsync<{ deleted_at: string }>(
        'SELECT deleted_at FROM driver_settlements WHERE id = ? AND deleted_at IS NOT NULL',
        id,
      );
      if (!settlement) throw new Error('Deleted settlement not found.');

      const parentTrip = await transaction.getFirstAsync<{ id: string }>(
        'SELECT id FROM trips WHERE id = (SELECT trip_id FROM driver_settlements WHERE id = ?) AND deleted_at IS NULL',
        id,
      );
      if (!parentTrip) throw new Error('Restore the trip before restoring this driver settlement.');

      const conflict = await transaction.getFirstAsync<{ id: string }>(
        `SELECT id FROM driver_settlements
         WHERE trip_id = (SELECT trip_id FROM driver_settlements WHERE id = ?)
           AND id != ? AND deleted_at IS NULL AND voided_at IS NULL
         LIMIT 1`,
        id,
        id,
      );
      if (conflict) {
        throw new Error('Another active driver settlement exists for this trip. Delete it before restoring this one.');
      }

      await transaction.runAsync(
        'UPDATE driver_settlements SET deleted_at = NULL, updated_at = ? WHERE id = ?',
        now,
        id,
      );
      await transaction.runAsync(
        'UPDATE driver_settlement_payments SET deleted_at = NULL WHERE settlement_id = ? AND deleted_at = ?',
        id,
        settlement.deleted_at,
      );
      return;
    }

    if (type === 'payment') {
      const payment = await transaction.getFirstAsync<{ settlement_id: string; amount_paise: number }>(
        'SELECT settlement_id, amount_paise FROM driver_settlement_payments WHERE id = ? AND deleted_at IS NOT NULL',
        id,
      );
      if (!payment) throw new Error('Deleted driver payment not found.');

      const settlement = await transaction.getFirstAsync<{ amount_due_paise: number }>(
        `SELECT s.amount_due_paise
         FROM driver_settlements s
         JOIN trips t ON t.id = s.trip_id
         WHERE s.id = ? AND s.deleted_at IS NULL AND s.voided_at IS NULL AND t.deleted_at IS NULL`,
        payment.settlement_id,
      );
      if (!settlement) throw new Error('Restore the trip and driver settlement before restoring this payment.');

      const paid = await transaction.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(amount_paise), 0) AS total FROM driver_settlement_payments WHERE settlement_id = ? AND deleted_at IS NULL AND voided_at IS NULL',
        payment.settlement_id,
      );
      if ((paid?.total ?? 0) + payment.amount_paise > settlement.amount_due_paise) {
        throw new Error('This payment is greater than the current settlement due. Increase the due amount before restoring it.');
      }
    } else {
      const parentTrip = await transaction.getFirstAsync<{ id: string }>(
        `SELECT id FROM trips WHERE id = (
          SELECT trip_id FROM ${type === 'collection' ? 'trip_collections' : 'trip_expenses'} WHERE id = ?
        ) AND deleted_at IS NULL`,
        id,
      );
      if (!parentTrip) throw new Error('Restore the trip before restoring this financial record.');
    }

    const table = type === 'collection'
      ? 'trip_collections'
      : type === 'expense'
        ? 'trip_expenses'
        : 'driver_settlement_payments';
    const hasUpdatedAt = type === 'collection' || type === 'expense';
    const result = await transaction.runAsync(
      `UPDATE ${table}
       SET deleted_at = NULL ${hasUpdatedAt ? ', updated_at = ?' : ''}
       WHERE id = ? AND deleted_at IS NOT NULL`,
      ...(hasUpdatedAt ? [now, id] : [id]),
    );
    if (result.changes === 0) throw new Error('Deleted record not found.');
  });
}

export type DashboardActivityType =
  | 'trip_created'
  | 'trip_completed'
  | 'freight_collection'
  | 'trip_expense'
  | 'driver_payment';

export interface DashboardActivityRecord {
  id: string;
  currencyCode: CurrencyCode;
  type: DashboardActivityType;
  title: string;
  description: string;
  amountPaise: number | null;
  activityDate: string;
  recordedAt: string;
  tripId: string;
}

export interface DashboardCurrentTrip extends TripRecord {
  collectedFreightPaise: number;
  outstandingFreightPaise: number;
}

export interface DashboardCurrencyTotal {
  currencyCode: CurrencyCode;
  freightRecordedMinorUnits: number;
  expensesRecordedMinorUnits: number;
  outstandingFreightMinorUnits: number;
}

export interface EarningsCurrencyTotal {
  currencyCode: CurrencyCode;
  tripCount: number;
  freightRecordedPaise: number;
  freightCollectedPaise: number;
  outstandingFreightPaise: number;
  operatingExpensesPaise: number;
  driverPaymentDuePaise: number;
  driverPaidPaise: number;
  outstandingDriverPaymentPaise: number;
  estimatedContributionPaise: number;
  recordedCashPositionPaise: number;
  tripsWithDriverPaymentRecorded: number;
  tripsMissingDriverPayment: number;
}

export interface DashboardSummary {
  profile: TruckDriverProfile | null;
  tripCount: number;
  currencyTotals: DashboardCurrencyTotal[];
  earningsTotals: EarningsCurrencyTotal[];
  freightRecordedPaise: number;
  expensesRecordedPaise: number;
  outstandingFreightPaise: number;
  currentTrip: DashboardCurrentTrip | null;
  recentActivity: DashboardActivityRecord[];
}

/**
 * Read the owner's operational dashboard from saved SQLite records.
 * All monetary totals remain integer paise and are labelled as recorded figures,
 * not audited profit or live vehicle telemetry.
 */
export async function getDashboardSummary(
  database: SQLiteDatabase,
): Promise<DashboardSummary> {
  const [profile, tripCountRow, currencyTotals, earningsTotals, currentTrip, recentActivity] = await Promise.all([
    getTruckDriverProfile(database),
    database.getFirstAsync<{ tripCount: number }>('SELECT COUNT(*) AS tripCount FROM trips WHERE deleted_at IS NULL'),
    database.getAllAsync<DashboardCurrencyTotal>(`
      SELECT
        t.currency_code AS currencyCode,
        COALESCE(SUM(t.agreed_freight_paise), 0) AS freightRecordedMinorUnits,
        COALESCE(SUM(MAX(
          0,
          t.agreed_freight_paise - COALESCE(c.total_collected_paise, 0)
        )), 0) AS outstandingFreightMinorUnits,
        COALESCE((
          SELECT SUM(e.amount_paise)
          FROM trip_expenses e
          JOIN trips expense_trip ON expense_trip.id = e.trip_id
          WHERE expense_trip.currency_code = t.currency_code
            AND e.voided_at IS NULL AND e.deleted_at IS NULL AND expense_trip.deleted_at IS NULL
        ), 0) AS expensesRecordedMinorUnits
      FROM trips t
      LEFT JOIN (
        SELECT trip_id, SUM(amount_paise) AS total_collected_paise
        FROM trip_collections
        WHERE voided_at IS NULL AND deleted_at IS NULL
        GROUP BY trip_id
      ) c ON c.trip_id = t.id
      WHERE t.deleted_at IS NULL
      GROUP BY t.currency_code
      ORDER BY t.currency_code
    `),
    getEarningsSummary(database),
    database.getFirstAsync<DashboardCurrentTrip>(`
      SELECT
        t.id,
        t.driver_id AS driverId,
        d.name AS driverName,
        t.origin,
        t.destination,
        t.trip_date AS tripDate,
        t.agreed_freight_paise AS agreedFreightPaise,
        t.currency_code AS currencyCode,
        t.status,
        t.notes,
        t.completed_at AS completedAt,
        t.created_at AS createdAt,
        t.updated_at AS updatedAt,
        COALESCE(c.total_collected_paise, 0) AS collectedFreightPaise,
        MAX(0, t.agreed_freight_paise - COALESCE(c.total_collected_paise, 0))
          AS outstandingFreightPaise
      FROM trips t
      JOIN drivers d ON d.id = t.driver_id
      LEFT JOIN (
        SELECT trip_id, SUM(amount_paise) AS total_collected_paise
        FROM trip_collections
        WHERE voided_at IS NULL AND deleted_at IS NULL
        GROUP BY trip_id
      ) c ON c.trip_id = t.id
      WHERE t.deleted_at IS NULL AND t.status = 'in_progress' AND t.trip_date <= date('now', 'localtime')
      ORDER BY t.trip_date DESC, t.created_at DESC
      LIMIT 1
    `),
    database.getAllAsync<DashboardActivityRecord>(`
      SELECT * FROM (
        SELECT
          'trip_created' AS type,
          t.id || '-created' AS id,
          'Trip recorded' AS title,
          t.origin || ' → ' || t.destination AS description,
          t.agreed_freight_paise AS amountPaise,
          t.currency_code AS currencyCode,
          t.trip_date AS activityDate,
          t.created_at AS recordedAt,
          t.id AS tripId
        FROM trips t
        WHERE t.deleted_at IS NULL

        UNION ALL

        SELECT
          'trip_completed' AS type,
          t.id || '-completed' AS id,
          'Trip completed' AS title,
          t.origin || ' → ' || t.destination AS description,
          NULL AS amountPaise,
          t.currency_code AS currencyCode,
          substr(t.completed_at, 1, 10) AS activityDate,
          t.completed_at AS recordedAt,
          t.id AS tripId
        FROM trips t
        WHERE t.completed_at IS NOT NULL AND t.deleted_at IS NULL

        UNION ALL

        SELECT
          'freight_collection' AS type,
          c.id AS id,
          CASE c.collection_type
            WHEN 'advance' THEN 'Freight advance received'
            ELSE 'Freight collection received'
          END AS title,
          t.origin || ' → ' || t.destination AS description,
          c.amount_paise AS amountPaise,
          t.currency_code AS currencyCode,
          c.collected_at AS activityDate,
          c.created_at AS recordedAt,
          t.id AS tripId
        FROM trip_collections c
        JOIN trips t ON t.id = c.trip_id
        WHERE c.voided_at IS NULL AND c.deleted_at IS NULL AND t.deleted_at IS NULL

        UNION ALL

        SELECT
          'trip_expense' AS type,
          e.id AS id,
          'Trip expense · ' || replace(e.category, '_', ' ') AS title,
          t.origin || ' → ' || t.destination AS description,
          e.amount_paise AS amountPaise,
          t.currency_code AS currencyCode,
          e.incurred_at AS activityDate,
          e.created_at AS recordedAt,
          t.id AS tripId
        FROM trip_expenses e
        JOIN trips t ON t.id = e.trip_id
        WHERE e.voided_at IS NULL AND e.deleted_at IS NULL AND t.deleted_at IS NULL

        UNION ALL

        SELECT
          'driver_payment' AS type,
          p.id AS id,
          'Driver payment recorded' AS title,
          t.origin || ' → ' || t.destination AS description,
          p.amount_paise AS amountPaise,
          t.currency_code AS currencyCode,
          p.paid_at AS activityDate,
          p.created_at AS recordedAt,
          t.id AS tripId
        FROM driver_settlement_payments p
        JOIN driver_settlements s ON s.id = p.settlement_id
        JOIN trips t ON t.id = s.trip_id
        WHERE p.voided_at IS NULL AND p.deleted_at IS NULL AND s.voided_at IS NULL AND s.deleted_at IS NULL AND t.deleted_at IS NULL
      )
      ORDER BY recordedAt DESC, id DESC
      LIMIT 8
    `),
  ]);

  const inrTotals = currencyTotals.find((item) => item.currencyCode === 'INR');
  return {
    profile: profile ?? null,
    tripCount: tripCountRow?.tripCount ?? 0,
    currencyTotals,
    earningsTotals,
    // Backwards-compatible INR-only fields. Cross-currency dashboards use currencyTotals.
    freightRecordedPaise: inrTotals?.freightRecordedMinorUnits ?? 0,
    expensesRecordedPaise: inrTotals?.expensesRecordedMinorUnits ?? 0,
    outstandingFreightPaise: inrTotals?.outstandingFreightMinorUnits ?? 0,
    currentTrip: currentTrip ?? null,
    recentActivity,
  };
}


export interface TruckDeskLocalExport {
  format: 'truck-desk-local-export';
  formatVersion: 1 | 2 | 3;
  sourceDeviceId?: string | null;
  exportedAt: string;
  databaseSchemaVersion: number;
  moneyUnit: 'INR paise' | 'currency-specific minor units';
  source: 'local-device-sqlite';
  data: {
    trucks: Record<string, unknown>[];
    drivers: Record<string, unknown>[];
    truckDriverAssignments: Record<string, unknown>[];
    trips: Record<string, unknown>[];
    tripCollections: Record<string, unknown>[];
    tripExpenses: Record<string, unknown>[];
    driverSettlements: Record<string, unknown>[];
    driverSettlementPayments: Record<string, unknown>[];
  };
}

/**
 * Export every operational business table from the local SQLite database.
 * Device/account-specific cloud backup checkpoints are deliberately excluded.
 * This is an export only; it does not upload, restore, or mutate any records.
 */
export async function exportLocalBusinessData(
  database: SQLiteDatabase,
): Promise<TruckDeskLocalExport> {
  const snapshot: {
    databaseSchemaVersion: number;
    sourceDeviceId: string | null;
    data?: TruckDeskLocalExport['data'];
  } = { databaseSchemaVersion: 0, sourceDeviceId: null };

  await database.withExclusiveTransactionAsync(async (transaction) => {
    const version = await transaction.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    snapshot.databaseSchemaVersion = version?.user_version ?? 0;
    const backupState = await transaction.getFirstAsync<{ device_id: string }>(
      'SELECT device_id FROM cloud_backup_state WHERE id = 1',
    );
    snapshot.sourceDeviceId = backupState?.device_id ?? null;

    const [
      trucks,
      drivers,
      truckDriverAssignments,
      trips,
      tripCollections,
      tripExpenses,
      driverSettlements,
      driverSettlementPayments,
    ] = await Promise.all([
      transaction.getAllAsync<Record<string, unknown>>('SELECT * FROM trucks ORDER BY created_at, id'),
      transaction.getAllAsync<Record<string, unknown>>('SELECT * FROM drivers ORDER BY created_at, id'),
      transaction.getAllAsync<Record<string, unknown>>('SELECT * FROM truck_driver_assignments ORDER BY assigned_at, id'),
      transaction.getAllAsync<Record<string, unknown>>('SELECT * FROM trips ORDER BY trip_date, created_at, id'),
      transaction.getAllAsync<Record<string, unknown>>('SELECT * FROM trip_collections ORDER BY collected_at, created_at, id'),
      transaction.getAllAsync<Record<string, unknown>>('SELECT * FROM trip_expenses ORDER BY incurred_at, created_at, id'),
      transaction.getAllAsync<Record<string, unknown>>('SELECT * FROM driver_settlements ORDER BY created_at, id'),
      transaction.getAllAsync<Record<string, unknown>>('SELECT * FROM driver_settlement_payments ORDER BY paid_at, created_at, id'),
    ]);

    snapshot.data = {
      trucks,
      drivers,
      truckDriverAssignments,
      trips,
      tripCollections,
      tripExpenses,
      driverSettlements,
      driverSettlementPayments,
    };
  });

  if (!snapshot.data) throw new Error('Could not create a consistent local data export.');

  return {
    format: 'truck-desk-local-export',
    formatVersion: 3,
    sourceDeviceId: snapshot.sourceDeviceId,
    exportedAt: new Date().toISOString(),
    databaseSchemaVersion: snapshot.databaseSchemaVersion,
    moneyUnit: 'currency-specific minor units',
    source: 'local-device-sqlite',
    data: snapshot.data,
  };
}


/**
 * All-time operational earnings by currency. Cancelled trips are excluded.
 * Contribution is included only for trips with a recorded driver-payment obligation;
 * cash position uses actual collections, expenses, and driver payments.
 */
export type EarningsSummaryFilters = {
  truckId?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
};

export async function getEarningsSummary(
  database: SQLiteDatabase,
  filters: EarningsSummaryFilters = {},
): Promise<EarningsCurrencyTotal[]> {
  return database.getAllAsync<EarningsCurrencyTotal>(`
    WITH collection_totals AS (
      SELECT trip_id, SUM(amount_paise) AS total_collected_paise
      FROM trip_collections
      WHERE voided_at IS NULL AND deleted_at IS NULL
      GROUP BY trip_id
    ),
    expense_totals AS (
      SELECT trip_id, SUM(amount_paise) AS total_expenses_paise
      FROM trip_expenses
      WHERE voided_at IS NULL AND deleted_at IS NULL
      GROUP BY trip_id
    ),
    payment_totals AS (
      SELECT
        s.trip_id,
        s.amount_due_paise,
        COALESCE(SUM(p.amount_paise), 0) AS total_paid_paise
      FROM driver_settlements s
      LEFT JOIN driver_settlement_payments p
        ON p.settlement_id = s.id
        AND p.voided_at IS NULL
        AND p.deleted_at IS NULL
      WHERE s.voided_at IS NULL AND s.deleted_at IS NULL
      GROUP BY s.id
    ),
    trip_financials AS (
      SELECT
        t.id,
        t.currency_code,
        t.agreed_freight_paise,
        COALESCE(c.total_collected_paise, 0) AS total_collected_paise,
        COALESCE(e.total_expenses_paise, 0) AS total_expenses_paise,
        p.amount_due_paise,
        COALESCE(p.total_paid_paise, 0) AS total_paid_paise
      FROM trips t
      LEFT JOIN collection_totals c ON c.trip_id = t.id
      LEFT JOIN expense_totals e ON e.trip_id = t.id
      LEFT JOIN payment_totals p ON p.trip_id = t.id
      WHERE t.deleted_at IS NULL
        AND t.status != 'cancelled'
        AND t.trip_date <= date('now', 'localtime')
        AND (? IS NULL OR t.truck_id = ?)
        AND (? IS NULL OR t.trip_date >= ?)
        AND (? IS NULL OR t.trip_date <= ?)
    )
    SELECT
      currency_code AS currencyCode,
      COUNT(*) AS tripCount,
      SUM(agreed_freight_paise) AS freightRecordedPaise,
      SUM(total_collected_paise) AS freightCollectedPaise,
      SUM(MAX(0, agreed_freight_paise - total_collected_paise)) AS outstandingFreightPaise,
      SUM(total_expenses_paise) AS operatingExpensesPaise,
      SUM(COALESCE(amount_due_paise, 0)) AS driverPaymentDuePaise,
      SUM(total_paid_paise) AS driverPaidPaise,
      SUM(CASE WHEN amount_due_paise IS NULL THEN 0 ELSE MAX(0, amount_due_paise - total_paid_paise) END)
        AS outstandingDriverPaymentPaise,
      SUM(CASE WHEN amount_due_paise IS NULL THEN 0
        ELSE agreed_freight_paise - total_expenses_paise - amount_due_paise END)
        AS estimatedContributionPaise,
      SUM(total_collected_paise - total_expenses_paise - total_paid_paise)
        AS recordedCashPositionPaise,
      SUM(CASE WHEN amount_due_paise IS NULL THEN 0 ELSE 1 END)
        AS tripsWithDriverPaymentRecorded,
      SUM(CASE WHEN amount_due_paise IS NULL THEN 1 ELSE 0 END)
        AS tripsMissingDriverPayment
    FROM trip_financials
    GROUP BY currency_code
    ORDER BY currency_code
  `,
    filters.truckId ?? null,
    filters.truckId ?? null,
    filters.fromDate ?? null,
    filters.fromDate ?? null,
    filters.toDate ?? null,
    filters.toDate ?? null,
  );
}
