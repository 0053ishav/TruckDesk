# What to do next — Founder checklist

## 1. Pull the active branch

```bash
git fetch origin
git switch feature/supabase-foundation
git pull origin feature/supabase-foundation
```

If the branch is not local: `git switch --track origin/feature/supabase-foundation`.

## 2. Install

Use Node 22.13+ and pinned pnpm:

```bash
node --version
corepack enable
corepack prepare pnpm@11.15.1 --activate
pnpm install
```

## 3. Configure app credentials

In Supabase Dashboard → Truck Desk project → Connect, copy Project URL and Publishable key (starts with `sb_publishable_`). Create `apps/web/.env.local` and `apps/mobile/.env`, using root `.env.example`. Do not paste credentials into chat or commit them.

## 4. Configure and deploy Clerk authentication

Follow [Authentication and first-owner setup](./authentication.md). In short:
- Configure Clerk as a Third-Party Auth provider in Supabase and ensure the Clerk session token contains `role: authenticated`.
- Set the Clerk publishable key plus Supabase URL/publishable key in the web and mobile environment files.
- This is a development setup with no legacy Supabase Auth accounts. Apply the Clerk identity migration to the intended development database, then deploy `sync-clerk-user` and `bootstrap-owner` with JWT verification enabled.
- Set the server-only Edge Function secrets `CLERK_SECRET_KEY` and `TRUCK_DESK_OWNER_EMAIL`.
- Configure email/password and Google OAuth providers and redirect URLs in Clerk, not Supabase Auth.
- Apply the new timestamped migrations below in order after confirming the existing baseline and history markers are already recorded remotely. These include the workspace change feed, sync revision safeguards and Clerk identity migration.

Repository-only source-key migrations that must be applied to the existing Supabase project before using each matching backup action:

1. `20261211100000_bootstrap_first_owner.sql` — secure first-owner workspace bootstrap RPC.
2. `20261211143000_add_mobile_profile_backup_keys.sql` — truck and driver register.
3. `20261211160000_add_trip_mobile_backup_keys.sql` — trip headers.
4. `20261211170000_add_trip_collection_mobile_backup_keys.sql` — freight collections.
5. `20261211180000_add_trip_expense_mobile_backup_keys.sql` — trip expenses.
6. `20261211190000_add_driver_settlement_mobile_backup_keys.sql` — driver settlement due and individual payments.
7. `20261211200000_add_workspace_change_feed.sql` — private workspace change feed and pull RPC.
8. `20261211210000_add_financial_sync_versions.sql` — server-side revision safeguards for financial rows.
9. `20261211220000_add_assignment_sync_versions.sql` — server-side assignment revision safeguards.
10. `20261212090000_migrate_supabase_auth_to_clerk.sql` — direct Clerk user IDs and removal of the Supabase Auth identity dependency.

Do not put a service-role/secret key or owner allowlist into either app's public environment variables. Do not reapply the squashed baseline to the existing cloud project or rewrite remote migration history.

## 5. Current implementation status

The authenticated web companion includes a workspace-scoped vehicle and driver register at `/vehicles`.

The Android app remains SQLite-first. Automatic two-way workspace synchronization is implemented for the eight operational record types:

- Vehicles and drivers, including archive state.
- Vehicle/driver assignment history.
- Trip headers and their original vehicle/driver links.
- Each freight collection as an independent receipt.
- Each trip expense as an independent ledger row.
- Driver settlement obligations and each actual/partial payment as separate rows.

The sync coordinator verifies workspace membership, pulls a bounded server-revision change feed into a durable local inbox, applies supported cloud changes in dependency order, uploads local outbox records only after the cloud pull is caught up and no inbox items remain unresolved, then pulls again to confirm server state. Cloud revisions win concurrent edit races. Financial corrections remain void/reversal records; the sync layer does not intentionally delete financial history.

The Android app starts sync when the signed-in workspace becomes ready, when the app returns to the foreground, and as the user navigates. A persistent in-app status banner reports successful sync, pending changes or errors and supports manual retry. After a sync error, the app retries with bounded exponential backoff while it remains active, so a connection that returns during foreground use is picked up automatically. This is foreground synchronization, not a guaranteed background service; returning to the app also triggers an immediate retry.

The profile screen no longer exposes the older independent one-way backup buttons because they could compete with the automatic sync path. Internal source-key backup helpers remain for the owner-confirmed reconciliation of version 2 local exports. Keep local SQLite intact and maintain a separate JSON export; automatic sync is not a substitute for a recovery export.

Android Settings → Data & Privacy exports all eight local operational tables, including assignment history, as a versioned JSON file. Version 2 preserves the opaque source-device ID needed for safe cloud reconciliation, but does not export account/workspace identity or backup checkpoints. Native restore is owner-only, atomic and limited to an empty database. Reconciliation against existing cloud records is required before the restore safety lock is cleared. Version 1 exports without device provenance remain local-only.

**Important deployment boundary:** automatic sync is implemented in the repository but is not live until the Supabase migrations and Edge Functions are applied to the intended development project and Clerk Third-Party Auth is configured. CI success does not prove live RLS or device synchronization.

## 6. Run the apps

```bash
pnpm --filter web dev
pnpm --filter mobile start
```

Use an Expo development build for stable mobile email callbacks; Expo Go generates a different redirect URL.

## 7. Run checks

```bash
pnpm --filter @truck-desk/domain typecheck
pnpm --filter mobile lint
pnpm --filter web lint
pnpm --filter mobile exec tsc --noEmit
pnpm --filter web build
pnpm --filter mobile test:database
```

For Android native verification, use the CI debug-APK job and then install/test on a physical device. A successful JS export is not proof that the native Android build or device flow works.

## 8. Next implementation priorities

1. Fixes in the automatic sync path are covered by registration-normalization and vehicle archive propagation tests. Run the full CI suite after every sync change.
2. Configure Clerk and Supabase Third-Party Auth, then apply the timestamped development migrations in order and deploy `sync-clerk-user` and `bootstrap-owner`.
3. Verify live sign-up, sign-in, first-owner workspace bootstrap, membership RLS and profile provisioning.
4. Complete physical Android acceptance testing: create a truck, driver, trip, multiple freight collections, expenses, driver due and partial payments; verify the same records from a second device and from the web register.
5. Test offline edits, reconnect/retry, concurrent edits, cloud archive/reactivation, pending sync errors and restart recovery.
6. Complete the owner-only local restore workflow on a physical device: file selection/cancellation, invalid files, manager/viewer denial, owner confirmation, successful restore, restart persistence and cloud reconciliation.
7. Complete recovery and data deletion procedures before production use.

## Safety

Never share a service-role/secret key. Do not run `supabase db reset` against the cloud project. Do not use real personal data until onboarding, RLS tests, backups and recovery are complete. Keep SQLite intact. Neither the partial cloud backup nor the JSON-text share action is a proven restore point.
