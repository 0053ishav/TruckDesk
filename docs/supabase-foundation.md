# Truck Desk — Supabase Foundation

**Status:** The existing workspace baseline is deployed. Clerk integration, onboarding, automatic mobile sync and the additional timestamped migrations are committed to `feature/supabase-foundation`. The new migrations and Edge Function changes remain repository-only until deliberately applied to the intended development project.

## Architecture

Clerk provides identity; Supabase provides PostgreSQL, RLS and private Storage. Expo Android is primary, Next.js web is companion. Every private business row is workspace-scoped. Clerk user IDs are stored directly as text in profiles and workspace membership; operational rows reference workspace_id. First release is owner-only; no driver login.

The Android app remains SQLite-first and now includes automatic two-way workspace sync for all eight operational record types. The older manual one-way backup controls are no longer exposed in the profile UI; internal source-key helpers remain for owner-confirmed restore reconciliation.

## Tables

| Area | Tables |
|---|---|
| Identity/workspace | `profiles`, `workspaces`, `workspace_members` |
| Fleet | `vehicles`, `drivers`, `vehicle_driver_assignments` |
| Trips | `trips`, `trip_collections`, `expenses` |
| Driver settlement | `driver_settlements`, `driver_settlement_payments` |
| Compliance | `service_directory`, `vehicle_documents`, `reminders`, `compliance_records`, `vehicle_maintenance_events` |

## Financial semantics

- Money is integer paise.
- Agreed freight and cash collected are separate.
- Advances and subsequent collections are individual rows.
- Trip completion does not settle freight or driver payments.
- Operating expenses, driver trip payment due, and actual driver payments remain distinct.
- Financial corrections use void markers plus replacement rows.
- Trip contribution is an operational estimate, not net business profit.
- Compliance records are labelled `user_recorded`, not government verified.

## Access model

- Workspace membership is created by trusted onboarding; the client cannot self-assign owner role.
- Users can read only their own membership row.
- Workspace data reads compare membership.user_id with the Clerk JWT `sub`; owner policies govern writes.
- No manager/viewer UI or invitations in first release.
- All 16 public application tables have RLS enabled.
- Financial tables expose SELECT/INSERT and column-level UPDATE of `voided_at` and `void_reason`.
- Service directory is authenticated read-only; no anon grants.
- Never authorize using editable `user_metadata`. Avoid broad `SECURITY DEFINER` functions.

## Storage

Private buckets: `trip-receipts`, `vehicle-documents`. Object keys must begin with the workspace UUID: `<workspace_uuid>/<vehicle_uuid>/<record_uuid>/<filename>`. Allowed types PDF/JPEG/PNG/WebP; 10 MiB max. Use short-lived signed URLs.

## Migration history and deployment discipline

The existing remote project already has its baseline workspace schema and the two historical policy/index corrections. The repository keeps a squashed clean-install baseline plus no-op history markers to preserve the remote migration sequence.

Do not reapply the baseline to the existing cloud project or rewrite remote history. New changes use timestamped migrations, reviewed and tested before deployment.

The following new timestamped migrations are committed in the repository. After confirming that the existing baseline and two historical policy/index migrations are already recorded remotely, apply these migrations in timestamp order to the intended development project:

1. `20261211100000_bootstrap_first_owner.sql` — trusted first-owner workspace bootstrap.
2. `20261211143000_add_mobile_profile_backup_keys.sql` — stable source keys for vehicles and drivers.
3. `20261211160000_add_trip_mobile_backup_keys.sql` — stable trip source keys and freight non-negative constraint.
4. `20261211170000_add_trip_collection_mobile_backup_keys.sql` — stable collection source keys.
5. `20261211180000_add_trip_expense_mobile_backup_keys.sql` — stable expense source keys.
6. `20261211190000_add_driver_settlement_mobile_backup_keys.sql` — stable settlement and payment source keys.
7. `20261211200000_add_workspace_change_feed.sql` — private change feed, ordered workspace revisions and pull RPC.
8. `20261211210000_add_financial_sync_versions.sql` — server-side financial revision safeguards.
9. `20261211220000_add_assignment_sync_versions.sql` — server-side assignment revision safeguards.
10. `20261212090000_migrate_supabase_auth_to_clerk.sql` — direct Clerk identity IDs and removal of the Supabase Auth user dependency.

