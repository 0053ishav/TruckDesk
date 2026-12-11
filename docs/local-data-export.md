# Local business data export

**Status:** Version 2 JSON export is available from Android Settings → Data & Privacy. Android saves a `.json` file into a folder selected through the system folder picker; other platforms currently share JSON text.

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

Amounts remain integer paise. Raw SQLite column names are retained so that the export preserves the underlying record shape.

## Format

The JSON object includes:
- `format`: `truck-desk-local-export`.
- `formatVersion`: currently `2`.
- `sourceDeviceId`: original device-scoped backup identity, or `null` when this device has never initialized cloud backup. This identifier is not an account or workspace credential.\n- `exportedAt`: UTC ISO timestamp.
- `databaseSchemaVersion`: local SQLite schema version.
- `moneyUnit`: `INR paise`.
- `source`: `local-device-sqlite`.
- `data`: the eight operational tables listed above.

Device/account-specific cloud backup checkpoints are intentionally excluded. Version 1/schema-11 exports remain accepted for local restore, but have no source-device identity and therefore cannot use automatic cloud reconciliation.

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

Automated SQLite tests verify that the export includes all eight operational tables, preserves paise values, includes assignment history, reports the schema version and excludes private cloud checkpoint tables.


## Restore validation and cloud safety

The app now includes a strict, side-effect-free validator for version 2/schema 12 and a compatibility validator for version 1/schema 11. It rejects unknown fields, unsupported versions, duplicate IDs, broken references, invalid paise values and driver payments above their settlement due. The atomic restore engine restores validated exports into an empty schema-v16 database only, adapting older schema-12–15 exports and preserving the schema-16 vehicle archive flag. It inserts all eight tables in dependency order, verifies row counts and foreign keys, returns counts plus financial totals, and sets the durable cloud-reconciliation marker in the same transaction. Injected insert failures are tested to roll back all rows and leave the marker clear. A native file-picker and restore screen is now available to verified workspace owners. It validates the selected JSON, previews counts and financial totals, asks for explicit confirmation, rechecks the signed-in user's owner membership with Supabase, and then invokes the atomic restore engine. The workspace ID is never imported from the file. Restored data remains local-only, and all cloud write/reconciliation helpers stop before cloud access while reconciliation is required. Version 2 preserves the original source-device ID without exporting account/workspace identity or checkpoints. The owner can explicitly reconcile by replaying the existing idempotent source-key reconciliation paths in dependency order; source-key and snapshot mismatches stop the process, partial retries remain guarded, and the safety marker is cleared only after every ledger succeeds. Version 1 files without a source-device ID remain permanently blocked from automatic reconciliation. Physical Android testing is still required.
