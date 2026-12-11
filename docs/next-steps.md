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
- Apply `20261211143000_add_mobile_profile_backup_keys.sql` before using the Android cloud-backup action.
- Deploy the `bootstrap-owner` Edge Function with JWT verification enabled.
- Set the server-only Edge Function secret `TRUCK_DESK_OWNER_EMAIL` to the intended first owner's email.
- Add the web and mobile callback URLs to Supabase Auth URL Configuration.
- Keep email confirmation enabled and configure SMTP before production use.

Do not put a service-role/secret key or owner allowlist into either app's public environment variables. The mobile profile-backup action will fail until its source-key migration is applied to the live project.

## 5. Current implementation status\n\nThe authenticated web companion now includes a workspace-scoped vehicle and driver register at `/vehicles`: add/edit/archive vehicles, add drivers, and maintain the current driver assignment while retaining assignment history. These operations use the signed-in Supabase session and existing Row Level Security policies. The web dashboard links to the register and shows the active vehicle count.\n\nImportant boundary: the Android operational screens still use on-device SQLite. The web vehicle register is cloud-backed, but it does not yet sync with the Android SQLite database or the trip/expense records. Do not assume records entered on Android will appear on web. The next engineering milestone should be an explicit, account-scoped mobile sync design with migration/recovery tests before enabling cloud writes from the device.\n\n## 6. Run the apps

```bash
pnpm --filter web dev
pnpm --filter mobile start
```

Use an Expo development build for stable mobile email callbacks; Expo Go generates a different redirect URL. Mobile trip and financial records still use SQLite only. The manual cloud backup currently covers the truck and driver register only.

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
