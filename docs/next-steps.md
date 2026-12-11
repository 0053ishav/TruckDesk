# What to do next — Founder checklist

## 1. Pull the branch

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

## 4. Configure and deploy owner authentication

Follow [Authentication and first-owner setup](./authentication.md). In short:
- Review and apply the owner-bootstrap migration.
- Apply `20261211143000_add_mobile_profile_backup_keys.sql` before using the Android truck/driver backup action.
- Apply `20261211160000_add_trip_mobile_backup_keys.sql` before using the Android trip backup action.
- Apply `20261211170000_add_trip_collection_mobile_backup_keys.sql` before using the Android freight collection backup action.
- Apply `20261211180000_add_trip_expense_mobile_backup_keys.sql` before using the Android trip expense backup action.
- Apply `20261211190000_add_driver_settlement_mobile_backup_keys.sql` before using the Android driver settlement and payment backup action.
- Deploy the `bootstrap-owner` Edge Function with JWT verification enabled.
- Set the server-only Edge Function secret `TRUCK_DESK_OWNER_EMAIL` to the intended first owner's email.
- Add the web and mobile callback URLs to Supabase Auth URL Configuration.
- Keep email confirmation enabled and configure SMTP before production use.

Do not put a service-role/secret key or owner allowlist into either app's public environment variables. The mobile profile-backup action will fail until its source-key migration is applied to the live project.

## 5. Current implementation status

The authenticated web companion includes a workspace-scoped vehicle and driver register at `/vehicles`.

The Android app now has an explicit, one-way cloud backup action in Truck profile. It backs up the local primary truck and saved driver register to the signed-in owner's workspace. It uses stable device-scoped source keys, account binding, per-record backup checkpoints and conflict checks. A device cannot silently copy its local records into a different owner's workspace. Repeated backups are idempotent, and remote edits pause backup instead of being overwritten.

Scope is intentionally limited: this is not full two-way sync. A separate manual trip backup copies trip headers and their original vehicle/driver links after the truck/driver register has been backed up. A further manual freight collection backup copies append-only customer cash receipts after trip backup, preserving each advance/subsequent collection as a separate row. A separate manual trip expense backup copies diesel, toll, driver allowance, food, loading/unloading, repair/maintenance and other trip expenses into the cloud expense ledger. Cloud-side voids are preserved and never reversed by mobile backup. Driver settlements and actual driver payments now have their own ordered backup action: the amount due is backed up first, then each payment is copied as a separate entry. Assignment history is not included, and web edits are not downloaded to Android. Local collection, expense, settlement or payment edits/deletions after backup pause the operation rather than silently overwriting or erasing financial history. Do not treat this as a complete backup of the transport business.

## 6. Run the apps

```bash
pnpm --filter web dev
pnpm --filter mobile start
```

Use an Expo development build for stable mobile email callbacks; Expo Go generates a different redirect URL. Mobile trip and financial records remain SQLite-first. Manual cloud backup covers the truck/driver register, trip headers, freight collections, trip expenses, driver payment obligations and actual driver payments in separate ordered steps. The amount owed and individual amounts paid remain separate cloud records.

## 7. Run checks

```bash
pnpm --filter @truck-desk/domain typecheck
pnpm --filter mobile lint
pnpm --filter web lint
pnpm --filter mobile exec tsc --noEmit
pnpm --filter web build
pnpm --filter mobile test:database
```

Send me the first error exactly; do not randomly change dependencies.

## Safety

Never share a service-role/secret key. Do not run `supabase db reset` against the cloud project. Do not use real personal data until onboarding, RLS tests, backups and recovery are complete. Keep SQLite intact. The profile backup is one-way and partial; do not delete app data or treat cloud backup as a full business-record backup.
