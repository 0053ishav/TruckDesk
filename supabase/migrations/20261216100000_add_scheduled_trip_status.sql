-- Persist scheduled trips as an explicit owner-controlled status.
alter table public.trips
  drop constraint if exists trips_status_check;

alter table public.trips
  add constraint trips_status_check
  check (status in ('scheduled', 'in_progress', 'completed', 'cancelled'));

comment on column public.trips.status is
  'Owner-controlled trip lifecycle state; changing start_date does not change status.';
