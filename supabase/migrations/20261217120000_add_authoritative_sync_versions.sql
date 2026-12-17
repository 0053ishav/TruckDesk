-- Server-authoritative row versions for safe compare-and-update sync.
-- The version is owned by PostgreSQL: clients cannot choose or roll it back.
alter table public.vehicles
  add column if not exists sync_version bigint not null default 1 check (sync_version > 0);
alter table public.drivers
  add column if not exists sync_version bigint not null default 1 check (sync_version > 0);
alter table public.vehicle_driver_assignments
  add column if not exists sync_version bigint not null default 1 check (sync_version > 0);
alter table public.trips
  add column if not exists sync_version bigint not null default 1 check (sync_version > 0);
alter table public.trip_collections
  add column if not exists sync_version bigint not null default 1 check (sync_version > 0);
alter table public.expenses
  add column if not exists sync_version bigint not null default 1 check (sync_version > 0);
alter table public.driver_settlements
  add column if not exists sync_version bigint not null default 1 check (sync_version > 0);
alter table public.driver_settlement_payments
  add column if not exists sync_version bigint not null default 1 check (sync_version > 0);

create or replace function private.bump_sync_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.sync_version := 1;
  else
    new.sync_version := old.sync_version + 1;
  end if;
  return new;
end;
$$;

create trigger vehicles_bump_sync_version
before insert or update on public.vehicles
for each row execute function private.bump_sync_version();
create trigger drivers_bump_sync_version
before insert or update on public.drivers
for each row execute function private.bump_sync_version();
create trigger vehicle_driver_assignments_bump_sync_version
before insert or update on public.vehicle_driver_assignments
for each row execute function private.bump_sync_version();
create trigger trips_bump_sync_version
before insert or update on public.trips
for each row execute function private.bump_sync_version();
create trigger trip_collections_bump_sync_version
before insert or update on public.trip_collections
for each row execute function private.bump_sync_version();
create trigger expenses_bump_sync_version
before insert or update on public.expenses
for each row execute function private.bump_sync_version();
create trigger driver_settlements_bump_sync_version
before insert or update on public.driver_settlements
for each row execute function private.bump_sync_version();
create trigger driver_settlement_payments_bump_sync_version
before insert or update on public.driver_settlement_payments
for each row execute function private.bump_sync_version();

comment on function private.bump_sync_version() is
  'Maintains a server-authoritative per-row version used by mobile sync compare-and-update operations.';
