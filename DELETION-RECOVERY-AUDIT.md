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
- Cloud row revisions order the change feed, but the row-level conflict check currently compares timestamps. Local updates send a client-generated `updated_at` value. Device clock skew and simultaneous mutations therefore remain an unresolved conflict-design risk; do not claim the conflict contract is fully proven.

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
2. Resolve or formally accept the timestamp-based row conflict limitation before claiming stale-device resurrection is prevented.
3. Execute the database test suite; the GitHub connector did not expose a runnable workflow in this session.
4. Complete two-device online/offline integration tests.
5. Verify export/import round-trip and app restart with pending delete/restore mutations.
6. Keep production untouched; the follow-up migration was applied to development only.

## Evidence boundary

The audit is based on branch source inspection and development database metadata/policy/privilege queries plus rollback-only SQL tests. No persistent data changes were made by the tests. No local test suite was executed. The follow-up grant migration is applied to development only. No production project was accessed or modified.


## Follow-up implementation — authoritative row versions

- The existing change feed already assigns a commit-ordered workspace revision, but local record mappings previously retained only timestamps. That left same-timestamp writes and client-clock ordering dependent on timestamp equality.
- The follow-up implementation adds a server-managed `sync_version` to all eight synchronized tables. Inserts begin at version 1; every update increments the row version in a database trigger.
- Local mappings retain the last observed server row version and the last acknowledged local outbox sequence. Uploads compare-and-update against the observed `sync_version`; incoming changes detect local pending mutations from the durable outbox rather than relying only on device timestamps.
- Existing timestamp fields remain as a compatibility fallback for a development database that has not yet received the new migration.
- New migration file: `20261218100000_add_authoritative_sync_versions.sql`. It is prepared in the branch but has **not** been applied to any Supabase environment. Development application requires separate explicit approval.
- The code and test changes are not yet verified by an executed test run. Cross-device, authenticated-app, non-owner and manual owner tests remain outstanding.
