-- Vehicle/driver assignment edits also need a server-controlled version for silent conflict resolution.
alter table public.vehicle_driver_assignments
  add column updated_at timestamptz not null default now();

create trigger vehicle_driver_assignments_touch_updated_at
before update on public.vehicle_driver_assignments
for each row execute function private.touch_financial_updated_at();

-- Existing assignments receive a feed revision carrying the new version field.
update public.vehicle_driver_assignments set updated_at = now();
