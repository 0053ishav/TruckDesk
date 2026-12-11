# Truck Desk authentication and first-owner setup

**Status:** Clerk authentication UI and onboarding are implemented on `feature/supabase-foundation`. The Clerk-to-Supabase integration, migration and Edge Functions must be configured/deployed before the first account can complete onboarding.

## Authentication model

- Clerk is the identity provider for Expo Android and Next.js web.
- Supabase provides PostgreSQL, Row Level Security and private Storage; Supabase Auth is not used for application sign-in.
- Email/password and Google OAuth are configured in Clerk. Google OAuth provider setup is an owner-operated Clerk dashboard task.
- Clerk session tokens are passed to Supabase through the documented third-party auth integration.
- `profiles.id`, `workspace_members.user_id` and `workspaces.created_by` store the Clerk user ID directly as text.
- Workspace-scoped business records continue to reference `workspace_id`; they do not duplicate Clerk IDs.
- RLS compares the Clerk JWT `sub` claim directly with workspace membership.
- Driver logins, invitations, manager roles and public multi-tenant signup are not part of this pilot.

## Legacy account linking and first-owner bootstrap

The migration carries forward existing Supabase Auth emails. On a verified Clerk login, the `sync-clerk-user` Edge Function:

1. Reads the Clerk subject from the authenticated JWT.
2. Verifies the user's primary email through the Clerk Backend API.
3. Calls `ensure_clerk_profile` with the exact Clerk user ID.
4. If a legacy profile exists with that verified email, re-keys its primary ID to the Clerk ID. Foreign keys cascade the change to workspace membership and workspace ownership, preserving the existing workspace and financial records.
5. Otherwise creates a profile whose ID is the Clerk ID.

This is profile provisioning, not an internal-ID mapping. The returned Truck Desk user ID is exactly the Clerk user ID.

The `bootstrap-owner` Edge Function additionally checks the verified primary email against the server-side `TRUCK_DESK_OWNER_EMAIL` allowlist before it calls the one-time `bootstrap_owner_workspace` RPC. The RPC creates the workspace and owner membership atomically. Clerk Organizations are not the workspace authorization source; Truck Desk's `workspaces` and `workspace_members` tables remain authoritative.

## Required deployment steps

1. Back up the existing Supabase database before applying the Clerk identity migration.
2. Configure Clerk as a Third-Party Auth provider in Supabase Dashboard → Authentication → Third-Party Auth. Ensure the Clerk session token includes `role: authenticated`.
3. Configure the public Clerk publishable key and Supabase URL/publishable key in `apps/mobile/.env` and `apps/web/.env.local`.
4. Set the Supabase Edge Function secret `CLERK_SECRET_KEY`. Set `TRUCK_DESK_OWNER_EMAIL` to the exact allowlisted first-owner email.
5. Apply the reviewed migration with `supabase db push`.
6. Deploy `sync-clerk-user` and `bootstrap-owner` with JWT verification enabled.
7. Rebuild the Android native development build after Clerk native components are configured.
8. Test sign-in on Android and web. Confirm the existing workspace membership and records remain accessible before using the app with real financial data.

Never place Clerk secret keys or Supabase service-role/secret keys in mobile or browser bundles. Do not treat CI builds as proof of a live Clerk sign-in or a successfully applied migration.

## Operational notes

- The first successful owner bootstrap wins. Do not expose the bootstrap function before the owner allowlist is configured.
- A verified email is required for legacy account linking. If an old account's email has changed, do not create a second workspace or manually rewrite ownership; resolve the account link deliberately.
- Supabase RLS remains the data security boundary. Clerk authenticates the user; it does not replace workspace authorization.
- Clerk Organizations are enabled in the dashboard but are not connected to Truck Desk workspace membership.
- Mobile operational records remain SQLite-first; authentication does not imply that cloud sync is fully enabled.
