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
- Trips already have an owner-scoped UPDATE policy and the `authenticated` role has UPDATE privilege on trips.
- The four financial child tables have owner-scoped UPDATE RLS policies after the recoverable-deletion migration, but the `authenticated` database role did not have SQL UPDATE table privileges on them. RLS policies do not grant SQL privileges; both layers are required.
- Added follow-up migration `20261217110000_grant_authenticated_financial_updates.sql` to grant UPDATE on collections, expenses, settlements and settlement payments to `authenticated`. The existing owner-scoped RLS policies remain the row-level authorization boundary. This follow-up migration has **not** been applied.
- The development workspace currently has one owner membership and no non-owner member available for a true role-based comparison.

## Remaining blockers / proof required

1. Apply `20261217110000_grant_authenticated_financial_updates.sql` to development only, after explicit approval.
2. Verify owner soft-delete and restore operations under an authenticated JWT context; test a non-member identity and later a real non-owner workspace member.
3. Resolve or formally accept the timestamp-based row conflict limitation before claiming stale-device resurrection is prevented.
4. Execute the database test suite; the GitHub connector did not expose a runnable workflow in this session.
5. Complete two-device online/offline integration tests.
6. Verify export/import round-trip and app restart with pending delete/restore mutations.
7. Keep production untouched.

## Evidence boundary

The audit is based on branch source inspection and development database metadata/policy/privilege queries. An attempted authenticated-role update test was blocked by missing SQL UPDATE privileges on the four child tables; the attempted transaction did not complete. No data changes were intentionally made by that test. No local test suite was executed. The follow-up grant migration has not been applied. No production project was accessed or modified.
