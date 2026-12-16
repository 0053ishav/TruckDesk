-- Recoverable deletion tombstones for trips and financial records.
-- Rows remain in place so relationships and payment evidence are preserved.
alter table public.trips add column if not exists deleted_at timestamptz;
alter table public.trip_collections add column if not exists deleted_at timestamptz;
alter table public.expenses add column if not exists deleted_at timestamptz;
alter table public.driver_settlements add column if not exists deleted_at timestamptz;
alter table public.driver_settlement_payments add column if not exists deleted_at timestamptz;

create index if not exists idx_trips_workspace_deleted_at on public.trips (workspace_id, deleted_at);
create index if not exists idx_trip_collections_workspace_deleted_at on public.trip_collections (workspace_id, deleted_at);
create index if not exists idx_expenses_workspace_deleted_at on public.expenses (workspace_id, deleted_at);
create index if not exists idx_driver_settlements_workspace_deleted_at on public.driver_settlements (workspace_id, deleted_at);
create index if not exists idx_driver_settlement_payments_workspace_deleted_at on public.driver_settlement_payments (workspace_id, deleted_at);

-- A deleted settlement no longer occupies the one-active-settlement slot for a trip.
drop index if exists public.driver_settlements_one_active_per_trip_driver;
create unique index driver_settlements_one_active_per_trip_driver
  on public.driver_settlements(workspace_id, trip_id, driver_id)
  where voided_at is null and deleted_at is null;