Apply these only through a reviewed migration workflow. Do not run a cloud reset.

## Authentication and first-owner setup

Clerk is the only application identity provider; no Supabase Auth accounts are created or used. The Clerk JWT subject is stored directly as the user ID in profiles and workspace_members. A trusted Edge Function verifies the signed-in Clerk user and provisions a profile with that same ID; there is no legacy-account lookup or email-based linking. First-owner bootstrap is a separate trusted Edge Function protected by a server-side email allowlist. The bootstrap RPC is not executable by anon/authenticated clients.

See [Authentication and first-owner setup](./authentication.md) for deployment steps. Keep email confirmation enabled and configure SMTP before production use.

## Automatic synchronization coverage and limitations

Automatic sync covers:
- Vehicles and drivers, including archived/active state.
- Vehicle/driver assignment history.
- Trip headers and original vehicle/driver links.
- Freight collections, preserving each advance/subsequent collection as a separate row.
- Trip expenses, independent of freight collections and driver settlements.
- Driver settlement obligations and each actual/partial payment as a separate ledger row.

The Android coordinator verifies the signed-in user's workspace membership, downloads bounded workspace change-feed pages into a durable SQLite inbox, validates and applies cloud records in dependency order, uploads local outbox records only when the initial pull is caught up and no inbox changes remain unresolved, and performs a second pull to confirm server state. Each local mutation is captured by SQLite triggers in the same transaction as the business-data change. Cloud revisions win concurrent edit races; a later pull applies the server version. Financial corrections remain void/reversal records and are not treated as ordinary destructive overwrites.

The app triggers synchronization when the workspace becomes ready, when the app returns to the foreground, and during navigation. A visible status banner reports the last successful completion, pending changes and errors; tapping it retries. After a sync error, bounded exponential backoff retries while the app remains active, allowing a restored connection to be picked up without requiring a manual tap. This is foreground synchronization, not a guaranteed background service or a substitute for an independent recovery export. Returning to the app triggers an immediate attempt.

Vehicle archive state is mirrored through the local `trucks.is_active` field. The schema migration adds this field and refreshes the truck outbox triggers so archive changes are durable and included in the sync payload. Existing local trucks default to active.

The profile UI no longer exposes separate one-way backup actions because they could compete with automatic synchronization. Internal source-key backup helpers remain for owner-confirmed reconciliation of version 2 local exports. The restore engine remains restricted to an empty local database and requires reconciliation before the safety lock is cleared. Version 1 exports without source-device provenance remain local-only.

**Not yet verified:** live Clerk authentication, Supabase Third-Party Auth/RLS, deployed Edge Functions, real-device synchronization, two-device conflict behavior, offline/reconnect behavior and the complete restore flow. Repository CI and automated SQLite tests do not prove those live integrations.

## Workspace change feed and sync protocol

The private workspace-scoped PostgreSQL change feed captures inserts, updates and deletes for the eight mirrored operational tables, including row snapshots. Per-workspace revisions are serialized so change order is based on server transactions rather than device clocks or an ordinary sequence. Authenticated clients pull bounded pages through `pull_workspace_changes`, which verifies membership and cursor validity. The initial feed migration seeds existing cloud records in dependency order.

Mobile stores each page in a durable inbox and advances the cursor in the same transaction. It validates workspace identity, table names, record IDs, payload ownership and revision ordering before accepting a page. Existing local data cannot be silently mixed with a different workspace on the same device. The outbox stores immutable row snapshots, stable event IDs, retry counts and delivery state.

The coordinator blocks uploads while the first pull is incomplete or any inbox record remains unresolved. After uploading, it pulls again so server-confirmed writes and winning concurrent edits are applied locally. Unresolved records remain in the inbox with an error for retry/inspection rather than being marked applied.

## Environment

Create ignored files `apps/web/.env.local` and `apps/mobile/.env`. Copy Project URL and Publishable key from Supabase Dashboard → Connect:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Never use `sb_secret_...` or legacy `service_role` in either app.
