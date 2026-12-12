# Local business data export

**Status:** Version 3 JSON export is available from Android Settings → Data & Privacy. Android saves a `.json` file into a folder selected through the system folder picker; other platforms currently share JSON text.

## Purpose

Give the owner a portable copy of operational records stored in the Android SQLite database. Export reads the local database; it does not mutate records or send data to Truck Desk servers.

## Included records

- Trucks.
- All saved drivers, including archived drivers.
- Truck/driver assignment history.
- Trips.
- Freight collection entries.
- Trip expense entries.
- Driver settlement obligations.
- Individual driver settlement payments.

Each trip stores an ISO 4217 `currency_code`. Its freight, collections, trip expenses and driver settlement entries use that same currency. Amounts are stored as integer minor units at the precision of that currency. Truck Desk does not convert amounts or combine values from different currencies.

Legacy SQLite column names such as `agreed_freight_paise` and `amount_paise` are retained for compatibility; in schema version 17 they represent currency-specific minor units, not necessarily INR paise.

## Format

The JSON object includes:

- `format`: `truck-desk-local-export`.
- `formatVersion`: currently `3`.
- `sourceDeviceId`: original device-scoped backup identity, or `null` when this device has never initialized cloud backup. This identifier is not an account or workspace credential.
- `exportedAt`: UTC ISO timestamp.
- `databaseSchemaVersion`: local SQLite schema version.
- `moneyUnit`: `currency-specific minor units`.
- `source`: `local-device-sqlite`.
- `data`: the eight operational tables listed above, including each trip's `currency_code`.

Version 3 supports schema 17. Version 2/schema 12–16 exports remain accepted as INR-only exports. Version 1/schema 11 exports remain accepted through a compatibility path and have no source-device identity, so they cannot use automatic cloud reconciliation. Older exports that do not contain trip currency are restored as INR.

Device/account-specific cloud backup checkpoints are intentionally excluded.

## Current handoff

On Android, the owner selects a destination folder through the system folder picker and Truck Desk writes a timestamped `.json` file there. The restore screen can select that file later. The owner should choose a trusted folder and keep the file private.

On iOS and web, the current handoff still shares JSON text. Save the complete text as a `.json` file before using the restore screen. Truck Desk cannot verify that the receiving app saved the entire text.

The owner should choose a trusted destination and avoid public chats or shared groups. The export can contain truck registration, driver phone numbers, notes and financial records.

## Limitations — do not overstate protection

- Export is a read-only snapshot. The owner-only local restore flow is available on Android/iOS native builds.
- No checksum or signature is currently generated.
- There is no automated scheduled export.
- Export serializes all local rows in memory; very large datasets may be slow or memory-intensive.
- On iOS and web, a file-based export handoff is still pending.
- Export does not replace automatic workspace synchronization or a separately stored recovery copy. Cloud sync is not a substitute for a versioned export and restore procedure.
- The cloud backup is also partial and does not yet support restoring to a replacement device.
- Keep the original app/device data intact until a tested restore process exists.

## Verification

Automated SQLite tests verify that the export includes all eight operational tables, preserves currency-specific minor-unit values and trip currency codes, includes assignment history, reports schema version 17 and excludes private cloud checkpoint tables.

## Restore validation and cloud safety

The strict validator supports version 3/schema 17, version 2/schema 12–16, and a compatibility path for version 1/schema 11. It rejects unknown fields, unsupported versions, duplicate IDs, broken references, invalid minor-unit amounts and driver payments above their settlement due. The atomic restore engine restores validated exports into an empty schema-17 database only, adapting older exports and defaulting trips without a currency field to INR. It inserts all eight tables in dependency order, verifies row counts and foreign keys, and sets the durable cloud-reconciliation marker in the same transaction.

The native file-picker and restore screen validates the selected JSON, previews counts, asks for explicit confirmation, rechecks the signed-in user's owner membership with Supabase, and invokes the atomic restore engine. The workspace ID is never imported from the file. Restored data remains local-only, and all cloud write/reconciliation helpers stop before cloud access while reconciliation is required.

Versions 2 and 3 preserve the original source-device ID without exporting account/workspace identity or checkpoints. The owner can explicitly reconcile by replaying the existing idempotent source-key reconciliation paths in dependency order; source-key and snapshot mismatches stop the process, partial retries remain guarded, and the safety marker is cleared only after every ledger succeeds. Version 1 files without a source-device ID remain permanently blocked from automatic reconciliation. Physical Android testing is still required.
