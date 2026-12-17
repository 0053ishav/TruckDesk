# Deletion and Recovery — Code Audit Notes

**Branch:** `feature/deleted-items`  
**Audit date:** 17 December 2026  
**Scope:** DEL-001 / DEL-002 and cloud readiness observations

## Local data model

- SQLite migration version 20 adds nullable `deleted_at` to trips, collections, expenses, settlements and settlement payments.
- The local schema installs durable `sync_outbox` triggers for all five entities.
- Trip deletion runs in an exclusive SQLite transaction and marks the trip plus currently active linked financial rows with the same timestamp.
- Trip restore only clears child deletion markers matching the trip's deletion timestamp. This is the grouping mechanism that preserves a child deleted independently before the trip.
- Settlement deletion similarly marks its payments with the settlement deletion timestamp; settlement restore only restores payments carrying that timestamp.
- Restore guards cover active settlement uniqueness, parent trip/settlement availability and payment amount limits.
- Active queries and Deleted Items logic use `deleted_at`; backup/export code must continue preserving these fields.

## Synchronization model

- Local mutations are captured by SQLite triggers into a durable, ordered outbox.
- Cloud changes are fetched through `pull_workspace_changes` using a server revision cursor and stored in a durable local inbox.
- The inbox is applied with workspace-scoped record mappings and parent-before-child ordering.
- Uploads use stable remote IDs, optimistic compare-and-update against the last observed `updated_at` / `created_at`, and retry failed rows.
- Incoming cloud state is applied with outbox generation suppressed, then the corresponding pending local outbox rows are acknowledged.
- Workspace revisions order the change feed. Row-level writes now use a server-managed `sync_version` compare-and-update token; client timestamps remain business metadata rather than the concurrency authority. The conflict contract is implemented in code but still requires executed automated and two-device tests.

## Development Supabase findings

Project: `baiwshdmbntujpxaecxg` (Truck Desk development).

- Migration `20261216110000_add_recoverable_deleted_at` was applied to development and its columns, policies and active-settlement index were verified.
- All five in-scope cloud tables have RLS enabled.
- The existing SELECT policies are workspace-member scoped.
- Existing INSERT policies require workspace owner membership.
- Trips already have an owner-scoped UPDATE policy and the `authenticated` database role has UPDATE privilege on trips.
- The four financial child tables have owner-scoped UPDATE RLS policies after the recoverable-deletion migration, but the `authenticated` database role did not have SQL UPDATE table privileges on them. RLS policies do not grant SQL privileges; both layers are required.
- Follow-up migration `20261217110000_grant_authenticated_financial_updates` was applied successfully to development only on 17 December 2026. It grants UPDATE on collections, expenses, settlements and settlement payments to `authenticated`.
- Post-migration privilege verification confirms `authenticated` has UPDATE on all five in-scope tables, while `anon` has no UPDATE privilege on any of them.
- Post-migration policy inspection confirms the UPDATE policies remain owner-scoped through workspace membership and `current_user_id()`. The additional void-specific policies remain present.
- A post-migration transaction-only SQL exercise switched to the `authenticated` role, set the development owner's JWT subject, and issued soft-delete and restore updates against each of the five tables. The SQL batch completed without an error and was rolled back. The SQL connector surfaced only the final result row, so individual affected-row counts for that batch were not independently captured.
- Earlier rollback-only testing (before the follow-up grant, with temporary grants inside the transaction) recorded successful owner soft-delete and restore operations on all five tables (5/5 each). A non-member JWT subject affected zero rows on all five tables. The temporary grants and row changes were rolled back.
- After the post-migration exercise, a separate query confirmed zero rows currently have `deleted_at IS NOT NULL` in all five tables.
- These are simulated JWT-claim/RLS tests through SQL, not requests authenticated with a real user's access token. The development workspace currently has one owner membership and no non-owner member available for a true role-based comparison.

## Remaining blockers / proof required

1. Verify delete and restore through the app's real authenticated owner session, and test a real non-owner workspace member when one exists.
2. Execute the mobile database test suite. The repository CI workflow runs it for pushes to `main` and pull requests targeting `main`; this feature branch has no associated run because it has not been opened as a PR, and the connected GitHub tools cannot dispatch the workflow.
3. Complete two-device online/offline integration tests, including stale update, stale restore, newer restore, app restart and retry.
4. Verify export/import round-trip and app restart with pending delete/restore mutations.
5. Complete real authenticated owner and non-owner checks; current SQL checks simulate JWT claims and the workspace has no non-owner member.
6. Keep production untouched; the financial update grant and authoritative row-version migrations were applied to development only.

