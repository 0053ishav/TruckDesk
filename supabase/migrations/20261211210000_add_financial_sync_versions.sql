-- Server-controlled modification timestamps let automatic sync detect concurrent edits.
alter table public.trip_collections add column updated_at timestamptz not null default now();
alter table public.expenses add column updated_at timestamptz not null default now();
alter table public.driver_settlements add column updated_at timestamptz not null default now();
alter table public.driver_settlement_payments add column updated_at timestamptz not null default now();

create or replace function private.touch_financial_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger trip_collections_touch_updated_at
before update on public.trip_collections
for each row execute function private.touch_financial_updated_at();

create trigger expenses_touch_updated_at
before update on public.expenses
for each row execute function private.touch_financial_updated_at();

create trigger driver_settlements_touch_updated_at
before update on public.driver_settlements
for each row execute function private.touch_financial_updated_at();

create trigger driver_settlement_payments_touch_updated_at
before update on public.driver_settlement_payments
for each row execute function private.touch_financial_updated_at();

-- Emit a versioned feed update for rows that predate updated_at so clients
-- replace the earlier snapshot payload with a server-versioned record.
update public.trip_collections set updated_at = now();
update public.expenses set updated_at = now();
update public.driver_settlements set updated_at = now();
update public.driver_settlement_payments set updated_at = now();
