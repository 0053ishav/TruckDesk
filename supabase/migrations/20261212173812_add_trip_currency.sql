-- A trip has one denomination. All freight collections, operating expenses,
-- and driver settlement entries linked to that trip inherit this currency.
-- Existing INR paise amounts remain unchanged and are still INR.
alter table public.trips
  add column if not exists currency_code text not null default 'INR'
  check (currency_code in ('INR','USD','EUR','GBP','AED','SAR','CAD','AUD','JPY','BHD','KWD'));

comment on column public.trips.currency_code is
  'ISO 4217 denomination for this trip and all linked trip financial entries. No exchange conversion is performed.';
