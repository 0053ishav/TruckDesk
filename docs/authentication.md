# Truck Desk authentication and first-owner setup

**Status:** Authentication UI and onboarding implementation is on `feature/supabase-foundation`. The migration and Edge Function must be deployed/configured before the first account can complete onboarding.

## Authentication model

- Email + password for the first owner.
- Supabase Auth is the single identity provider for Expo mobile and Next.js web.
- Email confirmation is expected to remain enabled.
- Password recovery uses Supabase's email flow and PKCE code exchange.
- Mobile persists sessions using the existing chunked Expo SecureStore adapter.
- Next.js uses `@supabase/ssr` cookie sessions and its existing proxy refresh.
- Driver logins, invitations, manager roles, and public multi-tenant signup are not part of this pilot.

## Restricted first-owner bootstrap

The signup UI is present, but **signup alone does not grant access to fleet data**.

1. The user creates an email/password Auth account.
2. Supabase sends an email confirmation link.
3. The user verifies the email and signs in.
4. The app collects the owner's display name and workspace name.
5. The app invokes the `bootstrap-owner` Edge Function.
6. The function validates the JWT with Supabase Auth, requires a confirmed email, and checks the server-side `TRUCK_DESK_OWNER_EMAIL` allowlist.
7. The function calls `public.bootstrap_owner_workspace`, a transaction-safe, one-time bootstrap RPC. The function serializes attempts with a transaction-scoped advisory lock and refuses to run after any workspace exists.
8. The RPC creates the profile, workspace, and owner membership atomically.

The RPC is executable only by `service_role`; it is not callable by anon or authenticated client roles. The Edge Function is the only intended caller. Never move the service-role key into mobile, browser, or `NEXT_PUBLIC_` variables.

## Required deployment steps

1. Review and apply `supabase/migrations/20261211100000_bootstrap_first_owner.sql` to the Truck Desk Supabase project through the normal migration workflow.
2. Deploy `supabase/functions/bootstrap-owner/index.ts` as the `bootstrap-owner` Edge Function with JWT verification enabled.
3. Configure the Edge Function secret `TRUCK_DESK_OWNER_EMAIL` to the exact email address intended for the first owner. Do not commit this email or any key to source control.
4. The `@supabase/server` runtime reads the project's `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`, and `SUPABASE_JWKS` automatically. Set only the custom `TRUCK_DESK_OWNER_EMAIL` Edge Function secret; do not manually copy a secret key into code or either app.
5. In Supabase Auth URL Configuration, add the exact web callback URL (for local development, `http://localhost:3000/auth/callback`) and the mobile callback for the build variant you use: `truckdesk-dev://auth/callback` (development), `truckdesk-preview://auth/callback` (preview), or `truckdesk://auth/callback` (production). For Expo Go, the redirect URI differs; use a development build with the configured scheme for stable email links.
6. Keep email confirmation enabled. Configure a production SMTP provider before relying on signup/password reset email delivery; the default Supabase email sender is rate-limited and best-effort.
7. Set the Project URL and publishable key in `apps/web/.env.local` and `apps/mobile/.env`, then restart both development servers.

## Important operational notes

- The first successful owner bootstrap wins. Do not share the configured owner email or expose the bootstrap function before the allowlist is set.
- If the owner email is wrong or the function is not deployed, signup may create an Auth user but onboarding fails closed. Correct the Edge Function secret before trying again.
- Do not disable email confirmation to make the flow appear easier. Mobile email links need the correct redirect allowlist and a development/production build with the variant-specific scheme.
- Password recovery exchanges the PKCE code before allowing a password update.
- The web dashboard is a protected placeholder until the fleet data screens are connected to Supabase.
- Mobile operational screens remain SQLite-first; authentication does not imply cloud sync.
