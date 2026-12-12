# Truck Desk

Android-first operations software for small truck owners, starting with one real truck operation in Haryana.

- Owner-first trip and money tracking: vehicles, drivers, trips, freight collections, expenses and driver settlements.
- Shared Supabase backend foundation with workspace-level isolation.
- Expo/React Native Android app is primary; Next.js web portal is companion.
- Mobile workflow is SQLite-first and offline-capable, with automatic workspace sync and a durable local outbox/inbox.
- Vehicle compliance, documents, reminders and official-service guidance are a separate logical module.
- Truck Desk is independent and does not process government payments or claim government verification.

## Repository

- `apps/mobile` — Expo / React Native.
- `apps/web` — Next.js 16.
- `packages/domain` — shared business rules and generated database types.
- `supabase` — CLI configuration and migrations.
- `docs` — implementation notes and founder next steps.

## Start

```bash
pnpm install
pnpm --filter mobile start
pnpm --filter web dev
```

See [Supabase foundation](docs/supabase-foundation.md) and [Founder next steps](docs/next-steps.md).
