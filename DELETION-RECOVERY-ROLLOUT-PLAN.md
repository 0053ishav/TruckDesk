# Deletion Recovery — Production Rollout and Rollback Plan

**Status:** Draft for review — NOT APPROVED FOR PRODUCTION  
**Branch:** `feature/deleted-items`  
**Development Supabase:** `baiwshdmbntujpxaecxg`  
**Production Supabase:** `trifjgdsrzajpgatghar` — not accessed or modified

## 1. Release boundary

This plan covers recoverable deletion for trips, collections, expenses, driver settlements and settlement payments, plus server-managed row-version synchronization.

Production deployment is explicitly approval-gated. No production migration, schema inspection, data mutation, release, merge or deployment is authorized by this document.

## 2. Required pre-release gates

Do not start production rollout until every item below has evidence attached to the release record:

- [ ] DEL-001 through DEL-019 code and automated test gates are complete; tests execute successfully in CI.
- [ ] DEL-020 two-device online/offline matrix passes, including concurrent update, stale restore, newer restore, retry after app restart and parent/child ordering.
- [ ] DEL-021 real authenticated owner and non-owner authorization checks pass. SQL JWT-claim simulations alone are insufficient.
- [ ] DEL-022 manual owner usability test passes on the development build.
- [ ] DEL-023 final development verification report is approved.
- [ ] Development database has the three migrations below applied and verified.
- [ ] Production backup/PITR availability, retention window and restore procedure are confirmed by the operator.
- [ ] Current production schema, RLS policies, grants, indexes, triggers and migration history are reviewed before applying anything.
- [ ] Security warnings affecting the change-feed function and permissive UPDATE policies are reviewed and dispositioned.
- [ ] A tested release artifact, source commit SHA, migration checksums and rollback contact are recorded.

## 3. Production migration sequence

Apply only after explicit production approval, using the project's normal controlled migration process:

1. `20261216110000_add_recoverable_deleted_at.sql`
   - Adds nullable `deleted_at` fields and owner-scoped update policies for recoverable deletion.
   - Verify all five tables, RLS enabled, expected policies and active-settlement uniqueness index.
2. `20261217110000_grant_authenticated_financial_updates.sql`
   - Grants authenticated UPDATE privileges on the four financial child tables.
   - Verify authenticated has UPDATE only as intended, anon does not, and RLS remains owner/workspace scoped.
3. `20261217120000_add_authoritative_sync_versions.sql`
   - Adds server-managed `sync_version` to all eight synchronized tables and installs version-bump triggers.
   - Verify 8/8 columns, 8/8 triggers, function ownership/security properties and an insert/update version increment.

Supabase recorded the third migration in development as `20261217111307_add_authoritative_sync_versions`; confirm production migration naming/history using the actual production migration ledger rather than assuming the development record.

Run post-migration read-only checks and rollback-only behavioral probes before enabling the new app build. Do not seed or alter business data for verification.

## 4. Application rollout

- Release the exact reviewed commit and artifact; do not build from a moving branch.
- Start with a controlled owner/test workspace before broad availability.
- Confirm the app reports local pending/sync attention honestly and never treats a local save as cloud confirmation.
- Verify one create, edit, delete and restore cycle for each supported record type.
- Verify cloud convergence from a second device before expanding rollout.
- Monitor pending uploads, failed uploads/downloads, unresolved inbox rows and sync conflict counts.
- Stop expansion immediately if financial totals change unexpectedly, records duplicate, restore guards fail, or pending queues grow without recovery.

## 5. Rollback strategy

The database changes are additive and should be treated as forward-compatible. **Do not drop `deleted_at` or `sync_version`, remove triggers, or revoke grants as an emergency rollback.** Once users have written tombstones or row versions, destructive schema rollback risks data loss or breaks older/newer clients.

If a release problem occurs:

1. Stop further rollout and pause promotion of the app build.
2. Preserve the deployed database schema, tombstones, row versions, outbox/inbox and conflict snapshots.
3. If the issue is app-only and compatibility has been proven, roll back the app artifact to the last compatible build. Do not assume an older build understands recoverable deletion; test compatibility first.
4. If older clients would expose deleted rows or corrupt sync state, keep the affected feature/release gated and ship a forward-fix instead of rolling back the client.
5. If a database defect is suspected, stop sync writes through the approved operational control, capture diagnostics and use the database provider's verified PITR/restore procedure only under incident command.
6. Reconcile any writes made after the restore point before reopening sync.
7. Re-enable rollout gradually only after the same smoke tests and two-device checks pass.

No ad-hoc production SQL rollback should be run during an incident. Any production data restore requires a separate explicit authorization and an incident-specific recovery plan.

## 6. Go / no-go decision

**No-go** if any automated test is unexecuted or failing, any two-device scenario is unverified, any real authorization test is missing, any financial record mismatch exists, or the final development report is not approved.

**Go** only after all pre-release gates have evidence, the production operator confirms backup/restore readiness, and the user explicitly approves the production migration and release.

## 7. Current state

- Development migrations: applied and schema/trigger checked.
- Production: untouched and not inspected.
- Automated mobile test suite: source exists; execution evidence is still missing.
- Real app and two-device verification: outstanding.
- This document is a draft control plan, not production authorization.