## Evidence boundary

The audit is based on branch source inspection and development database metadata/policy/privilege queries plus rollback-only SQL tests. No persistent data changes were made by the tests. No mobile test suite was executed. The financial update grant and authoritative row-version migration are applied to development only. No production project was accessed or modified.


## Follow-up implementation — authoritative row versions

- The existing change feed already assigns a commit-ordered workspace revision, but local record mappings previously retained only timestamps. That left same-timestamp writes and client-clock ordering dependent on timestamp equality.
- The follow-up implementation adds a server-managed `sync_version` to all eight synchronized tables. Inserts begin at version 1; every update increments the row version in a database trigger.
- Local mappings retain the last observed server row version and the last acknowledged local outbox sequence. Uploads compare-and-update against the observed `sync_version`; incoming changes detect local pending mutations from the durable outbox rather than relying only on device timestamps.
- Existing timestamp fields remain as a compatibility fallback for installations that have not yet received the new migration.
- Migration file: `20261217120000_add_authoritative_sync_versions.sql`. It has been applied to development after explicit approval; Supabase recorded it as `20261217111307` (`add_authoritative_sync_versions`). Production remains untouched.
- The code and test changes are not yet verified by an executed test run. Cross-device, authenticated-app, non-owner and manual owner tests remain outstanding.


## Authoritative version strategy and latest implementation

The current feature branch contains the implementation of DEL-005 / DEL-012:

1. The applied development cloud migration adds a server-owned `sync_version` to all eight synchronized tables. Inserts start at version 1; every update increments the version in PostgreSQL.
2. Local sync mappings record the last observed remote version and the last acknowledged local outbox sequence (SQLite schema v21).
3. Uploads compare-and-update against the observed remote version. A device cannot overwrite a row that another device has already changed.
4. The uploader captures each business row and its outbox high-water mark in one SQLite query. A later local mutation remains pending instead of being acknowledged with an older payload.
5. The pull phase ignores an echo of the exact cloud version just uploaded when a newer local outbox event exists, preventing that echo from overwriting the newer local row.
6. When a different cloud version wins a race, the local snapshot is retained in `sync_conflicts`; the active row follows the cloud-accepted version. A restore based on the latest version can upload; a stale restore cannot pass the version compare-and-update.

This is a server-acceptance-order rule, not a claim that wall-clock timestamps represent the real-world order of offline user actions. If two devices make conflicting offline changes from the same old version, the first accepted cloud mutation wins and the other local snapshot is retained as a conflict.

The migration file `20261217120000_add_authoritative_sync_versions.sql` has been applied to the development Supabase project. Supabase recorded it as `20261217111307` (`add_authoritative_sync_versions`). Verification confirmed all eight target tables have the `sync_version` column, all eight bump triggers exist, and a rollback-only probe confirmed the trigger increments a row from version 1 to version 2. Production remains untouched.

SQLite schema v21 adds `last_remote_version` and `last_local_outbox_sequence` to sync mappings. Local export format v3 now accepts schema v21, and restore still preserves the existing `deleted_at` business fields. A round-trip test was added but has not been executed.

The Deleted Items screen now reads the existing local outbox/inbox state and shows owner-friendly pending / attention / up-to-date copy. It keeps the current screen and navigation flow, adds pull-to-refresh for the local list/status, and does not expose raw sync errors or claim cloud success before acknowledgement.


## Development migration application

Applied after explicit user approval to project `baiwshdmbntujpxaecxg` only.

- Recorded migration: `20261217111307_add_authoritative_sync_versions`.
- Schema verification: 8/8 target tables have `sync_version`.
- Trigger verification: 8/8 expected version triggers exist.
- Function verification: `private.bump_sync_version()` exists.
- Behavioral probe: a temporary table insert/update produced version 2 after the update; the probe transaction was rolled back.
- Supabase issues review returned existing warnings for leaked-password protection, the public SECURITY DEFINER change-feed function, and multiple permissive UPDATE policies. These are not findings introduced by this migration and were not changed in this task.
- Production project `trifjgdsrzajpgatghar` was not accessed or modified.
