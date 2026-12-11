-- Stable, idempotent keys for append-only mobile freight collection backup.
-- Voiding remains a separate cloud-side action; mobile backup never unvoids a row.
alter table public.trip_collections
  add column source_record_id text,
  add constraint trip_collections_source_record_id_length_check
    check (source_record_id is null or length(source_record_id) between 1 and 180),
  add constraint trip_collections_workspace_source_record_id_key
    unique (workspace_id, source_record_id);

comment on column public.trip_collections.source_record_id is
  'Optional stable source key used for idempotent mobile freight collection backup.';
