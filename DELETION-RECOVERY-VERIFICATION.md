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
| DEL-005 | Partial | Server-managed row-version strategy is implemented and its migration is applied/verified in development; automated concurrency tests remain unexecuted. |
| DEL-006 | Partial | Atomic trip-delete rollback test with injected mid-transaction failure added; execution remains pending. |
| DEL-007 | Partial | Restore guards exist; atomic trip-restore rollback test with injected mid-transaction failure added; execution remains pending. |
| DEL-008 | Partial | Active queries/totals inspected; complete regression suite not run. |
| DEL-009 | Partial | Schema-v21 export/import round-trip test added; not executed. |
| DEL-010 | Partial | Upload payloads include deletion state and compare-and-update uses development `sync_version`; live app/cloud verification remains. |
| DEL-011 | Partial | Change-feed download applies tombstones; real second-device verification remains. |
| DEL-012 | Partial | Version CAS and conflict snapshots are implemented; deterministic automated and two-device tests remain. |
| DEL-013 | Partial | Restore upload/download paths exist; real two-device restore verification remains. |
| DEL-014 | Partial | Durable outbox and retry path exist; high-water-mark race test added but not executed; restart/offline test remains. |
| DEL-015 | Partial | Local parent/child transactions and ordered application exist; cloud partial-failure and two-device dependency tests remain. |
| DEL-016 | Partial | Deleted Items reports local pending/failed/synced state; device/offline usability verification remains. |
| DEL-017 | Partial | Existing screen states and restore flow audited; refresh/status changes added; manual owner verification remains. |
| DEL-018 | Partial | Unit-test source covers deletion/restore and injected transaction rollback branches; suite has not been executed. |
| DEL-019 | Partial | Sync-contract tests cover retry, conflict and upload-echo scenarios; suite has not been executed. |
| DEL-020 | Pending | No two-device test has been performed. |
| DEL-021 | Partial | SQL-level policy/privilege exercises exist; real authenticated, non-owner and regression tests remain. |
| DEL-022 | Pending | No manual non-technical owner test has been performed. |
| DEL-023 | Pending | This is an interim report; device/build and executed-test evidence are missing. |
| DEL-024 | Partial | Draft production rollout/rollback plan added in `DELETION-RECOVERY-ROLLOUT-PLAN.md`; requires review and explicit approval. Production remains untouched. |

## Tests

**Executed in this work session:**
- Development Supabase schema verification: 8/8 version columns, 8/8 triggers and function present.
- Rollback-only trigger behavior probe: insert followed by update produced version 2.
- Supabase issue scan: existing warnings recorded above; no unrelated remediation was performed.

**Not executed:** mobile automated tests, authenticated app-session tests, real non-owner member tests, or two-device tests. A GitHub Actions run lookup for code/test commit `a8f9c33ce881475b691a289136a08a5b2efe8dc7` with event `push` returned no runs. The repository CI workflow runs on pushes to `main` or pull requests targeting `main`, not on feature-branch pushes. The connected GitHub tools do not provide a workflow-dispatch action or a way to execute `pnpm --filter mobile test:database` directly.

**Added or updated, but not executed (69 database tests are currently defined):**
- Conflict tests now increment the fake server row version.
- A race test checks that a local delete created during upload remains pending and survives the upload echo.
- Trip-group delete and restore tests inject a mid-transaction failure and assert all business-row changes and outbox events roll back.
- A local export/import test checks that trip and linked financial tombstones remain deleted.
- A local sync-status test checks pending counts and last successful sync state.
- Existing schema-version assertions were updated to v21.

No test is reported as passing until it has actually run.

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
