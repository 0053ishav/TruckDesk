-- Stable, idempotent keys for one-way mobile trip backup.
-- Financial child records remain a separate future backup phase.
alter table public.trips
  add column source_record_id text,
  add constraint trips_source_record_id_length_check
    check (source_record_id is null or length(source_record_id) between 1 and 180),
  add constraint trips_workspace_source_record_id_key
    unique (workspace_id, source_record_id);

-- SQLite currently permits zero agreed freight, so cloud storage must match it.
alter table public.trips
  drop constraint if exists trips_agreed_freight_paise_check,
  add constraint trips_agreed_freight_paise_nonnegative_check
    check (agreed_freight_paise >= 0);

comment on column public.trips.source_record_id is
  'Optional stable source key used for idempotent mobile trip backup; not an authorization field.';
