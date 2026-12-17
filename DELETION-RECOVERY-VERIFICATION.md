# Truck Desk — Deletion Recovery Verification

**Status:** Interim engineering report — NOT COMPLETE  
**Branch:** `feature/deleted-items`  
**Development Supabase:** `baiwshdmbntujpxaecxg`  
**Production:** Not accessed or modified

## Current implementation

- Recoverable deletion and restore code exists for trips, collections, expenses, driver settlements and settlement payments.
- Local trip-group delete/restore uses SQLite transactions and preserves independently deleted child state.
- Development Supabase already has the `deleted_at` migration and authenticated financial UPDATE grants applied and inspected.
- The branch now uses server-managed `sync_version` row counters, compare-and-update uploads, local outbox high-water marks and protection against applying an own-upload echo over a newer local mutation. The corresponding migration has been applied and verified in development.
- SQLite schema v21 stores remote row versions and acknowledged local outbox sequence checkpoints.
- Local export format v3 accepts schema v21; an explicit deleted-group export/import round-trip test has been added.
- Deleted Items now shows pending / failed / up-to-date sync state from the existing local queue and keeps the existing screen/navigation flow.

## Task status

| Task | Status | Evidence / remaining proof |
|---|---|---|
| DEL-001 | Complete | Code/schema/sync audit recorded in `DELETION-RECOVERY-AUDIT.md`. |
| DEL-002 | Partial | Server-managed row-version strategy replaces timestamp-based concurrency; execution and multi-device proof remain. |
| DEL-003 | Complete | `deleted_at` and financial UPDATE grant migrations applied to development only; schema, policies and privileges inspected. |
| DEL-004 | Partial | RLS and SQL privileges inspected; rollback-only JWT-claim exercises exist. Real authenticated app and real non-owner member tests remain. |
| DEL-005 | Partial | Server-managed row-version strategy and development migration are verified; automated local sync/race tests pass, while real multi-device concurrency proof remains. |
| DEL-006 | Complete | Atomic trip-delete rollback test executed successfully in CI. |
| DEL-007 | Complete | Restore guards and atomic trip-restore rollback test executed successfully in CI. |
| DEL-008 | Partial | Automated database and account regression suite executed successfully (73/73); full device/app regression remains. |
| DEL-009 | Complete | Schema-v21 export/import round-trip test passed in CI, preserving trip-group tombstones. |
| DEL-010 | Partial | Upload payloads include deletion state and compare-and-update uses development `sync_version`; live app/cloud verification remains. |
| DEL-011 | Partial | Change-feed download applies tombstones; real second-device verification remains. |
| DEL-012 | Partial | Version CAS, conflict snapshots and local race tests are implemented; real two-device stale-write/conflict verification remains. |
| DEL-013 | Partial | Restore upload/download paths exist; real two-device restore verification remains. |
| DEL-014 | Partial | Durable outbox and high-water-mark race test pass in CI; app-restart and offline-device retry verification remains. |
| DEL-015 | Partial | Local parent/child transactions and ordered application exist; cloud partial-failure and two-device dependency tests remain. |
| DEL-016 | Partial | Deleted Items reports local pending/failed/synced state; device/offline usability verification remains. |
| DEL-017 | Partial | Existing screen states and restore flow audited; refresh/status changes added; manual owner verification remains. |
| DEL-018 | Complete | Automated database test suite executed: 73 passed, 0 failed, including deletion, restore and rollback tests. |
| DEL-019 | Partial | Database/sync contract suite executed successfully (73/73); real two-device convergence and offline restart/retry checks remain. |
| DEL-020 | Pending | No two-device test has been performed. |
| DEL-021 | Partial | SQL-level policy/privilege exercises exist; real authenticated, non-owner and regression tests remain. |
| DEL-022 | Pending | No manual non-technical owner test has been performed. |
| DEL-023 | Partial | CI evidence is recorded here; device/build and two-device verification evidence remain outstanding. |
| DEL-024 | Partial | Draft production rollout/rollback plan added in `DELETION-RECOVERY-ROLLOUT-PLAN.md`; requires review and explicit approval. Production remains untouched. |

## Tests

**Executed in this work session:**
- Development Supabase schema verification: 8/8 version columns, 8/8 triggers and function present.
- Rollback-only trigger behavior probe: insert followed by update produced version 2.
- Supabase issue scan: existing warnings recorded above; no unrelated remediation was performed.

**Executed in GitHub Actions for commit `9ebb91aa08313049d332b93a0af97236e12fa9ca`:**
- Mobile database and account persistence tests: **73 passed, 0 failed**.
- Web lint: passed.
- Mobile lint: passed.
- TypeScript typecheck: passed.
- Web production build: passed.
- CodeQL: passed.
- Dependency review: passed.
- Android fingerprint comparison: passed; native APK build was skipped because the fingerprint was unchanged.
- Expo validation / Android export: failed at Expo Doctor before export. Expo SDK 58 reports six dependency-version mismatches already present on `main`: `@expo/ui`, `expo`, `expo-router`, `react-native-worklets`, `expo-background-task`, and `expo-task-manager`. The feature branch package manifest matches `main`. Resolving this requires dependency and lockfile updates, which have not been made.
- Required CI therefore remains failed solely because Expo validation did not pass.

The database test run includes the migration fixtures, export/import tombstone round trip, outbox behavior, independently deleted child restoration, settlement payment recovery, and injected transaction rollback checks. No claim is made that real-device, real authenticated-session, or two-device tests have passed.

**Still not executed:** real authenticated app-session tests, real non-owner member tests, manual owner usability tests, or two-device online/offline convergence tests.


## Migration status

| Migration | Development | Production |
|---|---|---|
| `20261216110000_add_recoverable_deleted_at.sql` | Applied and inspected | Untouched |
| `20261217110000_grant_authenticated_financial_updates.sql` | Applied and inspected | Untouched |
| `20261217120000_add_authoritative_sync_versions.sql` (recorded by Supabase as `20261217111307`) | Applied; 8 columns, 8 triggers and trigger behavior verified | Untouched |

## Required next gates

1. Run authenticated owner/non-owner SQL checks in development; the migration itself is applied and its schema/trigger behavior is verified.
2. Execute the mobile database test suite.
3. Install the development build and verify delete/restore through the real owner session.
4. Complete the two-device online/offline matrix, including stale update, stale restore, newer restore, app restart and retry.
5. Update this report with actual device/build identifiers and test results.
6. Prepare a production-only rollout/rollback plan for review. Production remains untouched unless separately approved.
