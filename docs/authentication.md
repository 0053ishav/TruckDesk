# Truck Desk authentication and first-owner setup

**Status:** Clerk is the only application identity provider for the Expo Android app and Next.js web companion. Supabase Auth sign-up, sign-in, sessions and user records are not used.

## Authentication model

- Clerk owns sign-up, sign-in, email/password, Google OAuth, sessions and user IDs.
- Supabase provides PostgreSQL, Row Level Security, database APIs and private Storage.
- Clerk user IDs are stored directly as text in `profiles.id`, `workspace_members.user_id` and `workspaces.created_by`.
- Operational records remain workspace-scoped and reference `workspace_id`; they do not duplicate user IDs.
- Supabase validates Clerk-issued session tokens through its Third-Party Auth integration. The Postgres `authenticated` role and `auth.jwt()` helper are used to apply RLS to the verified Clerk token; this does not create or use Supabase Auth accounts.
- The `sync-clerk-user` Edge Function verifies the signed-in Clerk user with the Clerk Backend API and provisions a profile using that exact Clerk ID. It does not link, migrate or look up another account.
- The `bootstrap-owner` Edge Function verifies the Clerk user's primary email against the server-side `TRUCK_DESK_OWNER_EMAIL` allowlist, then creates the first owner workspace.
- Truck Desk `workspaces` and `workspace_members` remain the workspace authorization source. Clerk Organizations are not wired into workspace membership.
- Driver logins, invitations, manager roles and public multi-tenant signup are outside this pilot.

## Development database migration

There are no legacy Supabase Auth accounts to migrate. The Clerk identity migration:
- Removes the profile foreign key to `auth.users`.
- Changes user identity columns from UUID to text so they can store Clerk IDs.
- Does not backfill email from Supabase Auth, match accounts by email, or re-key legacy profiles.
- Rebuilds RLS policies to compare membership IDs directly with the Clerk JWT `sub`.

Apply this migration only to the intended development project. It assumes there are no existing Supabase-authenticated users or workspace memberships that need account migration. Do not use it as a production migration plan.

## Required setup

1. Configure Clerk as a Third-Party Auth provider in Supabase Dashboard → Authentication → Third-Party Auth. Ensure Clerk session tokens include `role: authenticated`.
2. Set the Clerk publishable key and Supabase URL/publishable key in `apps/mobile/.env` and `apps/web/.env.local`.
3. Set the Supabase Edge Function secrets `CLERK_SECRET_KEY` and `TRUCK_DESK_OWNER_EMAIL`.
4. Apply the development identity migration with `supabase db push`.
5. Deploy `sync-clerk-user` and `bootstrap-owner` with JWT verification enabled.
6. Configure email/password and Google OAuth providers and redirect URLs in Clerk.
7. Rebuild the Android native development build after Clerk native components are configured.
8. Test sign-up, sign-in, sign-out, profile provisioning, first-owner bootstrap and workspace RLS on Android and web.

Never place Clerk secret keys or Supabase service-role/secret keys in mobile or browser bundles. A successful CI build is not proof of a live Clerk sign-in or a successfully applied migration.

## Operational notes

- The first successful owner bootstrap wins. Do not expose the bootstrap function before the owner allowlist is configured.
- Supabase RLS remains the data security boundary. Clerk authenticates the user; it does not replace workspace authorization.
- Mobile operational records remain SQLite-first; authentication does not imply that cloud sync is fully enabled.
