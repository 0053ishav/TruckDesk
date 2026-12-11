-- Stable source keys for the one-way mobile driver settlement and payment backup.
-- Amount due and actual payment entries remain separate cloud ledger records.
alter table public.driver_settlements
  add column source_record_id text,
  add constraint driver_settlements_source_record_id_length_check
    check (source_record_id is null or length(source_record_id) between 1 and 180),
  add constraint driver_settlements_workspace_source_record_id_key
    unique (workspace_id, source_record_id);

alter table public.driver_settlement_payments
  add column source_record_id text,
  add constraint driver_settlement_payments_source_record_id_length_check
    check (source_record_id is null or length(source_record_id) between 1 and 180),
  add constraint driver_settlement_payments_workspace_source_record_id_key
    unique (workspace_id, source_record_id);

comment on column public.driver_settlements.source_record_id is
  'Optional stable source key used for idempotent mobile driver settlement backup.';
comment on column public.driver_settlement_payments.source_record_id is
  'Optional stable source key used for idempotent mobile driver payment backup.';
