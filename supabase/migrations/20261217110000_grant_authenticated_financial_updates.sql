-- Grant authenticated owners the SQL privilege required to perform
-- recoverable soft-delete and restore updates. RLS remains the authorization
-- boundary: the existing UPDATE policies restrict affected rows to workspace
-- owners. Do not grant UPDATE to anon.
grant update on table
  public.trip_collections,
  public.expenses,
  public.driver_settlements,
  public.driver_settlement_payments
to authenticated;
