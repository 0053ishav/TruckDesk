# Truck Desk — Supabase Foundation

**Status:** Existing workspace schema is deployed. The application integration, auth/onboarding code, mobile backup code and source-key migrations are in `feature/supabase-foundation`. The source-key migrations listed below are repository-only until deliberately applied to the existing project.

## Architecture

Clerk provides identity; Supabase provides PostgreSQL, RLS and private Storage. Expo Android is primary, Next.js web is companion. Every private business row is workspace-scoped. Clerk user IDs are stored directly as text in profiles and workspace membership; operational rows reference workspace_id. First release is owner-only; no driver login.

The Android app remains SQLite-first. Manual, one-way backup is available in separate dependency-ordered actions; it is not two-way sync and is not a complete backup/restore system.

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

The following mobile source-key migrations are committed in the repository but must be applied to the existing Supabase project before the matching Android backup action is used:

1. `20261211143000_add_mobile_profile_backup_keys.sql` — stable source keys for vehicles and drivers.
2. `20261211160000_add_trip_mobile_backup_keys.sql` — stable trip source keys and freight non-negative constraint.
3. `20261211170000_add_trip_collection_mobile_backup_keys.sql` — stable collection source keys.
4. `20261211180000_add_trip_expense_mobile_backup_keys.sql` — stable expense source keys.
5. `20261211190000_add_driver_settlement_mobile_backup_keys.sql` — stable settlement and payment source keys.

Apply these only through a reviewed migration workflow. Do not run a cloud reset.

## Authentication and first-owner setup

Clerk is the only application identity provider; no Supabase Auth accounts are created or used. The Clerk JWT subject is stored directly as the user ID in profiles and workspace_members. A trusted Edge Function verifies the signed-in Clerk user and provisions a profile with that same ID; there is no legacy-account lookup or email-based linking. First-owner bootstrap is a separate trusted Edge Function protected by a server-side email allowlist. The bootstrap RPC is not executable by anon/authenticated clients.

See [Authentication and first-owner setup](./authentication.md) for deployment steps. Keep email confirmation enabled and configure SMTP before production use.

## Mobile backup coverage and limitations

Separate explicit one-way actions cover:
- Primary vehicle and saved driver register.
- Trip headers and original vehicle/driver links.
- Freight collections, preserving each advance/subsequent collection as a separate row.
- Trip expenses, preserving expense rows independently from freight collections and driver settlements.
- Driver settlement obligation followed by each actual/partial driver payment as its own ledger row.

The actions depend on the preceding records being backed up first. They use stable device-scoped source keys, account binding, local checkpoints and conflict checks. Retries are designed to be idempotent. Cloud-side voids are preserved and never reversed by mobile backup. Local edits/deletions after backup pause the operation instead of silently overwriting or erasing financial history.

Not included: assignment-history backup, downloading web changes to Android, two-way sync, receipt/document upload UI, full database backup/restore, or production data export/deletion workflow. Local SQLite remains the operational source on Android; do not delete it or treat the cloud copy as the only record.


## Automatic sync implementation status

The mobile SQLite schema is now version 13 and includes the first local-sync foundation:

- A durable, ordered outbox records inserts, updates and deletes for all eight operational tables.
- SQLite triggers write each event in the same transaction as the business-data mutation, so an offline edit is not lost if the app closes.
- Each event has a stable event ID, entity and record identity, operation, immutable row snapshot, retry count and delivery marker.
- A runtime suppression switch is available for applying cloud snapshots without re-enqueuing those writes.
- A persistent pull cursor and last-successful-sync timestamp are reserved for the cloud sync coordinator.

**This is groundwork, not a completed two-way sync release.** No automatic cloud upload/download is enabled yet, and the existing explicit backup actions remain unchanged. The next stages are the workspace-scoped cloud change protocol, deterministic remote-to-local mapping, pull/apply, queued push, and auth/app-resume/network-recovery orchestration. Do not mark outbox events delivered until the matching cloud operation is confirmed.

The sync protocol must not use device clocks as a conflict authority. Ordinary profile/trip edits can use server-controlled revisions; collections, expenses and driver payments must preserve their ledger semantics, with financial corrections represented as void/reversal records rather than destructive overwrite. A stale offline operation must remain recoverable and must never silently erase a financial event.


## Workspace change feed and durable pull inbox

The next sync stage adds a private, workspace-scoped PostgreSQL change feed. Database triggers capture inserts, updates and deletes for the eight mirrored operational tables, including full row snapshots. A per-workspace revision row is locked during each write so revisions follow transaction commit order rather than relying on device clocks or an ordinary sequence.

The feed is not directly exposed to clients. Authenticated clients call `pull_workspace_changes`, which verifies the requested workspace against the signed-in user's membership, validates the cursor and returns a bounded page. The initial migration also seeds a dependency-ordered snapshot of existing cloud records so a newly installed device does not start from an empty history.

Mobile now stores downloaded changes in a durable SQLite inbox and advances the pull cursor in the same transaction. It validates workspace identity, table names, record IDs, payload ownership and revision ordering before accepting a page. Workspace changes are blocked when local business data exists, preventing two businesses from being mixed on one device.

**The inbox is not yet applied to operational tables, and local outbox events are not yet uploaded.** This stage deliberately separates reliable delivery from entity mapping and conflict policy. Automatic sync is still not enabled.

## Environment

Create ignored files `apps/web/.env.local` and `apps/mobile/.env`. Copy Project URL and Publishable key from Supabase Dashboard → Connect:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Never use `sb_secret_...` or legacy `service_role` in either app.
