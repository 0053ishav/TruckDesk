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
- Deleted Items shows pending / failed / up-to-date sync state from the existing local queue and keeps the existing screen/navigation flow.
- Home, Trips, Expenses and Trip Details now have pull-to-refresh that runs the authenticated workspace sync before re-querying local records.
- A shared SQLite change-listener hook refreshes the focused screen when cloud sync applies relevant local row changes. The SQLite provider enables change events.
- Foreground sync now polls every 30 seconds while the app is active, so another device's changes are discovered without navigating away and reopening a screen. This is periodic foreground sync, not instant push/realtime delivery.
- Manual and foreground sync share an in-flight coordinator to avoid overlapping sync runs.

## Founder-reported manual verification — 18 December 2026

The founder reported all 13 manual checks as **Pass** on the development build:

1. Basic trip delete and restore.
2. Individual collection delete and restore.
3. Individual expense delete and restore.
4. Settlement and payment delete and restore.
5. Online sync from Device A to Device B.
6. Online restore from Device B to Device A.
7. Offline deletion survives app restart.
8. Offline restoration survives app restart.
9. A stale device cannot resurrect a deletion.
10. A newer intentional restore wins correctly.
11. Repeated sync creates no duplicates.
12. Export/import preserves deletion state.
13. Owner can use Deleted Items independently.

The founder also reported a remaining usability issue: a second device did not refresh the visible screen until navigation caused the screen/API to reload. The follow-up implementation adds pull-to-refresh to Home, Trips, Expenses and Trip Details, a focused-screen SQLite change listener, and a 30-second foreground sync poll. **These new refresh changes still require a fresh Android build and manual verification.**

This section records founder-reported results; no device logs, screenshots or independent observation were captured by the implementation agent.

## Task status

| Task | Status | Evidence / remaining proof |
|---|---|---|
| DEL-001 | Complete | Code/schema/sync audit recorded in `DELETION-RECOVERY-AUDIT.md`. |
| DEL-002 | Partial | Server-managed row-version strategy documented and implemented; edge-case automated contract coverage remains. |
| DEL-003 | Complete | `deleted_at` and financial UPDATE grant migrations applied to development only; schema, policies and privileges inspected. |
| DEL-004 | Partial | RLS and SQL privileges inspected; real authenticated non-owner member test remains. |
| DEL-005 | Complete | Server-managed row-version strategy and development migration verified; founder reports stale-device and newer-restore manual checks passed. |
| DEL-006 | Complete | Atomic trip-delete rollback test executed successfully in CI. |
| DEL-007 | Complete | Restore guards and atomic trip-restore rollback test executed successfully in CI. |
| DEL-008 | Partial | Automated database/account regression suite executed successfully (73/73); broader app regression remains. |
| DEL-009 | Complete | Schema-v21 export/import round-trip test passed in CI; founder also reports manual export/import preservation passed. |
| DEL-010 | Complete | Founder reports online deletion converges from Device A to Device B. |
| DEL-011 | Complete | Founder reports cloud tombstones reach the second device. |
| DEL-012 | Complete | Founder reports stale-device protection and newer intentional restore both passed on two devices. |
| DEL-013 | Complete | Founder reports restore from Device B propagates to Device A. |
| DEL-014 | Partial | Founder reports offline delete/restore survive app restart; transient retry/backoff and auth-expiry cases need explicit evidence. |
| DEL-015 | Complete | Founder reports trip group and settlement/payment group delete/restore checks passed without duplicates. |
| DEL-016 | Partial | Pull-to-refresh, SQLite change listener and 30-second foreground sync poll implemented; fresh-build verification remains. |
| DEL-017 | Complete | Founder reports Deleted Items can be used independently and all delete/restore categories passed. |
| DEL-018 | Complete | Automated database test suite executed: 73 passed, 0 failed, including deletion, restore and rollback tests. |
| DEL-019 | Partial | Automated database suite passes; founder reports manual sync contract scenarios passed, but deterministic tests for every mutation ordering remain to be confirmed. |
| DEL-020 | Complete | Founder-reported two-device online/offline manual matrix: all 13 listed checks passed. New screen-refresh behavior still needs retest. |
| DEL-021 | Partial | SQL-level policy/privilege exercises exist; real authenticated non-owner and cross-owner app tests remain. |
| DEL-022 | Complete | Founder reports owner can use Deleted Items independently. |
| DEL-023 | Partial | Manual evidence and implementation state recorded here; latest refresh implementation CI and fresh-build verification remain. |
| DEL-024 | Partial | Draft production rollout/rollback plan added in `DELETION-RECOVERY-ROLLOUT-PLAN.md`; requires review and explicit approval. Production remains untouched. |

## Tests

**Executed in this work session:**
- Development Supabase schema verification: 8/8 version columns, 8/8 triggers and function present.
- Rollback-only trigger behavior probe: insert followed by update produced version 2.
- Supabase issue scan: existing warnings recorded above; no unrelated remediation was performed.

**Executed in GitHub Actions for commit `b9a2bbbd583f03eeff110eb32aeed1dc22a06e16`:**
- Mobile database and account persistence tests: **73 passed, 0 failed**.
- Web lint, mobile lint, TypeScript typecheck and web production build: passed.
- CodeQL, dependency review, workspace verification and Expo validation: passed.
- Android debug APK build and Expo Android export: passed.

**Latest refresh implementation commit `77ee0e03b5bf083a72ef2b80ad1bb3a55ec88da3`:**
- GitHub Actions CI and Security workflows were created and were still pending when this report was updated. Do not treat this commit as CI-verified until both workflows complete successfully.
- No local shell/typecheck was run by the implementation agent.
- The new pull-to-refresh and auto-refresh behavior has not yet been retested on a fresh Android build.

**Still not executed / outstanding:** real authenticated non-owner member and cross-owner app tests; explicit transient-network retry and authentication-expiry tests; fresh-build verification of the new refresh behavior.

## Migration status

| Migration | Development | Production |
|---|---|---|
| `20261216110000_add_recoverable_deleted_at.sql` | Applied and inspected | Untouched |
| `20261217110000_grant_authenticated_financial_updates.sql` | Applied and inspected | Untouched |
| `20261217120000_add_authoritative_sync_versions.sql` (recorded by Supabase as `20261217111307`) | Applied; 8 columns, 8 triggers and trigger behavior verified | Untouched |

## Required next gates

1. Wait for CI and Security workflows on commit `77ee0e03b5bf083a72ef2b80ad1bb3a55ec88da3` to complete successfully.
2. Install a fresh development Android build containing the refresh changes.
3. Verify pull-to-refresh on Home, Trips, Expenses and Trip Details; verify another device's changes appear on an already-open screen within the 30-second foreground sync interval.
4. Verify pull-to-refresh while offline: local data remains visible and the screen explains that cloud updates could not be checked.
5. Complete real authenticated non-owner / cross-owner app authorization tests.
6. Explicitly test transient network retry and authentication-expiry recovery.
7. Record the device/build identifiers and final results here.
8. Review the production-only rollout/rollback plan. Production remains untouched unless separately approved.
