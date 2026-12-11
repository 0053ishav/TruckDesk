-- Stable, idempotent keys for one-way mobile trip expense backup.
-- The expenses ledger remains separate from freight collections and driver payments.
alter table public.expenses
  add column source_record_id text,
  add constraint expenses_source_record_id_length_check
    check (source_record_id is null or length(source_record_id) between 1 and 180),
  add constraint expenses_workspace_source_record_id_key
    unique (workspace_id, source_record_id);

comment on column public.expenses.source_record_id is
  'Optional stable source key used for idempotent mobile trip expense backup.';
