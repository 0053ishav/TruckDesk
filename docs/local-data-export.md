# Local business data export

**Status:** Version 1 JSON-text export is available from Android Settings → Data & Privacy.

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
- `formatVersion`: currently `1`.
- `exportedAt`: UTC ISO timestamp.
- `databaseSchemaVersion`: local SQLite schema version.
- `moneyUnit`: `INR paise`.
- `source`: `local-device-sqlite`.
- `data`: the eight operational tables listed above.

Device/account-specific cloud backup checkpoints are intentionally excluded.

## Current Android handoff

The app opens the native share sheet with the JSON as text. The owner chooses a destination. Truck Desk cannot verify that the receiving app saved the entire text, and this is not yet a downloadable attachment/file workflow.

The owner should choose a trusted destination and avoid public chats or shared groups. The export can contain truck registration, driver phone numbers, notes and financial records.

## Limitations — do not overstate protection

- Export is a read-only snapshot, not an import or restore feature.
- No checksum or signature is currently generated.
- There is no automated scheduled export.
- The native share sheet may be unsuitable for very large datasets.
- Export does not replace the staged, manual, one-way cloud backup.
- The cloud backup is also partial and does not yet support restoring to a replacement device.
- Keep the original app/device data intact until a tested restore process exists.

## Verification

Automated SQLite tests verify that the export includes all eight operational tables, preserves paise values, includes assignment history, reports the schema version and excludes private cloud checkpoint tables.


## Restore validation and cloud safety

The app now includes a strict, side-effect-free validator for the version 1 export envelope and current database schema version 11. It rejects unknown fields, unsupported versions, duplicate IDs, broken references, invalid paise values and driver payments above their settlement due. The atomic restore engine now restores a validated export into an empty schema-v11 database only. It inserts all eight tables in dependency order, verifies row counts and foreign keys, returns counts plus financial totals, and sets the durable cloud-reconciliation marker in the same transaction. Injected insert failures are tested to roll back all rows and leave the marker clear. A native file-picker and restore screen is now available to verified workspace owners. It validates the selected JSON, previews counts and financial totals, asks for explicit confirmation, rechecks the signed-in user's owner membership with Supabase, and then invokes the atomic restore engine. The workspace ID is never imported from the file. Restored data remains local-only, and all five cloud backup entry points stop before cloud access while reconciliation is required. Physical Android testing and CI verification are still required.
