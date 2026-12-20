# Mobile State Architecture

This document defines where mobile application state belongs. It is intentionally
small and uses the existing React, Expo SQLite and Supabase stack.

## State ownership

| State | Owner | Source of truth |
| --- | --- | --- |
| Signed-in identity and session | `AuthProvider` / `useAuth()` | Clerk |
| Workspace membership and access status | `AuthProvider` / `useAuth()` | Supabase membership check |
| Workspace name and workspace-level settings | `WorkspaceProvider` / `useWorkspace()` | Supabase, loaded into shared app state |
| User preferences (theme and display currency) | `PreferencesProvider` / `usePreferences()` | SecureStore cache + user profile |
| Operational records (trucks, drivers, trips and finance) | SQLite repositories + `useSQLiteQuery()` | Account-scoped SQLite database |
| Cloud synchronization | Existing sync services | Supabase plus SQLite sync outbox/inbox |
| Temporary screen state | Individual screen/component | React component state |

## Rules

1. Keep authentication identity and workspace business details separate.
2. Do not put complete operational tables or large record collections in a
   global React Context. SQLite is the mobile operational source of truth.
3. Screens should read operational data through database functions and the
   reusable `useSQLiteQuery` hook. Query hooks refresh on screen focus and
   relevant SQLite change events.
4. Keep business calculations and validation in domain/database modules, not
   in providers or screen components.
5. Keep cloud synchronization in the existing sync services. A screen should
   not implement its own Supabase-to-SQLite synchronization.
6. Workspace and profile writes must retain server-side authorization and RLS.
   Client-side owner checks improve UX but are not a security boundary.
7. Keep form inputs, modal visibility, filters and temporary selections local
   unless multiple screens genuinely need the same state.
8. Add a provider only when a value is truly app-wide and has a clear owner.
   Do not create one provider per database table.

## Current migration

- Workspace metadata is loaded once into `WorkspaceProvider` and shared by
  Home, Settings and trip creation.
- User preferences no longer duplicate workspace business currency.
- Home dashboard, Settings truck-profile, Trips, Expenses and Trip Details reads use `useSQLiteQuery`.
- Trip and finance screens keep filters, selected trip, history expansion and pagination state local while SQLite query results remain the operational source of truth.
- Existing SQLite repositories, sync outbox/inbox and cloud sync behavior are
  retained.

## Next domain migrations

Next, extract focused domain hooks only where multiple screens need the same
business query or derived state (for example, trip finance summaries). Keep
screen-specific filters, selection and pagination local. Do not add a new
state-management dependency or move operational records into Context without
measured need.
