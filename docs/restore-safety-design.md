# Guarded local restore — safety design

**Status:** Atomic restore engine and native restore workflow implemented. The workflow is owner-only, validates and previews the file before confirmation, and rechecks owner membership before writing. CI and physical-device verification are still required.

## Objective

Allow an owner to recover the eight operational tables from a Truck Desk local export without silently overwriting existing records, creating duplicate financial entries, or attaching restored records to the wrong cloud workspace.

A restore is a high-risk write operation. The first implementation must prefer a blocked restore over a best-guess merge.

## Decisions

### 1. Initial supported scenario: restore into an empty local database

- Support restore only when all eight operational tables are empty.
- If any operational table contains a row, stop before writing anything.
- Do not offer merge, replace, overwrite, upsert, or selective table restore in the first version.
- Do not delete or modify the source export.
- Preserve every imported primary key and parent-child relationship exactly.
- Do not generate replacement IDs during import.

This intentionally makes the first restore workflow narrow. A future merge workflow needs a separate matching and conflict-resolution design.

### 2. Validate before writing

The importer must parse the entire file and complete preflight validation before opening a write transaction.

Reject the file if any of the following is true:

- Invalid JSON, wrong format identifier, unsupported format version, or missing required envelope/data fields.
- Export schema version is newer than the app's schema.
- The export schema version is not exactly the currently supported version (11). Older versions require an explicit migration adapter before support is added.
- A required table is absent or not an array.
- A row has missing/invalid required columns, invalid enum values, invalid timestamps, or malformed nullable values.
- IDs are duplicated within a table.
- A foreign key points to a missing parent.
- Monetary values are not safe, non-negative/positive integer paise according to the table's rules.
- Driver payments exceed the settlement due.
- A settlement references a missing trip, a trip references a missing truck/driver, or an assignment references a missing truck/driver.
- The payload contains unexpected backup checkpoint or account-binding tables.

Do not silently drop unknown fields or rows. Versioned adapters must explicitly map old supported schemas to the current schema. Unknown future formats are rejected.

### 3. Atomic write and post-write verification

After preflight succeeds:

1. Re-check that all operational tables are still empty immediately before writing.
2. Start one exclusive SQLite transaction.
3. Insert parent tables before child tables: trucks, drivers, assignments, trips, collections, expenses, settlements, then payments.
4. Let SQLite foreign-key and CHECK constraints run; do not disable them.
5. Verify inserted row counts for all eight tables and verify the expected schema version.
6. Commit only if every insert and verification succeeds; otherwise roll back the entire transaction.
7. Re-read a compact reconciliation summary (counts and paise totals) and show it to the owner.

No partial restore is acceptable.

### 4. Account and workspace binding

The current export intentionally excludes cloud backup state and all cloud checkpoint tables. It therefore does not prove which Truck Desk account originally created the export.

- Require an authenticated owner session and a verified owner workspace before enabling restore.
- Show the active account/workspace context and require an explicit confirmation that the export belongs to this owner's business.
- Do not infer ownership from registration numbers, phone numbers, notes, or file metadata.
- Do not import a source account ID or workspace ID from the JSON.
- Do not claim that the file is cryptographically signed or that its origin has been verified.

This is an owner-confirmed local recovery, not cryptographic proof of provenance.

### 5. Cloud backup must remain blocked after restore

This is the critical integration hazard.

The current cloud backup derives remote source keys from a device ID stored in cloud backup state. That state and the per-record checkpoint tables are excluded from the local export. A restored database therefore has no trustworthy remote links. If normal backup were allowed immediately, it could create duplicate vehicles, drivers, trips, collections, settlements, or payments in the cloud.

Required behavior:

- A successful restore writes a durable local restore marker in the same transaction.
- Every cloud backup entry point checks that marker before reading or writing cloud records.
- While the marker requires reconciliation, all cloud backup actions fail closed with a clear message. No remote write is attempted.
- Restore never fabricates cloud checkpoints or reuses a device ID.
- The marker is cleared only by a future explicit cloud-reconciliation workflow that verifies the signed-in owner workspace and links every restored entity safely.
- Until that workflow exists, the restored data remains local-only. The UI must say so plainly.

A simple “sign in with the same email” check is not sufficient because the export does not carry verifiable source-workspace provenance.

### 6. Privacy and recovery safeguards

- Warn before selecting/importing a file that it contains vehicle registration, driver contact details, notes and financial history.
- Never upload the JSON automatically.
- Do not log payload contents, phone numbers, notes, or financial rows.
- Keep a pre-restore export of the target device when it contains anything that might matter; however, the initial empty-database requirement should mean no operational rows are present.
- If a restore fails, retain the original selected file and leave the database unchanged.
- Provide an explicit post-restore result: restored record counts, total collections, expenses, driver due and driver payments, plus a clear “cloud backup paused pending reconciliation” warning.

## Implementation sequence

1. Complete: pure preflight validation for the entire schema-v11 export, with unit tests and no SQLite/Supabase side effects.
2. Complete: migration 11 adds a durable restore marker; all five cloud backup entry points fail closed while it is set.
3. Complete: atomic restore into an empty database inserts all eight tables in dependency order, verifies row counts and foreign keys, calculates reconciliation totals, and sets the cloud-backup marker in the same transaction.
4. Complete: add the native Expo file picker and a review/confirmation screen. The screen requires an authenticated session, an owner role in the active workspace, and a second Supabase owner check immediately before restore. The workspace ID is never read from the import file.
5. Next: complete CI and physical Android verification, including file selection, cancellation, invalid JSON, owner denial, successful restore and restart persistence.
6. Later: implement cloud reconciliation as a separate milestone. Do not weaken the restore gate to make backup buttons appear functional.

## Acceptance criteria

- Invalid, unsupported, duplicate-ID, broken-reference, invalid-money and overpaid-settlement payloads are rejected before any database mutation.
- A non-empty target database is rejected without changing any row.
- A valid export restores all eight tables with IDs, assignment history, timestamps and integer paise preserved.
- An injected failure during an insert rolls back all eight tables and leaves the cloud-backup marker clear.
- Re-running restore against the now non-empty database is rejected; no duplicates are created.
- A restored database cannot run any cloud backup action until explicit reconciliation has completed.
- No cloud checkpoint or account/workspace identity is imported from the file.
- The owner sees the selected file's record counts and financial totals before confirmation, then sees the restored result and cloud-backup pause after success.

## Explicitly out of scope

- Merging two non-empty databases.
- Replacing or deleting existing local data.
- Restoring cloud checkpoint tables from an export.
- Automatically uploading restored rows.
- Cross-workspace migration.
- Cryptographic authenticity guarantees.
