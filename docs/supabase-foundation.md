# Truck Desk — Supabase Foundation

**Status:** Cloud schema deployed; repository foundation added on `feature/supabase-foundation`.  
**Project:** Truck Desk / `baiwshdmbntujpxaecxg` · **Region:** ap-south-1 (Mumbai) · **Database:** PostgreSQL 17

## Architecture

One Supabase project; Auth; PostgreSQL; RLS; private Storage. Expo Android is primary, Next.js web is companion. Every private business row has `workspace_id`. Owner-only first release; no driver login. The mobile app remains SQLite-first. A manual, one-way backup now covers only the truck and driver register; trip and financial records remain local-only.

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
- Workspace data reads check membership by `auth.uid()`; owner policies govern writes.
- No manager/viewer UI or invitations in first release.
- All 16 public application tables have RLS enabled.
- Financial tables expose SELECT/INSERT and column-level UPDATE of `voided_at` and `void_reason`.
- Service directory is authenticated read-only; no anon grants.
- Never authorize using editable `user_metadata`. Avoid broad `SECURITY DEFINER` functions.

## Storage

Private buckets: `trip-receipts`, `vehicle-documents`. Object keys must begin with the workspace UUID: `<workspace_uuid>/<vehicle_uuid>/<record_uuid>/<filename>`. Allowed types PDF/JPEG/PNG/WebP; 10 MiB max. Use short-lived signed URLs.

## Migration history and baseline strategy

Remote versions:

1. `20261210190936_initial_workspace_operations_and_compliance_schema`
2. `20261210191003_fix_workspace_rls_policy_scope`
3. `20261210191024_deduplicate_rls_policies_and_index_foreign_keys`

The repository stores a squashed clean-install baseline in the first SQL file. It contains the schema, corrected tenant predicates, policies and supporting indexes. The second and third files are intentional no-op history markers. This aligns local and remote migration versions while allowing a clean local database to build the final schema.

The mobile profile backup key migration `20261211143000_add_mobile_profile_backup_keys.sql` is repository-only and has not been applied to the live project. Apply it through the reviewed deployment workflow before using the mobile cloud backup button.

Do not reapply the baseline to the existing cloud project or rewrite remote history. For future changes, inspect `supabase migration --help` and `supabase db --help`, create a new timestamped migration, test locally, then push through a reviewed workflow.

## Environment

Create ignored files `apps/web/.env.local` and `apps/mobile/.env`. Copy Project URL and Publishable key from Supabase Dashboard → Connect:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Never use `sb_secret_...` or legacy `service_role` in either app.

## Auth onboarding is not implemented

Next: create Auth user, profile, workspace, owner membership and first vehicle through a trusted server-side onboarding flow. Do not let client code insert arbitrary workspace/member rows. Any privileged function requires a separately reviewed design and strict identity checks.

## Known limitations

The profile backup is one-way and limited to vehicles and drivers. No trip/collection/expense/settlement sync, no download of web changes to Android, no driver assignment-history sync, no Storage upload UI, and no production full-database backup/export/delete workflow yet. The new source-key migration must be applied before the mobile backup can work against the live database.
