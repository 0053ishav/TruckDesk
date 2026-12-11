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
- Apply the mobile source-key migrations listed below before using the matching Android backup action.

Repository-only source-key migrations that must be applied to the existing Supabase project before using each matching backup action:

1. `20261211143000_add_mobile_profile_backup_keys.sql` — truck and driver register.
2. `20261211160000_add_trip_mobile_backup_keys.sql` — trip headers.
3. `20261211170000_add_trip_collection_mobile_backup_keys.sql` — freight collections.
4. `20261211180000_add_trip_expense_mobile_backup_keys.sql` — trip expenses.
5. `20261211190000_add_driver_settlement_mobile_backup_keys.sql` — driver settlement due and individual payments.

Do not put a service-role/secret key or owner allowlist into either app's public environment variables. Do not reapply the squashed baseline to the existing cloud project or rewrite remote migration history.

## 5. Current implementation status

The authenticated web companion includes a workspace-scoped vehicle and driver register at `/vehicles`.

The Android app remains SQLite-first and has separate, explicit one-way cloud backup actions. In dependency order, these back up:
- The local primary truck and saved driver register.
- Trip headers and their original vehicle/driver links.
- Each freight collection as an independent receipt.
- Each trip expense as an independent ledger row.
- Driver payment obligation first, then each actual/partial payment as a separate row.

Backup uses stable device-scoped source keys, account binding, per-record checkpoints and conflict checks. Repeated attempts are designed to be idempotent. Cloud-side voids are preserved; mobile backup does not unvoid or overwrite them. Local edits/deletions after backup pause the operation rather than silently rewriting financial history.

Android Settings → Data & Privacy now exports all eight local operational tables, including assignment history, as a versioned JSON file on Android (user-selected folder) and JSON text on iOS/web. Version 2 preserves the opaque source-device ID needed for safe cloud reconciliation, but does not export account/workspace identity or backup checkpoints. Android native restore is owner-only, atomic and limited to an empty database.

Cloud backup remains deliberately one-way and partial. Assignment history is not included in cloud backup and web edits are not downloaded to Android. Replacement-device restore is supported into an empty local database; version 2 exports can then reconcile against existing cloud records using the original device-scoped source keys. Version 1 exports without that provenance remain local-only. Do not delete local SQLite data or rely on the cloud copy as the only business record.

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

1. Verify the local export and current financial reconciliation on a physical Android device.
2. Complete native Android CI/APK verification.
3. Guarded restore validation and the atomic restore engine are implemented; see [restore-safety-design.md](./restore-safety-design.md). The engine restores only into an empty schema-v12 database, verifies row counts and foreign keys, returns reconciliation totals, and sets the durable cloud-backup lock in the same transaction. Rollback, non-empty-target and checkpoint-state rejection are covered by tests.
4. Complete CI and physical Android verification of the owner-only restore workflow: file selection/cancellation, invalid files, manager/viewer denial, owner confirmation, successful restore, restart persistence and cloud-backup blocking. Do not add merge or overwrite.
5. Extend file-based export to iOS/web and verify large-export behavior. Android now writes a timestamped JSON file to a user-selected folder.
6. Owner-confirmed cloud reconciliation is now implemented for version 2 exports with a source-device ID. It replays profile, trip, collection, expense and settlement/payment backups in dependency order and clears the safety lock only after all checks succeed. Version 1 exports without device provenance remain local-only. Complete recovery and data deletion procedures before production use.

## Safety

Never share a service-role/secret key. Do not run `supabase db reset` against the cloud project. Do not use real personal data until onboarding, RLS tests, backups and recovery are complete. Keep SQLite intact. Neither the partial cloud backup nor the JSON-text share action is a proven restore point.
