-- Stable, idempotent source keys for the first mobile-to-cloud profile backup.
-- NULL preserves compatibility with records created by the web client.
alter table public.vehicles
  add column source_record_id text,
  add constraint vehicles_source_record_id_length_check
    check (source_record_id is null or length(source_record_id) between 1 and 180),
  add constraint vehicles_workspace_source_record_id_key
    unique (workspace_id, source_record_id);

alter table public.drivers
  add column source_record_id text,
  add constraint drivers_source_record_id_length_check
    check (source_record_id is null or length(source_record_id) between 1 and 180),
  add constraint drivers_workspace_source_record_id_key
    unique (workspace_id, source_record_id);

comment on column public.vehicles.source_record_id is
  'Optional stable source key used for idempotent mobile profile backup; not an authorization field.';
comment on column public.drivers.source_record_id is
  'Optional stable source key used for idempotent mobile profile backup; not an authorization field.';
