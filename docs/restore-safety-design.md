# Guarded local restore — safety design

**Status:** Atomic restore, provenance-aware export and owner-confirmed cloud reconciliation are implemented. CI passes for the current branch; physical-device verification remains outstanding.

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
- The export schema version is unsupported: version 3 supports schema 17, version 2 supports schema 12–16, and version 1/schema 11 is accepted through a compatibility path.
- A required table is absent or not an array.
- A row has missing/invalid required columns, invalid enum values, invalid timestamps, or malformed nullable values.
- IDs are duplicated within a table.
- A foreign key points to a missing parent.
- Monetary values are not safe, non-negative/positive integer minor units according to the table's rules.
- A schema-17 trip has an unsupported currency code.
- Driver payments exceed the settlement due.
- A settlement references a missing trip, a trip references a missing truck/driver, or an assignment references a missing truck/driver.
- The payload contains unexpected backup checkpoint or account-binding tables.

Do not silently drop unknown fields or rows. Versioned adapters must explicitly map old supported schemas to the current schema. Schema-11 through schema-16 exports that lack trip currency are restored as INR. Unknown future formats are rejected.

### 3. Currency denomination

- Schema 17 adds `currency_code` to each trip.
- Freight, collections, trip expenses and driver settlement entries inherit the trip's currency; they are not independently denominated.
- Amounts remain exact integer minor units using that currency's minor-unit precision.
- No exchange rate, conversion snapshot or cross-currency total is stored or calculated.
- Dashboard financial totals must be grouped by currency. Unlike currencies must never be added into one total.

The legacy `*_paise` database column names remain for compatibility, but schema 17 interprets their integer values as currency-specific minor units.

### 4. Atomic write and post-write verification

After preflight succeeds:

1. Re-check that all operational tables are still empty immediately before writing.
2. Start one exclusive SQLite transaction.
3. Insert parent tables before child tables: trucks, drivers, assignments, trips, collections, expenses, settlements, then payments.
4. Let SQLite foreign-key and CHECK constraints run; do not disable them.
5. Verify inserted row counts for all eight tables and verify the expected schema version.
6. Commit only if every insert and verification succeeds; otherwise roll back the entire transaction.
7. Re-read a compact reconciliation summary and show it to the owner without combining amounts across currencies.

No partial restore is acceptable.

### 5. Account and workspace binding

The export excludes cloud backup state and all cloud checkpoint tables. Versions 2 and 3 carry only the opaque source-device identifier needed to derive existing source keys; they never carry user or workspace identity. This is not cryptographic proof that the file belongs to a particular account.

- Require an authenticated owner session and a verified owner workspace before enabling restore.
- Show the active account/workspace context and require an explicit confirmation that the export belongs to this owner's business.
- Do not infer ownership from registration numbers, phone numbers, notes, or file metadata.
- Do not import a source account ID or workspace ID from the JSON.
- Do not claim that the file is cryptographically signed or that its origin has been verified.

This is an owner-confirmed local recovery, not cryptographic proof of provenance.

### 6. Cloud backup must remain blocked after restore

This is the critical integration hazard.

The current cloud backup derives remote source keys from a device ID stored in cloud backup state. That state and the per-record checkpoint tables are excluded from the local export. A restored database therefore has no trustworthy remote links. If normal backup were allowed immediately, it could create duplicate vehicles, drivers, trips, collections, settlements, or payments in the cloud.

Required behavior:

- A successful restore writes a durable local restore marker in the same transaction.
- Every cloud backup entry point checks that marker before reading or writing cloud records.
- While the marker requires reconciliation, all cloud backup actions fail closed with a clear message. No remote write is attempted.
- Restore never fabricates cloud checkpoints or reuses a device ID.
- The marker is cleared only by the explicit owner-confirmed reconciliation workflow. It verifies the signed-in owner workspace, restores the original device identity into local backup state, then replays profile, trips, collections, expenses and settlements/payments through their existing source-key and snapshot checks. Any mismatch or partial failure leaves the marker set; retries are idempotent.
- Version 1 exports have no source-device identity and remain local-only; automatic reconciliation is refused. Versions 2 and 3 can reconcile only when every existing source-key/snapshot check passes.

A simple “sign in with the same email” check is not sufficient because the export does not carry verifiable source-workspace provenance.

### 7. Privacy and recovery safeguards

- Warn before selecting/importing a file that it contains vehicle registration, driver contact details, notes and financial history.
- Never upload the JSON automatically.
- Do not log payload contents, phone numbers, notes, or financial rows.
- Keep a pre-restore export of the target device when it contains anything that might matter; however, the initial empty-database requirement should mean no operational rows are present.
- If a restore fails, retain the original selected file and leave the database unchanged.
- Provide an explicit post-restore result: restored record counts and a clear “cloud backup paused pending reconciliation” warning.

## Implementation sequence

1. Complete: pure preflight validation for version 1/schema 11, version 2/schema 12–16, and version 3/schema 17, with unit tests and no SQLite/Supabase side effects.
2. Complete: migrations add a durable restore marker and source-device provenance; all cloud backup entry points fail closed while it is set.
3. Complete: atomic restore into an empty schema-17 database inserts all eight tables in dependency order, verifies row counts and foreign keys, and stores the source-device identity plus cloud-backup marker in the same transaction.
4. Complete: add the native Expo file picker and a review/confirmation screen. The screen requires an authenticated session, an owner role in the active workspace, and a second Supabase owner check immediately before restore. The workspace ID is never read from the import file.
5. Next: physical Android verification, including file selection, cancellation, invalid JSON, owner denial, successful restore and restart persistence.
6. Complete: implement owner-confirmed cloud reconciliation by replaying the existing idempotent backup paths with the original device-scoped source keys. The marker clears only after every ledger succeeds. Version 1 exports without source identity cannot reconcile automatically.

## Acceptance criteria

- Invalid, unsupported or malformed exports are rejected before any write.
- Restores only proceed into an empty schema-17 database.
- Schema-17 exports preserve trip currency; older exports default to INR.
- All eight tables restore atomically with primary keys and relationships intact.
- Failed inserts roll back all rows and the safety marker.
- Cloud backup remains paused until owner-confirmed reconciliation completes.
- No account/workspace identifiers or cloud checkpoint tables are imported from the file.
- No financial amounts from different currencies are combined.
