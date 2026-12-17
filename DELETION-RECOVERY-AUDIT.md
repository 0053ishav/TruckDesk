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

- Migration history did not contain `20261216110000_add_recoverable_deleted_at` at audit time.
- The five in-scope cloud tables have RLS enabled.
- The existing SELECT policies are workspace-member scoped.
- Existing INSERT policies require workspace owner membership.
- Trips already have an owner-scoped UPDATE policy.
- Collections, expenses, settlements and settlement payments had only narrow UPDATE policies for void transitions. Those policies require `voided_at` to change and do not authorize setting or clearing `deleted_at`.
- The pending recoverable-deletion migration has therefore been updated to add explicit owner-scoped UPDATE policies for those four financial tables. The migration has **not** been applied.

## Remaining blockers / proof required

1. Apply the updated migration to development only, after explicit approval.
2. Verify RLS behavior using authenticated owner and non-owner test identities, including attempts to change workspace ownership.
3. Resolve or formally accept the timestamp-based row conflict limitation before claiming stale-device resurrection is prevented.
4. Execute the database test suite; the GitHub connector did not expose a runnable workflow in this session.
5. Complete two-device online/offline integration tests.
6. Verify export/import round-trip and app restart with pending delete/restore mutations.
7. Keep production untouched.

## Evidence boundary

The audit is based on branch source inspection and read-only development database metadata/policy queries. No local test suite was executed. No database schema was changed. No production project was accessed or modified.
